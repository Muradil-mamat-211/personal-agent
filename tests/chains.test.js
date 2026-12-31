import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import {
  Team,
  validate,
  assign,
  ready,
  assignmentRows,
  allocationContext,
} from '../src/contracts.js';
import { openStore, notify } from '../src/store.js';
import { allocate, step } from '../src/pipeline.js';

const team = Team.parse(JSON.parse(fs.readFileSync('config/claude/team.json')));
for (const a of Object.values(team.agents))
  a.command = [process.execPath, process.cwd() + '/tests/fake-acp.js', '--chain'];
const needs = [[], ['T1'], ['T2'], [], ['T3', 'T4'], ['T5']];
const expected = ['T1', 'T1T2', 'T1T2T3', 'T4', 'T1T2T3T4T5', 'T1T2T3T4T5T6'];
const plan = validate(
  {
    goal: '合并两个分支',
    constraints: [],
    final: 'T6',
    acceptance: ['合并后顺序正确'],
    tasks: needs.map((deps, i) => ({
      id: 'T' + (i + 1),
      work: '拼接上游输出，追加任务编号',
      needs: deps,
      requires: ['coding'],
      outputs: ['out'],
      checks: [expected[i]],
    })),
  },
  team
);
const choices = plan.tasks.map(({ id }) => ({
  task: id,
  agent: id === 'T4' ? 'claude' : 'codex',
  reason: '能够执行',
}));

test('before selection, skill constraints expose the main path and the alternative integration owner', () => {
  const q = structuredClone(plan);
  q.tasks[2].requires = ['testing'];
  q.tasks[3].requires = ['research'];
  q.tasks[5].requires = ['testing'];
  q.tasks.reverse();
  const ctx = allocationContext(validate(q, team), team, '偏好');
  assert.deepEqual(
    ctx.sessionOptions.filter((x) => x.agent === 'codex'),
    [{ agent: 'codex', tasks: ['T1', 'T2', 'T3', 'T5', 'T6'] }]
  );
  assert(ctx.sessionOptions.some((x) => x.agent === 'claude' && x.tasks.join() === 'T4,T5'));
  assert.deepEqual(ctx.requiredHandoffs, []);
  q.tasks.find((t) => t.id === 'T5').requires = ['coding', 'testing'];
  assert.deepEqual(allocationContext(q, team, '').requiredHandoffs, [{ from: 'T4', to: 'T5' }]);
});

test('predicted reuse conditions agree with actual session links over all 64 assignments', () => {
  const { sessionOptions } = allocationContext(plan, team, '');
  assert(sessionOptions.some((p) => p.tasks.includes('T3') && p.otherAgentsFor?.includes('T4')));
  for (let bits = 0; bits < 64; bits++) {
    const selected = choices.map((c, i) => ({ ...c, agent: bits & (1 << i) ? 'codex' : 'claude' }));
    const actual = assign(plan, team, selected);
    for (const t of plan.tasks) {
      const same = t.needs.filter((k) => actual[k].agent === actual[t.id].agent);
      assert.equal(actual[t.id].continueFrom, same.length === 1 ? same[0] : undefined);
      if (actual[t.id].continueFrom)
        assert(
          sessionOptions.some(
            (p) =>
              p.agent === actual[t.id].agent &&
              p.tasks[p.tasks.indexOf(t.id) - 1] === actual[t.id].continueFrom
          )
        );
    }
    for (const p of sessionOptions) {
      if (
        !p.tasks.every((k) => actual[k].agent === p.agent) ||
        p.otherAgentsFor?.some((k) => actual[k].agent === p.agent)
      )
        continue;
      for (const k of p.tasks) assert.equal(actual[k].sessionRoot, p.tasks[0]);
    }
  }
});

test('assignment preserves plan edges and waits for both accepted branches', () => {
  const tasks = assign(plan, team, choices);
  assert.deepEqual(
    assignmentRows(tasks),
    choices.map((c, i) => ({ ...c, needs: needs[i] }))
  );
  assert.deepEqual(assign(plan, team, assignmentRows(tasks)), tasks);
  assert.throws(
    () =>
      assign(
        plan,
        team,
        choices.map((c) => ({ ...c, needs: [] }))
      ),
    /不能改变/
  );
  assert.deepEqual(
    Object.values(tasks).map((r) => r.continueFrom),
    [undefined, 'T1', 'T2', undefined, 'T3', 'T5']
  );
  for (const k of ['T1', 'T2', 'T3']) tasks[k].state = 'PASSED';
  for (const state of ['VERIFYING', 'BLOCKED', 'UNKNOWN', 'RUNNING']) {
    tasks.T4.state = state;
    assert.deepEqual(ready(plan, tasks), []);
  }
  tasks.T4.state = 'PASSED';
  assert.deepEqual(
    ready(plan, tasks).map((t) => t.id),
    ['T5']
  );
});
test('no session sharing at a fork or ambiguous join, including unordered plans', () => {
  const fork = structuredClone(plan);
  fork.tasks[3].needs = ['T1'];
  fork.tasks.reverse();
  const tasks = assign(
    validate(fork, team),
    team,
    choices.map((c) => ({ ...c, agent: 'codex' }))
  );
  assert.deepEqual(
    Object.keys(tasks)
      .filter((k) => tasks[k].continueFrom)
      .sort(),
    ['T3', 'T6']
  );
  assert.equal(tasks.T3.sessionRoot, 'T2');
  assert.equal(tasks.T6.sessionRoot, 'T5');
});

for (const restart of [false, true])
  test(
    'six tasks with separate artifacts and two Worker sessions, restart=' + restart,
    async (t) => {
      const dir = fs.mkdtempSync('/tmp/pa-chain-'),
        s = openStore(dir);
      let child;
      const start = () => {
        child = spawn(process.execPath, ['src/cli.js', 'manager', dir], { stdio: 'ignore' });
      };
      async function stop() {
        if (child && child.exitCode === null && !child.signalCode) {
          const ended = once(child, 'exit');
          child.kill('SIGTERM');
          await ended;
        }
      }
      t.after(async () => {
        await stop();
        s.db.close();
        fs.rmSync(dir, { recursive: true, force: true });
      });
      s.save({
        phase: 'ASSIGN',
        request: plan.goal,
        plan,
        team,
        tasks: {},
        mode: 'demo',
        sharedVerifier: true,
        repositoryReview: true,
        goalReview: true,
        deadline: Date.now() + 30000,
      });
      await allocate(s, async (req) => {
        assert(
          req.sessionOptions.some((p) => p.agent === 'codex' && p.tasks.join() === 'T1,T2,T3,T5,T6')
        );
        assert.match(req.instruction, /sessionOptions/);
        return choices;
      });
      assert.deepEqual(
        JSON.parse(s.get("SELECT data FROM events WHERE kind='assignment'").data),
        assignmentRows(s.state().tasks)
      );
      step(s);
      assert.deepEqual(
        s.all('SELECT target FROM jobs ORDER BY id').map((j) => j.target),
        ['T1', 'T4']
      );
      start();
      let restarted = false;
      for (let n = 0; n < 600; n++) {
        await delay(40);
        if (restart && !restarted && s.state().tasks.T3.state === 'VERIFYING') {
          if (!s.get("SELECT id FROM jobs WHERE target='T3' AND role='verify' AND status='DONE'"))
            continue;
          await stop();
          restarted = true;
          step(s);
          start();
        }
        if (step(s)) notify(dir, 'manager');
        if (s.state().phase !== 'WORK') break;
      }
      const m = s.state();
      assert.equal(m.phase, 'DONE', JSON.stringify(m.tasks));
      assert.equal(restarted, restart);
      const rows = s.all("SELECT * FROM jobs WHERE role='worker' ORDER BY target");
      assert.equal(rows.length, 6);
      const sid = rows[0].sid;
      assert.ok(sid);
      assert.notEqual(rows[3].sid, sid);
      assert.equal(new Set(rows.map((j) => j.cwd)).size, 6);
      for (const [i, j] of rows.entries()) {
        if (i !== 3) assert.equal(j.sid, sid);
        assert.equal(fs.readFileSync(j.cwd + '/out', 'utf8'), expected[i]);
        assert.equal(
          fs.readFileSync(dir + '/reviews/' + j.target + '-1/repository/out', 'utf8'),
          expected[i]
        );
        for (const dep of needs[i]) {
          const pass = s.get(
            "SELECT id FROM events WHERE target=? AND kind='verdict' AND json_extract(data,'$.result')='PASS'",
            dep
          );
          const queued = s.get(
            "SELECT id FROM events WHERE target=? AND kind='queued' ORDER BY id LIMIT 1",
            j.target
          );
          assert.ok(pass.id < queued.id);
        }
      }
      const reviews = s.all("SELECT DISTINCT sid FROM jobs WHERE role='verify'");
      assert.equal(reviews.length, 1);
      assert(!rows.some((j) => j.sid === reviews[0].sid));
      const opened = s.all(
        "SELECT json_extract(data,'$.method') method FROM events WHERE kind='session' AND json_extract(data,'$.sid')=? ORDER BY id",
        sid
      );
      assert.deepEqual(
        opened.map((e) => e.method),
        restart ? ['session/new', 'session/resume'] : ['session/new']
      );
      assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='worker_session_reuse'").n, 4);
    }
  );
