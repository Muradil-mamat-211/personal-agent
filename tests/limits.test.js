import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { openStore, addJob } from '../src/store.js';
async function wait(check) {
  for (let i = 0; i < 160; i++) {
    if (check()) return;
    await delay(50);
  }
  assert.fail('timeout');
}
for (const [parallel, slots] of [
  [1, 2],
  [2, 1],
]) {
  test(
    'machine/agent slots ' + parallel + '/' + slots + ' serialize real subprocesses',
    async (t) => {
      const dir = fs.mkdtempSync('/tmp/pa-limits-'),
        s = openStore(dir);
      const team = {
        agents: {
          codex: {
            enabled: true,
            slots,
            command: [process.execPath, process.cwd() + '/tests/fake-acp.js'],
          },
        },
        parallel,
        turnSeconds: 15,
      };
      s.save({ phase: 'WORK', team, deadline: Date.now() + 30000, tasks: {} });
      for (const task of ['units', 'amounts']) {
        fs.mkdirSync(dir + '/' + task);
        addJob(s, 'worker', task, 'codex', dir + '/' + task, {
          task: { id: task, outputs: ['ok'] },
          attempt: 1,
        });
      }
      const c = spawn(process.execPath, ['src/cli.js', 'manager', dir], { stdio: 'ignore' });
      t.after(async () => {
        if (c.exitCode === null && !c.signalCode) {
          c.kill('SIGTERM');
          await once(c, 'exit');
        }
        s.db.close();
        fs.rmSync(dir, { recursive: true });
      });
      await wait(() => s.get("SELECT count(*) n FROM jobs WHERE status='DONE'").n === 2);
      const events = s.all(
        "SELECT kind FROM events WHERE kind IN ('session','turn_end') ORDER BY id"
      );
      assert.deepEqual(
        events.map((e) => e.kind),
        ['session', 'turn_end', 'session', 'turn_end']
      );
    }
  );
}

test('manager restart marks an in-flight job UNKNOWN and never relaunches it', async (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-fault-'),
    s = openStore(dir);
  s.save({
    phase: 'WORK',
    tasks: {},
    deadline: Date.now() + 30000,
    team: {
      parallel: 1,
      agents: {
        codex: {
          enabled: true,
          slots: 1,
          command: [process.execPath, process.cwd() + '/tests/fake-acp.js'],
        },
      },
    },
  });
  const job = addJob(s, 'worker', 'units', 'codex', dir, {
    task: { id: 'units', outputs: ['unintended'] },
    attempt: 1,
  });
  s.run("UPDATE jobs SET status='RUNNING', sid='old' WHERE id=?", job);
  const c = spawn(process.execPath, ['src/cli.js', 'manager', dir], { stdio: 'ignore' });
  t.after(async () => {
    if (c.exitCode === null && !c.signalCode) {
      c.kill('SIGTERM');
      await once(c, 'exit');
    }
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  await wait(() => s.get('SELECT status FROM jobs WHERE id=?', job).status === 'UNKNOWN');
  assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='delivery_unknown'").n, 1);
  assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='session'").n, 0);
  assert(!fs.existsSync(dir + '/unintended'));
});

test('one interrupted handshake retries before dispatch and only one worker prompt is sent', async (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-handshake-'),
    s = openStore(dir);
  const mock = new URL('./fake-acp.js', import.meta.url).href;
  fs.writeFileSync(
    dir + '/boot.mjs',
    `
   import fs from 'node:fs';
   if(!fs.existsSync('once')){
     fs.writeFileSync('once','1');
     process.stdin.once('data',chunk=>{
       const {id}=JSON.parse(chunk);
       console.log(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32603,message:'SIGKILL during startup'}}));
     });
   }else await import('${mock}');
 `
  );
  s.save({
    phase: 'WORK',
    tasks: {},
    deadline: Date.now() + 60000,
    team: {
      agents: {
        codex: { enabled: true, slots: 1, command: [process.execPath, dir + '/boot.mjs'] },
      },
      parallel: 1,
      turnSeconds: 15,
    },
  });
  addJob(s, 'worker', 'units', 'codex', dir, {
    task: { id: 'units', outputs: ['units.md'], work: 'test' },
    attempt: 1,
  });
  const c = spawn(process.execPath, ['src/cli.js', 'manager', dir], { stdio: 'ignore' });
  t.after(async () => {
    if (c.exitCode === null && !c.signalCode) {
      c.kill('SIGTERM');
      await once(c, 'exit');
    }
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  await wait(() => s.get('select status from jobs').status === 'DONE');
  for (const kind of ['setup_retry', 'session', 'turn_end'])
    assert.equal(s.get('select count(*) n from events where kind=?', kind).n, 1);
});
test('one verifier queues a later handoff until the current verdict is consumed, then resumes after restart', async (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-queue-'),
    s = openStore(dir);
  const team = {
    agents: {
      codex: {
        enabled: true,
        slots: 3,
        command: [process.execPath, process.cwd() + '/tests/fake-acp.js'],
      },
    },
    parallel: 3,
    turnSeconds: 15,
  };
  const m = { sharedVerifier: true, phase: 'WORK', team, deadline: Date.now() + 40000, tasks: {} };
  const gate = dir + '/ready';
  const launch = () =>
    spawn(process.execPath, ['src/cli.js', 'manager', dir], {
      stdio: 'ignore',
      env: { ...process.env, PA_TEST_VERIFY_GATE: gate },
    });
  let c;
  async function stop() {
    if (c && c.exitCode === null && !c.signalCode) {
      c.kill('SIGTERM');
      await once(c, 'exit');
    }
  }
  t.after(async () => {
    await stop();
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const submit = (target, n) => {
    const reviewDir = target + '-' + n;
    fs.mkdirSync(dir + '/' + reviewDir + '/candidate', { recursive: true });
    fs.writeFileSync(dir + '/' + reviewDir + '/candidate/result', '1 元 = 100 分');
    const id = addJob(s, 'verify', target, 'codex', dir, {
      task: { id: target, outputs: ['result'] },
      reviewDir,
      candidate: { version: reviewDir },
      checks: ['ok'],
    });
    m.tasks[target] = { state: 'VERIFYING', job: id };
    s.save(m);
    return id;
  };
  const first = submit('units', 1);
  const state = (id) => s.get('select status,sid from jobs where id=?', id);
  c = launch();
  await wait(() => s.get("select id from events where kind='verification_started'"));
  const second = submit('amounts', 1);
  const { notify } = await import('../src/store.js');
  notify(dir, 'manager');
  await delay(180);
  assert.equal(state(second).status, 'QUEUED');
  fs.writeFileSync(gate, 'ok');
  await wait(() => state(first).status === 'DONE');
  assert.equal(state(second).status, 'QUEUED');
  m.tasks.units.state = 'PASSED';
  s.save(m);
  notify(dir, 'manager');
  await wait(() => state(second).status === 'DONE');
  assert.equal(state(second).sid, state(first).sid);
  assert.equal(s.get("select count(*) n from events where kind='session'").n, 1);
  await stop();
  m.tasks.amounts.state = 'PASSED';
  const third = submit('units', 2);
  c = launch();
  await wait(() => state(third).status === 'DONE');
  assert.equal(state(third).sid, state(first).sid);
  assert.equal(
    JSON.parse(s.get("select data from events where kind='session' order by id desc").data).method,
    'session/resume'
  );
});

import { recoverDispatch } from '../src/manager.js';
test('manager reconciles OPENING, SENT, RECEIVED and cancelled prompts idempotently', (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-delivery-'),
    s = openStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  for (const stage of ['OPENING', 'SENT', 'RECEIVED', 'CANCEL']) {
    const id = addJob(s, 'worker', stage, 'fixture', dir, {}, 'original');
    s.run(
      "UPDATE jobs SET status='RUNNING',cancel=?,answer=? WHERE id=?",
      Number(stage === 'CANCEL'),
      stage === 'RECEIVED' ? 'existing answer' : null,
      id
    );
    s.run('INSERT INTO dispatch VALUES(?,?)', id, stage === 'CANCEL' ? 'OPENING' : stage);
  }
  recoverDispatch(s);
  recoverDispatch(s);
  assert.deepEqual(
    s.all('select status from jobs order by id').map((r) => r.status),
    ['QUEUED', 'UNKNOWN', 'DONE', 'CANCELLED']
  );
  assert.equal(s.get("select answer from jobs where status='DONE'").answer, 'existing answer');
  assert.equal(s.get("select count(*) n from events where kind='turn_end'").n, 1);
  assert.equal(s.get("select count(*) n from events where kind='setup_recovered'").n, 1);
});
