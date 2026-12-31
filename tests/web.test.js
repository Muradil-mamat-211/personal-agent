import { openStore } from '../src/store.js';
import { create, input } from '../src/pipeline.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

async function setup(t, live, interview = false, recover = false) {
  const dir = fs.mkdtempSync('/tmp/pa-web-');
  const config = JSON.parse(fs.readFileSync('config/team.json'));
  config.deepInterview = interview;
  // Never use real model adapters during the launch test.
  for (const a of Object.values(config.agents))
    a.command = [process.execPath, path.resolve('tests/fake-acp.js')];
  fs.writeFileSync(dir + '/team.json', JSON.stringify(config));
  if (recover) {
    const s = openStore(dir + '/run-deadbeef-001');
    create(s, { request: '恢复已暂停的测试任务', team: config, seconds: 50, web: true });
    input(s, 'pause');
    s.db.close();
    const blocked = openStore(dir + '/run-deadbeef-002');
    create(blocked, { request: '保留已耗尽重启预算的现场', team: config, seconds: 50, web: true });
    blocked.save({ ...blocked.state(), phase: 'BLOCKED' });
    blocked.log('needs_attention', 'main', { role: 'serve', reason: '服务反复异常退出' });
    blocked.db.close();
  }
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  await once(probe, 'close');
  const base = 'http://127.0.0.1:' + port;
  const server = spawn(
    process.execPath,
    ['src/web.js', ...(live ? ['--live'] : []), ...(recover ? ['--recover'] : [])],
    {
      env: {
        ...process.env,
        PA_TEST_INTERVIEW: interview ? '1' : '',
        PA_MEMORY: dir + '/memory',
        PA_SECONDS: '35',
        PA_CONFIG: dir,
        PA_PORT: String(port),
        PA_TASKS: dir,
        PI_OFFLINE: '1',
        PI_CODING_AGENT_DIR: dir + '/profile',
        PA_PROVIDER: 'nonexistent-test-provider',
        PA_MODEL: 'offline',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    }
  );
  t.after(async () => {
    if (server.exitCode === null && !server.signalCode) {
      server.kill();
      await once(server, 'exit');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await once(server.stdout, 'data');
  return (url, body, origin = base) =>
    fetch(
      base + '/api/' + url,
      body
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'X-Pi-UI': '1', origin },
            body: JSON.stringify(body),
          }
        : {}
    );
}
test('console reads verified demo files and rejects writes in read-only mode', async (t) => {
  const request = await setup(t, false);
  assert.equal((await request('new', { request: 'test' })).status, 403);
  assert.equal((await request('task?id=..')).status, 404);
  assert.equal((await request('task?id=demo').then((r) => r.json())).events.length, 61);
  assert.match((await request('file?id=demo&task=report&n=0').then((r) => r.json())).text, /3.50/);
  assert.equal((await request('file?id=demo&task=report&n=9')).status, 404);
});
test('console starts a fixture mission and sends pause, resume and cancel through the durable inbox', async (t) => {
  const request = await setup(t, true);
  assert.equal((await request('new', { request: 'test' }, 'http://invalid.example')).status, 403);
  const { id } = await request('new', { request: '单元测试' }).then((r) => r.json());
  assert.match(id, /^run-/);
  for (const kind of ['pause', 'resume', 'cancel']) {
    const r = await request('action?id=' + id, { kind });
    assert.equal(r.status, 200);
    let done = false;
    for (let i = 0; i < 120; i++) {
      const data = await request('task?id=' + id).then((r) => r.json());
      if (data.events.some((e) => e.kind === 'control' && e.data.kind === kind)) {
        assert.equal(
          kind === 'cancel' ? data.phase === 'CANCELLED' : data.paused === (kind === 'pause'),
          true
        );
        done = true;
        break;
      }
      await wait(100);
    }
    assert.ok(done, kind);
  }
  await wait(1750);
});

test('web planning question waits for an explicit answer tied to its job and survives pause', async (t) => {
  const request = await setup(t, true, true);
  const { id } = await request('new', { request: '优化一下' }).then((r) => r.json());
  const action = (body) => request('action?id=' + id, body);
  async function until(check) {
    for (let n = 0; n < 140; n++) {
      const row = await request('task?id=' + id).then((r) => r.json());
      if (check(row)) return row;
      await wait(80);
    }
    assert.fail('web wait timeout');
  }
  try {
    const m = await until((m) => m.phase === 'CLARIFY');
    assert.match(m.plannerQuestion.question, /延迟/);
    const answer = { kind: 'clarify', task: String(m.plannerQuestion.job), text: '优先降低延迟' };
    assert.equal((await action({ ...answer, task: '999' })).status, 400);
    await action({ kind: 'pause' });
    await until((m) => m.paused);
    assert.equal((await action(answer)).status, 200);
    const updated = await until((m) => m.phase === 'PLAN');
    assert.equal(updated.paused, true);
    const jobs = updated.events.filter((e) => e.kind === 'queued');
    assert.equal(jobs.length, 2);
    assert.equal(jobs[1].data.body.clarifications[0].answer, answer.text);
    assert.equal(jobs[1].data.sid, m.events.find((e) => e.kind === 'session').data.sid);
  } finally {
    await action({ kind: 'cancel' });
    await until((m) => m.phase === 'CANCELLED');
    await wait(1600);
  }
});
test('service starts a pending web mission, honors pause, routes questions to its Codex controller and cancels cleanly', async (t) => {
  const api = await setup(t, true, false, true);
  const id = 'run-deadbeef-001';
  const act = (body) => api('action?id=' + id, body);
  async function until(test) {
    for (let n = 0; n < 120; n++) {
      const m = await api('task?id=' + id).then((r) => r.json());
      if (test(m)) return m;
      await wait(90);
    }
    assert.fail('recovery timed out');
  }
  try {
    const m = await until((x) => x.paused);
    assert.equal(m.controller, 'codex');
    const blocked = await (await api('task?id=run-deadbeef-002')).json();
    assert.equal(blocked.phase, 'BLOCKED');
    assert(!blocked.events.some((e) => e.kind === 'controller_started'));
    assert(m.memory.includes('agent-orchestration'));
    assert.equal(
      (await act({ kind: 'answer', task: 'x', job: 2, text: '迟到的答复' })).status,
      400
    );
    assert.equal((await act({ kind: 'chat', text: '当前进度如何？' })).status, 200);
    const answered = await until((x) => x.events.some((e) => e.kind === 'assistant_reply'));
    assert.equal(!!answered.events.find((e) => e.kind === 'assistant_reply').data.text, true);
    assert(!answered.events.some((e) => e.kind === 'session'));
  } finally {
    await act({ kind: 'cancel' });
    await until((x) => x.phase === 'CANCELLED');
    await wait(1550);
  }
});

test('retries from a phone create one mission and one command, without exposing raw execution history', async (t) => {
  const api = await setup(t, true, true);
  const data = { request: '手机测试', requestId: '0123456789abcdef0123456789abcdef' };
  const { id } = await (await api('new', data)).json();
  assert.equal(id, 'run-' + data.requestId);
  const act = (body) => api('action?id=' + id, body);
  try {
    assert.deepEqual(await (await api('new', data)).json(), { id });
    assert.equal((await api('new', { ...data, request: 'other' })).status, 409);
    assert.equal((await (await api('list')).json()).rows.length, 1);
    const pause = { kind: 'pause', requestId: 'fedcba9876543210fedcba9876543210' };
    assert.equal((await act(pause)).status, 200);
    assert.equal((await act(pause)).status, 200);
    assert.equal((await act({ ...pause, kind: 'resume' })).status, 409);
    for (let n = 0; n < 100; n++) {
      const { mission: m, cursor } = await (await api('thread?id=' + id)).json();
      if (!m.paused) {
        await wait(100);
        continue;
      }
      assert.equal(m.planner, 'antigravity');
      assert.equal(
        m.events.filter((e) => e.kind === 'control' && e.data.kind === 'pause').length,
        1
      );
      assert.doesNotMatch(JSON.stringify(m), /"(?:sid|prompt|command|orchestrationSkill|memory)":/);
      assert.deepEqual(await (await api('thread?id=' + id + '&cursor=' + cursor)).json(), {
        cursor,
      });
      return;
    }
    assert.fail('pause was not applied');
  } finally {
    await act({ kind: 'cancel' });
    await wait(1800);
  }
});
