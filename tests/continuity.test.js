import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { addJob, openStore, notify } from '../src/store.js';
import { step, input } from '../src/pipeline.js';
import { resolveIssue } from '../src/autonomy.js';
import { decide } from '../src/decisions.js';
import { history, splitHistory, visibleTool, captureVisible } from '../src/recovery.js';
import { followUp } from '../src/steering.js';
async function wait(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await delay(50);
  }
  assert.fail('timeout: ' + check);
}
function setup(t, mode) {
  const dir = fs.mkdtempSync('/tmp/pa-continuity-'),
    s = openStore(dir);
  const file = dir + '/log',
    cwd = dir + '/work/A';
  fs.mkdirSync(cwd, { recursive: true });
  const agent = (name) => ({
    enabled: true,
    slots: 1,
    skills: ['coding'],
    command: [process.execPath, process.cwd() + '/tests/stream-peer.js', name, file],
  });
  const team = {
    parallel: 1,
    agents: { codex: agent(mode), antigravity: agent('receive') },
    turnSeconds: 30,
    staleSeconds: 300,
    reportSeconds: 100,
  };
  const task = {
    id: 'A',
    needs: [],
    requires: ['coding'],
    work: 'prepare code',
    checks: ['test'],
    outputs: ['code.js'],
  };
  const verify = mode === 'verify';
  const job = addJob(s, verify ? 'verify' : 'worker', 'A', 'codex', cwd, {
    task,
    ...(verify && { candidate: { version: 'v1' } }),
  });
  const m = {
    phase: 'WORK',
    plan: { goal: 'app', tasks: [task], constraints: [], acceptance: [], final: 'A' },
    controller: 'codex',
    request: 'make app',
    tasks: {
      A: { needs: [], agent: 'codex', attempt: 1, state: verify ? 'VERIFYING' : 'RUNNING', job },
    },
    autonomous: true,
    deadline: Date.now() + 60000,
    nextReport: Date.now() + 10000,
    team,
  };
  s.save(m);
  const children = [];
  function start() {
    const c = spawn(process.execPath, ['src/cli.js', 'manager', dir], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    children.push(c);
    return c;
  }
  t.after(async () => {
    for (const c of children)
      if (c.exitCode === null && !c.signalCode) {
        c.kill('SIGTERM');
        await once(c, 'exit');
      }
    s.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    s,
    m,
    file,
    job,
    cwd,
    start,
    logs: () =>
      fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse) : [],
  };
}
for (const mode of ['steer', 'boundary'])
  test(
    mode + ' delivers guidance to a running subprocess without a concurrent prompt',
    async (t) => {
      const { s, job, start, logs } = setup(t, mode);
      start();
      await wait(() => logs().length);
      await delay(80);
      input(s, 'message', 'A', 'preserve tests');
      step(s);
      notify(s.dir, 'manager');
      await wait(() => s.get("select 1 from jobs where status='DONE'"));
      if (mode === 'steer') {
        assert.equal(logs()[1].type, 'injected');
        assert.match(logs()[1].text, /preserve tests/);
        assert.equal(followUp(s, { id: job, target: 'A' }), undefined);
        assert.equal(s.get('select state from steering').state, 'INJECTED');
      } else {
        assert.equal(logs()[1].type, 'cancelled');
        step(s);
        notify(s.dir, 'manager');
        await wait(() => logs().length === 3);
        assert.equal(logs()[2].feedback, 'preserve tests');
        assert.equal(logs()[2].sid, logs()[0].sid);
      }
    }
  );
test('quota interruption → independent target compaction → new Worker in the same workspace', async (t) => {
  const { s, start, logs, cwd } = setup(t, 'exhaust');
  start();
  await wait(() => s.get("select 1 from jobs where status='UNKNOWN'"));
  step(s);
  await resolveIssue(s, s.state(), assert.fail, assert.fail);
  assert.equal(s.state().tasks.A.agent, 'antigravity', JSON.stringify(s.state().tasks.A));
  step(s);
  notify(s.dir, 'manager');
  await wait(() => s.get("select 1 from jobs where status='DONE' and agent='antigravity'"));
  const [a, b, c] = logs();
  assert.equal(b.type, 'compact');
  assert.notEqual(b.cwd, cwd);
  assert.equal(new Set([a.sid, b.sid, c.sid]).size, 3);
  assert.match(c.recovery.summary, /Checkpoint evidence/);
  assert(c.recovery.recentTokens >= 20000);
  assert.equal(
    c.recovery.recent.findLast((x) => x.kind === 'assistant').data,
    'last visible sentence'
  );
  assert.equal(c.recovery.recent.at(-1).kind, 'gap');
  const archive = fs.readFileSync(cwd + '/' + c.recovery.archive, 'utf8');
  assert(!archive.includes('private-chain'));
  assert(archive.includes('observation-0'));
  assert.match(c.recovery.instruction, /10/);
  assert.equal(s.get('select count(*) n from summaries').n, 1);
});
test('verifier parks across manager restart, preserves original session and task time', async (t) => {
  const { s, file, start, logs } = setup(t, 'verify');
  const c = start();
  await wait(() => s.state().quotaWait);
  const initial = s.state().quotaWait;
  assert.equal(initial.role, 'verifier');
  c.kill('SIGTERM');
  await once(c, 'exit');
  const m = s.state();
  m.deadline = Date.now() - 1000;
  m.quotaWait.since -= 10000;
  s.save(m);
  step(s);
  assert.equal(s.state().phase, 'WORK');
  fs.writeFileSync(file + '.reset', 'ok');
  start();
  await delay(350);
  assert.equal(logs().length, 1);
  const now = s.state();
  now.quotaWait.until = Date.now() - 1;
  s.save(now);
  step(s);
  notify(s.dir, 'manager');
  assert(s.state().deadline > Date.now());
  await wait(() => s.get("select 1 from jobs where status='DONE'"));
  assert.equal(logs()[0].sid, logs()[1].sid);
  assert.equal(s.get('select count(*) n from jobs').n, 1);
});
test('controller quota does not spend attempts or trigger fallback; cancellation still works', async (t) => {
  const { s } = setup(t, 'idle');
  let attempts = 0,
    applied = 0;
  const run = () =>
    decide(
      s,
      async () => {
        if (++attempts < 2) throw Error('usage limit reached');
        return 'ok';
      },
      {
        role: 'assignment',
        target: 'main',
        key: 'test',
        request: {},
        valid: () => true,
        apply: () => applied++,
        fail: assert.fail,
      }
    );
  await run();
  await run();
  assert.equal(s.get('select tries from decisions').tries, 0);
  assert.equal(attempts, 1);
  let m = s.state();
  m.quota = { codex: { remaining: 80, at: m.quotaWait.since + 1 } };
  s.save(m);
  step(s);
  await run();
  assert.equal(applied, 1);
  m = s.state();
  m.quotaWait = { since: Date.now(), until: Date.now() + 10000 };
  s.save(m);
  input(s, 'cancel');
  step(s);
  assert.equal(s.state().phase, 'CANCELLED');
});
test('short history skips compaction, withholds sensitive input and excludes sibling jobs', async (t) => {
  const { s, cwd, job } = setup(t, 'idle');
  captureVisible(s, job, 'assistant', 'password=unsafe');
  captureVisible(s, job, 'assistant', '{"encrypted_content":"opaque"}');
  const tool = visibleTool(
    { title: '[withheld]' },
    { content: [{ type: 'content', content: { type: 'text', text: 'unsafe' } }] }
  );
  assert.equal(tool.output, '[withheld]');
  const other = addJob(s, 'worker', 'B', 'codex', cwd, { task: { work: 'unrelated' } });
  const h = history(s, { target: 'A', cwd }, other);
  assert(!/unsafe|opaque|unrelated/.test(JSON.stringify(h)));
  assert.equal((await splitHistory(h)).parts.length, 0);
});
test('old prefix is chunked in order and a tool pair spanning the cut stays in the tail', async () => {
  const records = Array.from({ length: 24 }, (_, i) => ({
    event: 'J2.' + i,
    kind: 'assistant',
    data: ' words'.repeat(4100),
  }));
  records[16] = { event: 'J2.16', kind: 'tool_call', data: { id: 'r', status: 'in_progress' } };
  records[20] = {
    event: 'J2.20',
    kind: 'tool_call_update',
    data: { id: 'r', status: 'completed' },
  };
  const { parts, recent } = await splitHistory(records);
  assert(parts.length > 1);
  assert.equal(recent[0].event, 'J2.16');
  assert.deepEqual([...parts.flat(), ...recent], records);
});
test('steering received while tools run does not interrupt a write and remains in FIFO order', async (t) => {
  const { s, job } = setup(t, 'idle');
  const { steer, enqueueSteering } = await import('../src/steering.js');
  s.run("UPDATE jobs SET sid='s',status='RUNNING'");
  const j = s.get('SELECT * FROM jobs');
  const peer = {
    sid: 's',
    tools: new Set(['active']),
    seenOutput: true,
    emit: () => {},
    cancel: assert.fail,
  };
  enqueueSteering(s, job, 'one');
  enqueueSteering(s, job, 'two');
  steer(s, j, peer);
  assert.equal(s.get("SELECT count(*) n FROM steering WHERE state='QUEUED'").n, 2);
  assert.equal(followUp(s, j), 'one\ntwo');
  assert.equal(followUp(s, j), undefined);
});
test('steering never creates a new turn if the native adapter reports an idle session', async (t) => {
  const { s, job } = setup(t, 'idle');
  const { steer, enqueueSteering } = await import('../src/steering.js');
  s.run("UPDATE jobs SET sid='s',status='RUNNING'");
  const j = s.get('SELECT * FROM jobs');
  const peer = {
    sid: 's',
    emit: () => {},
    supportsSteer: true,
    steer: async () => ({ outcome: 'promptRequired' }),
  };
  enqueueSteering(s, job, 'one');
  steer(s, j, peer);
  await j.steering;
  assert.equal(followUp(s, j), 'one');
  assert.equal(s.get('SELECT count(*) n FROM jobs').n, 1);
});
test('unknown quota write is never reassigned simply because a replacement exists', async (t) => {
  const { s, job } = setup(t, 'idle');
  s.run("update jobs set error='quota_exhausted',status='UNKNOWN'");
  s.log('worker_stopped', 'A', { job, stopped: true, safe: false });
  step(s);
  await resolveIssue(s, s.state(), assert.fail, assert.fail);
  step(s);
  assert.equal(s.state().phase, 'INCOMPLETE');
  assert.equal(s.get('select count(*) n from jobs').n, 1);
});
test('a known provider reset survives stale or absent telemetry without expiring the mission', async (t) => {
  const { s, m } = setup(t, 'idle');
  const { park, releaseQuota, quotaError } = await import('../src/quota-wait.js');
  assert(quotaError({ data: { type: 'quota_exhausted' } }));
  assert(!quotaError({ data: { type: 'context_exhausted' } }));
  const reset = Date.now() + 3600000;
  m.quota = { codex: { remaining: 0, at: Date.now(), resetAt: new Date(reset).toISOString() } };
  park(s, m, 'controller', 'codex');
  m.quota = {};
  releaseQuota(s, m, reset - 500);
  assert(m.quotaWait);
  releaseQuota(s, m, reset + 1);
  assert(!m.quotaWait);
  assert(m.deadline > reset);
});
test(
  'end-to-end: failed Worker → portable recovery → self-check → final verifier → final report',
  { timeout: 45000 },
  async (t) => {
    const { create } = await import('../src/pipeline.js');
    const { Team } = await import('../src/contracts.js');
    const team = Team.parse(JSON.parse(fs.readFileSync('config/duo/team.json')));
    for (const a of Object.values(team.agents))
      a.command = [process.execPath, process.cwd() + '/tests/fake-acp.js'];
    team.agents.codex.command.push('--fail-worker-quota');
    team.agents.antigravity.skills.push('testing');
    const dir = fs.mkdtempSync('/tmp/pa-e2e-'),
      s = openStore(dir + '/run');
    const prev = process.env.PA_MEMORY;
    process.env.PA_MEMORY = dir + '/memory';
    create(s, { team, request: '对样例金额 100 和 250 分生成一份可复核的元单位报告', seconds: 75 });
    const c = spawn(process.execPath, ['src/host.js', s.dir], {
      env: { ...process.env, CODEX_HOME: dir + '/fake-codex' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let errors = '';
    c.stderr.on('data', (chunk) => (errors += chunk));
    t.after(async () => {
      if (prev) process.env.PA_MEMORY = prev;
      else delete process.env.PA_MEMORY;
      if (c.exitCode === null && !c.signalCode) {
        c.kill();
        await once(c, 'exit');
      }
      s.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    });
    let resets = 0;
    for (let n = 0; n < 650 && c.exitCode === null; n++) {
      if (s.state().quotaWait) {
        resets++;
        s.atomic(() => {
          const m = s.state();
          m.quota = { codex: { remaining: 90, at: Date.now() + 1 } };
          s.save(m);
        });
        notify(s.dir, 'controller');
      }
      await delay(50);
    }
    const m = s.state();
    assert.equal(
      m.phase,
      'DONE',
      errors +
        JSON.stringify(
          s.all('select kind,substr(data,1,250) detail from events order by id desc limit 8')
        )
    );
    assert.equal(c.exitCode, 0);
    assert.equal(m.tasks.amounts.agent, 'antigravity');
    assert(resets >= 1);
    assert(
      s.get(
        "select 1 from events where kind='recovery_prepared' and json_extract(data,'$.parts')>0"
      )
    );
    assert(s.get("select 1 from events where kind='quota_resumed'"));
    assert(s.get("select 1 from events where kind='memory_saved'"));
    assert.equal(m.tasks.amounts.review.result, 'SELF_CHECKED');
    assert.equal(m.tasks.units.review.method, 'self');
    assert.equal(m.tasks.report.review.result, 'PASS');
    assert.equal(
      s.get("select count(*) n from jobs where role='verify' and target!='report'").n,
      0
    );
    const final = JSON.parse(
      s.get("select body from jobs where role='verify' order by id desc").body
    );
    assert.equal(final.executionEvidence.workers.length, 3);
    assert.equal(final.handoffs.length, 3);
    assert.match(m.tasks.report.review.report, /3.50/);
  }
);
