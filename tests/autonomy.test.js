import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openStore, addJob } from '../src/store.js';
import { publish, verify, hash } from '../src/workspace.js';
import { resolveIssue, switchWorker, reopen } from '../src/autonomy.js';
import { step, create, input } from '../src/pipeline.js';
import { reserve, limits } from '../src/usage.js';
import { recordMeter, totals } from '../src/ledger.js';

const team = JSON.parse(fs.readFileSync('config/duo/team.json'));
function fixture(t) {
  const root = fs.mkdtempSync('/tmp/pa-auto-');
  const s = openStore(root);
  t.after(() => {
    s.db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const task = {
    id: 'A',
    work: 'calculate totals',
    requires: ['coding'],
    needs: [],
    outputs: ['code.js'],
    checks: ['test'],
  };
  const dir = path.join(root, 'work/A');
  fs.mkdirSync(dir, { recursive: true });
  const j = addJob(s, 'worker', 'A', 'codex', dir, { task }, 'session1');
  const question = { job: j, summary: 'checked', question: 'how?', evidence: ['path'] };
  const m = {
    team,
    request: 'make software',
    autonomous: true,
    controller: 'codex',
    phase: 'BLOCKED',
    deadline: Date.now() + 60000,
    plan: { tasks: [task], goal: 'app', acceptance: [], final: 'A', constraints: [] },
    tasks: {
      A: {
        state: 'BLOCKED',
        job: j,
        question,
        sid: 'session1',
        agent: 'codex',
        attempt: 1,
        needs: [],
        selfChecks: 0,
      },
    },
  };
  s.run("update jobs set status='DONE',answer='{}'");
  s.save(m);
  return { s, m, task, dir };
}
test('autonomous decision carries evidence and applies once, without a user instruction', async (t) => {
  const { s, m } = fixture(t);
  let turns = 0;
  await resolveIssue(
    s,
    m,
    async (req) => {
      assert.deepEqual(req.question.evidence, ['path']);
      return { action: 'ANSWER', reason: 'technical choice', instruction: 'use exact totals' };
    },
    (s, now, t, kind, feedback) => {
      assert.match(feedback, /exact totals/);
      assert.equal(now.tasks.A.sid, 'session1');
      turns++;
      now.tasks.A.state = 'RUNNING';
    }
  );
  assert.equal(s.state().tasks.A.question, undefined);
  assert.equal(s.state().phase, 'WORK');
  assert.equal(resolveIssue(s, m, assert.fail, assert.fail), undefined);
  assert.equal(turns, 1);
});
test('an unknown external write stays fenced and cannot be reassigned', async (t) => {
  const { s, m, task } = fixture(t);
  s.run("update jobs set status='UNKNOWN'");
  m.tasks.A.state = 'UNKNOWN';
  s.save(m);
  assert.throws(() => switchWorker(s, m, task, 'antigravity', 'low budget'));
  await resolveIssue(s, m, assert.fail, assert.fail);
  step(s);
  assert.equal(s.state().phase, 'INCOMPLETE');
  assert.equal(s.get('select count(*) n from jobs').n, 1);
});
test('unsent quota failure hands off local files, creates a new session and preserves rework', async (t) => {
  const { s, m, task, dir } = fixture(t);
  fs.writeFileSync(dir + '/code.js', 'work');
  s.run("update jobs set status='FAILED',answer=NULL,error='usage limit reached'");
  await resolveIssue(s, m, assert.fail, assert.fail);
  const a = s.state().tasks.A;
  assert.equal(a.agent, 'antigravity');
  assert.equal(a.sid, undefined);
  assert.equal(a.checkpoint.files[0].sha256, hash('work'));
  assert.equal(a.attempt, 1);
  step(s);
  const j = s.get('select * from jobs order by id desc');
  assert.equal(j.agent, 'antigravity');
  assert.equal(j.sid, null);
  assert.equal(j.cwd, dir);
  assert.equal(JSON.parse(j.body).checkpoint.previous, 'codex');
});
test('inconsistent version is rejected even if files and recorded hashes were both edited', (t) => {
  const { s, task, dir } = fixture(t);
  fs.writeFileSync(dir + '/code.js', 'first');
  const v = publish(s.dir, task, 1, []);
  verify(s.dir, v);
  const file = path.join(s.dir, 'artifacts/A', v.version, 'code.js');
  fs.chmodSync(file, 0o600);
  fs.writeFileSync(file, 'substituted');
  v.files[0].sha256 = hash('substituted');
  assert.throws(() => verify(s.dir, v), /清单/);
});
test('upstream revision invalidates transitive dependents, isolates the next workspace and leaves siblings valid', (t) => {
  const { s, m, task, dir } = fixture(t);
  fs.writeFileSync(dir + '/code.js', 'first');
  const v = publish(s.dir, task, 1, []);
  Object.assign(m.tasks.A, { state: 'PASSED', manifest: v });
  for (const [k, needs] of [
    ['B', ['A']],
    ['C', ['B']],
    ['X', []],
  ]) {
    m.plan.tasks.push({ ...task, id: k, needs });
    m.tasks[k] = { ...m.tasks.A, needs };
  }
  reopen(s, m, 'A', 'new proof required');
  s.save(m);
  step(s);
  assert.equal(s.state().tasks.X.state, 'PASSED');
  for (const k of ['B', 'C']) assert.equal(s.state().tasks[k].manifest, undefined);
  assert.match(s.get('select cwd from jobs order by id desc').cwd, /revision1\/A$/);
  verify(s.dir, v);
});
test('planning and refinement can request clarification on the original session', (t) => {
  const root = fs.mkdtempSync('/tmp/pa-clarify-'),
    s = openStore(root);
  t.after(() => {
    s.db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  create(s, { request: 'build', team: { ...team, autoRecall: false } });
  s.run(
    "update jobs set status='DONE',sid='a',answer=?",
    JSON.stringify({
      status: 'QUESTION',
      summary: 'scope',
      question: 'Which?',
      reason: 'ambiguous',
    })
  );
  step(s);
  assert.equal(s.state().phase, 'CLARIFY');
  input(s, 'clarify', '1', 'Option A');
  step(s);
  const j = s.get('select * from jobs order by id desc');
  assert.equal(j.sid, 'a');
  assert.equal(JSON.parse(j.body).clarifications[0].answer, 'Option A');
});
test('quota data expires and unreported token counts are never stored as zero', (t) => {
  const { s, m } = fixture(t);
  m.quota = {
    codex: limits({
      ok: true,
      updatedAt: new Date().toISOString(),
      buckets: [{ remainingPercent: 10 }],
    }),
  };
  assert(reserve(m, 'codex'));
  m.quota.codex.at -= 610000;
  assert(!reserve(m, 'codex'));
  recordMeter(s, { target: 'A', role: 'worker', agent: 'antigravity', sid: 's1' });
  recordMeter(
    s,
    { target: 'A', role: 'worker', agent: 'antigravity', sid: 's1' },
    { input: 9, total: 10 }
  );
  const [row] = totals(s.all("select target,data from events where kind='usage_record'"));
  assert.equal(row.turns, 2);
  assert.equal(row.total, 10);
  assert.equal(row.missing, 1);
});

function reviewFixture(t, status) {
  const f = fixture(t),
    { s, m, task, dir } = f;
  fs.writeFileSync(dir + '/code.js', '42');
  const candidate = publish(s.dir, task, 1, []);
  const root = path.join(s.dir, 'check');
  fs.mkdirSync(root);
  verify(s.dir, candidate, path.join(root, 'candidate'));
  const id = addJob(
    s,
    'verify',
    'A',
    'codex',
    root,
    { candidate, inputs: {}, instruction: 'verify' },
    'reviewer'
  );
  s.run('UPDATE jobs SET status=? WHERE id=?', status, id);
  const r = m.tasks.A;
  delete r.question;
  Object.assign(r, {
    job: id,
    manifest: candidate,
    review: status === 'DONE' ? { result: 'UNKNOWN', version: candidate.version } : undefined,
  });
  s.save(m);
  return f;
}
test('UNKNOWN verdict requests more evidence and rechecks the exact frozen candidate', async (t) => {
  const { s, m } = reviewFixture(t, 'DONE');
  await resolveIssue(
    s,
    m,
    async (req) => {
      assert(req.allowed.includes('REVERIFY'));
      return {
        action: 'REVERIFY',
        reason: 'insufficient coverage',
        instruction: 'inspect the missing tests',
      };
    },
    assert.fail
  );
  const r = s.state().tasks.A,
    j = s.get('select * from jobs where id=?', r.job);
  assert.equal(r.state, 'VERIFYING');
  assert.equal(r.attempt, 1);
  assert.equal(r.rechecks, 1);
  assert.equal(j.sid, 'reviewer');
  assert.match(JSON.parse(j.body).instruction, /missing tests/);
});
test('read-only interrupted verification can retry, writable repair cannot be replayed', async (t) => {
  const { s, m } = reviewFixture(t, 'UNKNOWN');
  await resolveIssue(s, m, assert.fail, assert.fail);
  const now = s.state(),
    r = now.tasks.A;
  assert.equal(r.reconnects, 1);
  assert.equal(r.state, 'VERIFYING');
  assert.equal(r.attempt, 1);
  s.run("update jobs set status='UNKNOWN' where id=?", r.job);
  r.state = 'UNKNOWN';
  r.repairDir = 'repair-123456';
  s.save(now);
  await resolveIssue(s, now, assert.fail, assert.fail);
  assert.equal(s.state().tasks.A.state, 'DEFERRED');
  assert.equal(s.get("select count(*) n from jobs where role='verify'").n, 2);
});
test('a late answer cannot override a different job', async (t) => {
  const { s, m } = fixture(t);
  await resolveIssue(
    s,
    m,
    async () => {
      const next = s.state();
      next.tasks.A.job += 100;
      s.save(next);
      return { action: 'ANSWER', reason: 'ok', instruction: 'calculate sum' };
    },
    assert.fail
  );
  assert.equal(s.state().tasks.A.job, 101);
  assert.equal(s.get("select count(*) n from events where kind='decision_obsolete'").n, 1);
});

test('no-op ticks do not compete with ACP event writers', (t) => {
  const { s, m } = fixture(t);
  m.nextReport = Date.now() + 60000;
  m.phase = 'WORK';
  m.tasks.A.state = 'RUNNING';
  s.save(m);
  s.run("update jobs set status='RUNNING'");
  assert.equal(step({ ...s, atomic: assert.fail }), false);
  input(s, 'pause');
  assert.equal(step(s), true);
  assert.equal(s.state().paused, true);
});
test('a failed planning connection is retried twice without a task graph or user-facing question', (t) => {
  const root = fs.mkdtempSync('/tmp/pa-plan-');
  const s = openStore(root);
  t.after(() => {
    s.db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  create(s, { request: 'test', team: { ...team, autoRecall: false } });
  for (let i = 0; i < 3; i++) {
    s.run("UPDATE jobs SET status='FAILED',error='connection refused' WHERE status='QUEUED'");
    step(s);
  }
  assert.equal(s.state().phase, 'BLOCKED');
  assert.equal(s.get('select count(*) n from jobs').n, 3);
  assert.equal(resolveIssue(s, s.state(), assert.fail, assert.fail), undefined);
});
test('handoff detaches a chain without exposing sibling workspaces', (t) => {
  const { s, m, dir, task } = fixture(t);
  const prefix = path.join(s.dir, 'chains/P');
  fs.mkdirSync(prefix, { recursive: true });
  const cwd = path.join(prefix, 'A');
  fs.renameSync(dir, cwd);
  s.run("UPDATE jobs SET status='FAILED',answer=NULL,cwd=?", cwd);
  m.tasks.A.sessionRoot = 'P';
  m.tasks.A.continueFrom = 'P';
  m.tasks.B = {
    state: 'WAITING',
    continueFrom: 'A',
    sessionRoot: 'P',
    needs: ['A'],
    agent: 'codex',
  };
  m.plan.tasks.push({ ...task, id: 'B', needs: ['A'] });
  switchWorker(s, m, task, 'antigravity', 'quota');
  s.save(m);
  step(s);
  const a = s.state().tasks.A,
    b = s.state().tasks.B;
  assert.equal(a.sessionRoot, undefined);
  assert.equal(a.continueFrom, undefined);
  assert.equal(b.sessionRoot, 'B');
  assert.equal(b.continueFrom, undefined);
  assert.equal(s.get('select cwd from jobs order by id desc').cwd, cwd);
});
test('a corrupt or incomplete review may only be retried against an unchanged snapshot', async (t) => {
  const { s, m } = reviewFixture(t, 'DONE');
  const a = m.tasks.A;
  delete a.review;
  a.invalidReview = a.job;
  s.save(m);
  await resolveIssue(
    s,
    m,
    async (req) => {
      assert(req.allowed.includes('REVERIFY'));
      return { action: 'REVERIFY', reason: 'bad format', instruction: 'send all items again' };
    },
    assert.fail
  );
  assert.equal(s.state().tasks.A.state, 'VERIFYING');
});

test('mutating a local input refreshes only that isolated copy and retains the original bytes', (t) => {
  const { s, m, task, dir } = fixture(t);
  const parent = { ...task, id: 'P', outputs: ['input.txt'] };
  const src = s.dir + '/work/P';
  fs.mkdirSync(src);
  fs.writeFileSync(src + '/input.txt', 'original');
  const manifest = publish(s.dir, parent, 1, []);
  m.tasks.P = { state: 'PASSED', agent: 'codex', manifest, needs: [] };
  m.plan.tasks.unshift(parent);
  task.needs = ['P'];
  m.tasks.A.needs = ['P'];
  m.phase = 'WORK';
  m.tasks.A.state = 'RUNNING';
  delete m.tasks.A.question;
  fs.mkdirSync(dir + '/inputs/P', { recursive: true });
  fs.writeFileSync(dir + '/inputs/P/input.txt', 'stale');
  s.run(
    'update jobs set answer=?',
    JSON.stringify({ status: 'READY', summary: 'done', evidence: ['ran'] })
  );
  s.save(m);
  step(s);
  const a = s.state().tasks.A;
  assert.equal(a.state, 'RUNNING');
  assert.equal(a.generation, 1);
  const next = s.get('select * from jobs where id=?', a.job);
  assert.notEqual(next.cwd, dir);
  assert.equal(next.sid, null);
  assert.equal(fs.readFileSync(next.cwd + '/inputs/P/input.txt', 'utf8'), 'original');
  assert.equal(fs.readFileSync(dir + '/inputs/P/input.txt', 'utf8'), 'stale');
  assert.equal(a.reworks, 0);
});
