import test from 'node:test';
import { memoryStore } from '../src/memory.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Peer } from '../src/acp.js';
import { memoryServers } from '../src/memory-bridge.js';
import { openStore } from '../src/store.js';
import { create, step } from '../src/pipeline.js';
import { Team } from '../src/contracts.js';

function setup(t, optIn = true) {
  const dir = fs.mkdtempSync('/tmp/pa-bridge-');
  const old = process.env.PA_MEMORY;
  process.env.PA_MEMORY = dir + '/shared';
  const s = openStore(dir);
  t.after(() => {
    if (old === undefined) delete process.env.PA_MEMORY;
    else process.env.PA_MEMORY = old;
    s.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const team = Team.parse(JSON.parse(fs.readFileSync('config/claude/team.json')));
  if (optIn) team.codexMemoryRoles = ['critic', 'worker'];
  create(s, { controller: 'pi', request: '检查持久化', team, memory: '偏好' });
  return s;
}
const worker = { agent: 'codex', role: 'worker' };
test('default team does not expose Task Memory to any Codex role', (t) => {
  const m = setup(t, false).state();
  for (const role of ['critic', 'worker', 'verify'])
    assert.deepEqual(memoryServers(m, { ...worker, role }), []);
});

test('ACP only offers the read-only memory service to opted-in live roles', (t) => {
  const s = setup(t),
    m = s.state();
  assert.equal(memoryServers(m, worker)[0].name, 'pa_task_memory');
  assert.equal(memoryServers(m, { ...worker, role: 'critic' }).length, 1);
  for (const j of [
    { ...worker, role: 'verify' },
    { ...worker, agent: 'claude' },
    { ...worker, agent: 'antigravity' },
  ])
    assert.deepEqual(memoryServers(m, j), []);
  assert.deepEqual(memoryServers({ ...m, mode: 'demo' }, worker), []);
  assert.deepEqual(memoryServers({ ...m, codexMemoryRoles: [] }, worker), []);
});

test('real MCP stdio service searches and reads only visible hits without mutating memory', async (t) => {
  const s = setup(t),
    m = s.state();
  const [spec] = memoryServers(m, worker);
  const client = new Client({ name: 'test', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({ command: spec.command, args: spec.args, env: {}, stderr: 'ignore' })
  );
  const list = (await client.listTools()).tools;
  assert.deepEqual(list.map((x) => x.name).sort(), ['read_task_memory', 'search_task_memory']);
  assert(list.every((x) => x.annotations.readOnlyHint));
  const call = (name, args) => client.callTool({ name, arguments: args });
  const read = (id) => call('read_task_memory', { id });
  const search = (query) => call('search_task_memory', { query });
  const result = (r) => JSON.parse(r.content[0].text);
  assert.deepEqual(result(await search('持久化')).matches, []);
  assert(!fs.existsSync(process.env.PA_MEMORY));
  const db = memoryStore();
  for (const [i, lesson] of ['核对日志序号', 'password=do-not-expose', '另一个任务'].entries()) {
    const fields = [i === 2 ? '烤面包' : '持久化恢复', 'SQLite', '任务记录', lesson];
    db.run("INSERT INTO memory VALUES(?,'internal',?,?,?,?,?)", i + 1, 'T' + i, ...fields);
    db.run(
      'INSERT INTO items(rowid,goal,keywords,summary,lesson) VALUES(?,?,?,?,?)',
      i + 1,
      ...fields
    );
  }
  db.db.close();
  const file = process.env.PA_MEMORY + '/state.sqlite',
    before = fs.readFileSync(file);
  assert((await read(1)).isError);
  const found = result(await search('持久化'));
  assert.deepEqual(
    found.matches.map((x) => x.id),
    [1]
  );
  assert.equal(result(await read(1)).lesson, '核对日志序号');
  assert(!('mission' in result(await read(1))));
  assert((await read(2)).isError);
  assert((await read(3)).isError);
  assert((await search('password=hidden')).isError);
  assert((await call('write_task_memory', { id: 1 })).isError);
  assert.deepEqual(fs.readFileSync(file), before);
});

test('ACP forwards the same MCP descriptor on session/new and session/resume using a fixture', async (t) => {
  const s = setup(t),
    spec = memoryServers(s.state(), worker);
  let sid;
  for (const expected of ['session/new', 'session/resume']) {
    const peer = new Peer(
      [process.execPath, path.resolve('tests/fake-acp.js'), '--record-servers'],
      s.dir
    );
    try {
      await peer.init();
      assert.equal(await peer.open(sid, spec), expected);
      sid = peer.sid;
      assert.deepEqual(JSON.parse(fs.readFileSync(s.dir + '/servers.json')), spec);
    } finally {
      peer.close();
    }
  }
});

test('omitting the interview flag disables questions and selects APB by default', (t) => {
  const s = setup(t);
  const team = s.state().team;
  delete team.deepInterview;
  const alt = openStore(s.dir + '/other');
  try {
    create(alt, { controller: 'pi', team, memory: '', request: '绘制地图' });
    const body = JSON.parse(alt.get('select body from jobs').body);
    assert(!body.planningSkill);
    assert.equal(body.stage, 'plan');
    alt.run(
      "update jobs set status='DONE',sid='fixture',answer=?",
      JSON.stringify({ status: 'QUESTION', question: '？' })
    );
    step(alt);
    assert.equal(alt.state().phase, 'PLAN');
    assert.equal(alt.state().revision, 1);
  } finally {
    alt.db.close();
  }
});

test('Manager gives a simulated Codex worker MCP at dispatch, keeping the job body free of database details', async (t) => {
  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const { setTimeout: wait } = await import('node:timers/promises');
  const { addJob } = await import('../src/store.js');
  const s = setup(t);
  const m = s.state();
  m.phase = 'WORK';
  m.team.agents = {
    codex: {
      enabled: true,
      slots: 1,
      command: [process.execPath, path.resolve('tests/fake-acp.js'), '--record-servers'],
    },
  };
  s.save(m);
  s.run("UPDATE jobs SET status='CANCELLED',cancel=1");
  const id = addJob(s, 'worker', 'units', 'codex', s.dir, {
    task: { id: 'units', work: '单位', outputs: ['unit'] },
    attempt: 1,
  });
  const c = spawn(process.execPath, ['src/cli.js', 'manager', s.dir], { stdio: 'ignore' });
  try {
    for (
      let i = 0;
      i < 120 && s.get('SELECT status FROM jobs WHERE id=?', id).status !== 'DONE';
      i++
    )
      await wait(70);
    const job = s.get('SELECT * FROM jobs WHERE id=?', id);
    assert.equal(job.status, 'DONE');
    assert.deepEqual(
      JSON.parse(fs.readFileSync(s.dir + '/servers.json')),
      memoryServers(m, worker)
    );
    assert.match(fs.readFileSync(s.dir + '/hint', 'utf8'), /search_task_memory/);
    assert(!job.body.includes(process.env.PA_MEMORY));
  } finally {
    if (c.exitCode === null && !c.signalCode) {
      c.kill('SIGTERM');
      await once(c, 'exit');
    }
  }
});
