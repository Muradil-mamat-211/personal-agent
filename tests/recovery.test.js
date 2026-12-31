import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { claimJob } from '../src/manager.js';
import { Peer } from '../src/acp.js';
import { Team } from '../src/contracts.js';
import { openStore } from '../src/store.js';
import { input, create, step, allocate, planWithPi } from '../src/pipeline.js';

const isolatedMemory = fs.mkdtempSync('/tmp/pa-recovery-memory-');
process.env.PA_MEMORY = isolatedMemory;
test.after(() => fs.rmSync(isolatedMemory, { recursive: true, force: true }));
const load = (p) => JSON.parse(fs.readFileSync(p));
function init(t, planner = 'claude', interview = false) {
  const dir = fs.mkdtempSync('/tmp/pa-flow-'),
    s = openStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const team = Team.parse(load('config/claude/team.json'));
  if (interview) team.deepInterview = true;
  if (planner === 'pi') team.agents.claude.enabled = false;
  create(s, { controller: 'pi', request: '演练', memory: 'agents', team, planner });
  return s;
}
function complete(s, payload, sid = 'sid') {
  s.run(
    "UPDATE jobs SET status='DONE',sid=?,answer=? WHERE id=?",
    sid,
    JSON.stringify(payload),
    s.state().current
  );
  step(s);
}
const choices = async (r) =>
  r.candidates.map((c) => ({ task: c.task, agent: c.eligible[0].name, reason: '符合要求' }));
async function begin(t) {
  const s = init(t);
  complete(s, load('examples/plan.json'));
  complete(s, { findings: [] }, 'critic');
  complete(s, s.state().draft);
  await allocate(s, choices);
  step(s);
  return s;
}
test('APB sends one independent diagnosis to the original session, even after restart', (t) => {
  const s = init(t);
  const first = JSON.parse(s.get('SELECT * FROM jobs').body);
  assert.equal(first.stage, 'plan');
  assert(!first.planningSkill && !JSON.stringify(first.schema).includes('QUESTION'));
  const p = load('examples/plan.json');
  complete(s, p);
  const critic = JSON.parse(s.get('SELECT * FROM jobs WHERE id=?', s.state().current).body);
  assert.deepEqual(critic.plan, p);
  assert(!critic.planningSkill && !critic.reference);
  for (let i = 1; i <= 6; i++) assert(critic.instruction.includes('E' + i));
  const diagnosis = {
    findings: [{ code: 'E2', location: 'acceptance', problem: '缺少精度', fix: '明确两位小数' }],
  };
  complete(s, diagnosis, 'c');
  const j = s.get('SELECT * FROM jobs WHERE id=?', s.state().current);
  assert.equal(j.role, 'planner');
  assert.equal(j.sid, 'sid');
  const body = JSON.parse(j.body);
  assert.equal(body.stage, 'refine');
  assert.notEqual(body.instruction, first.instruction);
  assert.deepEqual(body.previous, p);
  assert.deepEqual(body.critique, diagnosis);
  assert.equal(s.state().revision, 1);
  const restored = openStore(s.dir);
  try {
    complete(restored, { ...p, final: 'unknown' });
    assert.equal(restored.state().phase, 'PLAN');
    const retry = JSON.parse(
      restored.get('SELECT * FROM jobs WHERE id=?', restored.state().current).body
    );
    assert.deepEqual(retry.previous, p);
    assert.deepEqual(retry.critique, diagnosis);
    const final = { ...p, acceptance: [...p.acceptance, '金额保留两位小数'] };
    complete(restored, final);
    assert.deepEqual(restored.state().plan, final);
    assert.equal(restored.state().phase, 'ASSIGN');
    assert.equal(restored.get("SELECT COUNT(*) n FROM jobs WHERE role='critic'").n, 1);
    assert.equal(restored.get("SELECT COUNT(*) n FROM jobs WHERE role='worker'").n, 0);
  } finally {
    restored.db.close();
  }
});
test('APB rejects malformed feedback, changed sessions and unresolved requirements', (t) => {
  const p = load('examples/plan.json');
  for (const stage of ['initial', 'invalid-critic', 'session', 'unresolved']) {
    const s = init(t);
    const block = { status: 'BLOCKED', reason: '未授权' };
    complete(s, stage === 'initial' ? block : p);
    if (stage !== 'initial')
      complete(
        s,
        stage === 'invalid-critic' ? { findings: [{ code: 'E7' }] } : { findings: [] },
        'critic'
      );
    if (stage === 'session') complete(s, p, 'different');
    if (stage === 'unresolved') complete(s, block);
    assert.equal(s.state().phase, 'BLOCKED');
    assert(!s.state().plan);
    assert.equal(s.get("SELECT COUNT(*) n FROM jobs WHERE role='worker'").n, 0);
  }
});
test('deadline prevents further jobs, cancellation survives polling', async (t) => {
  const s = await begin(t);
  const m = s.state();
  m.deadline = 1;
  s.save(m);
  step(s);
  step(s);
  assert.equal(s.state().phase, 'EXPIRED');
  assert.equal(s.get('SELECT count(*) n FROM jobs WHERE cancel=1').n, 2);
});
test('unconfirmed delivery never retried automatically', async (t) => {
  const s = await begin(t);
  s.run("UPDATE jobs SET sid='old',status='UNKNOWN' WHERE role='worker' AND target='units'");
  step(s);
  step(s);
  input(s, 'continue', 'units', '继续');
  step(s);
  assert.equal(s.state().tasks.units.state, 'UNKNOWN');
  assert.equal(s.get("SELECT count(*) n FROM jobs WHERE target='units'").n, 1);
  input(s, 'continue', 'units', 'CONFIRMED 已核实文件，继续检查');
  step(s);
  const j = s.get("SELECT * FROM jobs WHERE target='units' ORDER BY id DESC");
  assert.equal(j.sid, 'old');
  assert.equal(j.status, 'QUEUED');
});
test('missing handoff triggers bounded same-session self-checks, then stops', async (t) => {
  const s = await begin(t);
  for (let n = 0; n < 3; n++) {
    s.run(
      "UPDATE jobs SET sid='old',answer='no handoff',status='DONE' WHERE status='QUEUED' AND target='units'"
    );
    step(s);
  }
  assert.equal(s.state().tasks.units.state, 'BLOCKED');
  assert.equal(s.state().tasks.units.selfChecks, 2);
  assert.equal(s.get("SELECT count(*) n FROM jobs WHERE role='verify'").n, 0);
});
test('actual ACP SDK resumes an old ID on another fixture process', async (t) => {
  const s = init(t),
    cmd = [process.execPath, process.cwd() + '/tests/fake-acp.js'];
  let p = new Peer(cmd, s.dir);
  await p.init();
  await p.open();
  const sid = p.sid;
  p.close();
  p = new Peer(cmd, s.dir);
  t.after(() => p.close());
  await p.init();
  assert.equal(await p.open(sid), 'session/resume');
  assert.equal(sid, p.sid);
  const result = await p.run({ plan: {} }, () => {});
  assert.equal(JSON.parse(result).verdict, 'PASS');
});
test('setup retry only for failed pre-send handshake; cancellation closes queue', (t) => {
  const s = init(t);
  s.run("UPDATE jobs SET status='FAILED', error='unavailable' WHERE id=1");
  step(s);
  assert.equal(s.state().phase, 'BLOCKED');
  input(s, 'retry-setup', '1');
  step(s);
  assert.equal(s.state().phase, 'PLAN');
  assert.equal(s.get('SELECT status FROM jobs').status, 'QUEUED');
  input(s, 'cancel');
  step(s);
  assert.equal(s.state().phase, 'CANCELLED');
  assert.equal(s.get('SELECT cancel FROM jobs').cancel, 1);
});
test('unknown review blocks just its branch and pause prevents new work', async (t) => {
  const s = await begin(t);
  input(s, 'pause');
  step(s);
  const w = s.get("SELECT * FROM jobs WHERE role='worker' AND target='units'");
  fs.writeFileSync(w.cwd + '/units.md', '100 分');
  s.run(
    "UPDATE jobs SET status='DONE',sid='author',answer=? WHERE id=?",
    JSON.stringify({ status: 'READY', summary: 'ok', evidence: ['units.md'] }),
    w.id
  );
  step(s);
  assert.equal(s.state().tasks.units.state, 'RUNNING');
  input(s, 'resume');
  step(s);
  const v = s.get("SELECT * FROM jobs WHERE role='verify'");
  const version = JSON.parse(v.body).candidate.version;
  s.run(
    "UPDATE jobs SET status='DONE',sid='reviewer',answer=? WHERE id=?",
    JSON.stringify({
      version,
      goal: { status: 'UNKNOWN', evidence: 'cannot establish goal' },
      items: [{ index: 0, status: 'UNKNOWN', evidence: 'evidence missing' }],
    }),
    v.id
  );
  step(s);
  assert.equal(s.state().tasks.units.state, 'BLOCKED');
  assert.equal(s.state().tasks.report.state, 'WAITING');
  assert.equal(s.state().phase, 'WORK');
});
test('a live turn gets guidance once on the next boundary, not concurrent calls', async (t) => {
  const s = await begin(t);
  input(s, 'message', 'units', '附上换算依据');
  step(s);
  assert.equal(s.get("SELECT count(*) n FROM jobs WHERE target='units'").n, 1);
  s.run("UPDATE jobs SET status='DONE',sid='x',answer='{}' WHERE target='units'");
  step(s);
  const jobs = s.all("SELECT * FROM jobs WHERE target='units' ORDER BY id");
  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].sid, 'x');
  assert.equal(JSON.parse(jobs[1].body).feedback, '附上换算依据');
});

test('ACP separates progress before a tool from the final streamed JSON', async (t) => {
  const s = init(t);
  const peer = new Peer([process.execPath, process.cwd() + '/tests/fake-acp.js'], s.dir);
  try {
    await peer.init();
    await peer.open();
    const body = { task: { id: 'units', outputs: ['units.md'], work: '换算' }, attempt: 1 };
    const answer = await peer.run(body, () => {});
    assert.ok(answer.startsWith('开始处理。\n{'));
    const { parseJSON } = await import('../src/contracts.js');
    assert.equal(parseJSON(answer).status, 'READY');
  } finally {
    peer.close();
  }
});

test('optional Pi planner receives Codex revision before assignment, with Claude offline', async (t) => {
  const s = init(t, 'pi');
  const draft = load('examples/plan.json');
  draft.tasks[1].requires = ['writing'];
  await planWithPi(s, async (req, role) => {
    assert.equal(role, 'planner');
    assert.deepEqual(Object.keys(req.available), ['codex']);
    return draft;
  });
  assert.equal(s.state().phase, 'CRITIC');
  assert.equal(s.get('SELECT agent FROM jobs WHERE id=?', s.state().current).agent, 'codex');
  complete(s, { verdict: 'REVISE', feedback: ['指定两位小数'] }, 'critic1');
  assert.equal(s.state().phase, 'PLAN');
  assert.equal(s.get("select count(*) n from jobs where role='worker'").n, 0);
  await planWithPi(s, async (req) => {
    assert.deepEqual(req.previous, draft);
    assert.deepEqual(req.feedback, ['指定两位小数']);
    return { ...draft, acceptance: [...draft.acceptance, '保留两位小数'] };
  });
  complete(s, { verdict: 'PASS', feedback: [] }, 'critic2');
  assert.equal(s.state().phase, 'ASSIGN');
  assert.equal(s.state().plan.acceptance.at(-1), '保留两位小数');
});

test('cancel during Pi planning prevents submission to critic', async (t) => {
  const s = init(t, 'pi');
  await planWithPi(s, async () => {
    input(s, 'cancel');
    return load('examples/plan.json');
  });
  assert.equal(s.state().phase, 'CANCELLED');
  assert.equal(s.get('SELECT count(*) n FROM jobs').n, 0);
});

test('inconclusive review allows one supplemental evidence pass without altering checks or candidate', async (t) => {
  const { reverify } = await import('../src/pipeline.js');
  const s = await begin(t);
  const w = s.get("select * from jobs where role='worker' and target='units'");
  fs.writeFileSync(w.cwd + '/units.md', '1 元 = 100 分');
  s.run("update jobs set status='FAILED' where target='amounts'");
  s.run(
    "update jobs set status='DONE',sid='worker',answer=? where id=?",
    JSON.stringify({ status: 'READY', summary: 'ok', evidence: ['units.md'] }),
    w.id
  );
  step(s);
  const first = s.get("select * from jobs where role='verify'");
  const body = JSON.parse(first.body);
  function unknown(id, sid) {
    s.run(
      "update jobs set status='DONE',sid=?,answer=? where id=?",
      sid,
      JSON.stringify({
        version: body.candidate.version,
        goal: { status: 'UNKNOWN', evidence: 'incomplete' },
        items: [{ index: 0, status: 'UNKNOWN', evidence: 'missing' }],
      }),
      id
    );
    step(s);
  }
  unknown(first.id, 'reviewer');
  assert.equal(s.state().phase, 'BLOCKED');
  assert.throws(() => reverify(s, 'units', {}));
  assert.throws(() => reverify(s, 'amounts', { log: 'log' }));
  reverify(s, 'units', { log: 'evidence' });
  const second = s.get("select * from jobs where role='verify' order by id desc");
  assert.equal(second.cwd, first.cwd);
  assert.equal(second.sid, 'reviewer');
  assert.deepEqual(JSON.parse(second.body).checks, body.checks);
  assert.deepEqual(JSON.parse(second.body).candidate, body.candidate);
  assert.equal(s.state().tasks.units.attempt, 1);
  unknown(second.id, 'reviewer');
  assert.throws(() => reverify(s, 'units', { log: 'again' }));
});

test('strict mode blocks a model PASS with missing native evidence across restart', async (t) => {
  const s = await begin(t);
  const m = s.state();
  m.team.codexEvidence = true;
  s.save(m);
  const w = s.get("select * from jobs where role='worker' and target='amounts'");
  fs.writeFileSync(w.cwd + '/values.csv', '1.00\n2.50\n');
  s.run(
    "update jobs set status='DONE',sid='author',answer=? where id=?",
    JSON.stringify({ status: 'READY', summary: 'ok', evidence: ['values.csv'] }),
    w.id
  );
  step(s);
  const review = s.get("select * from jobs where role='verify'");
  const body = JSON.parse(review.body);
  assert.equal(body.executionEvidence.version, body.candidate.version);
  assert.deepEqual(body.executionEvidence.workers[0].gaps, ['no-native-trace']);
  const second = openStore(s.dir);
  try {
    second.run(
      "update jobs set status='DONE',sid='independent',answer=? where id=?",
      JSON.stringify({
        version: body.candidate.version,
        goal: { status: 'PASS', evidence: 'correct amount' },
        items: [{ index: 0, status: 'PASS', evidence: 'correct file' }],
      }),
      review.id
    );
    step(second);
    assert.equal(second.state().tasks.amounts.state, 'BLOCKED');
    assert.equal(second.state().tasks.amounts.review.result, 'UNKNOWN');
    assert.equal(second.state().tasks.report.state, 'WAITING');
  } finally {
    second.db.close();
  }
});

test('a worker question blocks only its task, one matching answer resumes the same session', async (t) => {
  const s = await begin(t);
  const worker = s.get("select * from jobs where role='worker' and target='units'");
  const response = {
    status: 'QUESTION',
    question: '用哪种单位？',
    summary: '已核对输入',
    evidence: ['input'],
  };
  s.run(
    "update jobs set status='DONE',sid='original',answer=? where id=?",
    JSON.stringify(response),
    worker.id
  );
  step(s);
  step(s);
  const m = s.state();
  assert.equal(m.phase, 'WORK');
  assert.equal(m.tasks.units.state, 'BLOCKED');
  assert.equal(m.tasks.amounts.state, 'RUNNING');
  assert.equal(m.tasks.units.question.job, worker.id);
  assert.equal(s.get("select count(*) n from events where kind='worker_question'").n, 1);
  assert.equal(s.get("select count(*) n from jobs where role='verify'").n, 0);
  const answer = (id) => input(s, 'answer', 'units', JSON.stringify({ job: id, message: '元' }));
  answer(worker.id + 1);
  step(s);
  assert.equal(s.state().tasks.units.state, 'BLOCKED');
  answer(worker.id);
  answer(worker.id);
  step(s);
  const jobs = s.all("select * from jobs where target='units' order by id");
  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].sid, 'original');
  assert.equal(JSON.parse(jobs[1].body).feedback, '元');
  assert.equal(s.state().tasks.units.question, undefined);
  assert.equal(s.get("select count(*) n from events where kind='control_rejected'").n, 2);
});
test('controller catch-up queues ready handoffs in turn_end order, not plan order', async (t) => {
  const s = await begin(t);
  for (const k of ['units', 'amounts']) {
    const j = s.get("select * from jobs where role='worker' and target=?", k);
    const file = JSON.parse(j.body).task.outputs[0];
    fs.writeFileSync(j.cwd + '/' + file, 'data');
    s.run(
      "update jobs set status='DONE',sid=?,answer=? where id=?",
      k,
      JSON.stringify({ status: 'READY', summary: 'ok', evidence: [file] }),
      j.id
    );
    s.log('turn_end', k, { job: j.id });
  }
  step(s);
  const vs = s.all("select * from jobs where role='verify' order by id");
  assert.deepEqual(
    vs.map((v) => v.target),
    ['units', 'amounts']
  );
  assert.equal(vs[0].cwd, vs[1].cwd);
  assert.notEqual(JSON.parse(vs[0].body).reviewDir, JSON.parse(vs[1].body).reviewDir);
  s.run("update jobs set status='DONE',sid='amounts',answer='{}' where id=?", vs[0].id);
  step(s);
  assert.match(s.state().tasks.units.blocker, /独立会话/);
});
test('background Pi can cite an existing constraint once, and cannot invent a decision', async (t) => {
  const { resolveQuestion } = await import('../src/pipeline.js');
  const s = await begin(t);
  for (const target of ['units', 'amounts']) {
    const w = s.get("select * from jobs where role='worker' and target=?", target);
    s.run(
      "update jobs set status='DONE',sid=?,answer=? where id=?",
      target,
      JSON.stringify({
        status: 'QUESTION',
        question: '需保留几位小数？',
        summary: '正在核对要求',
        evidence: [],
      }),
      w.id
    );
  }
  step(s);
  assert.equal(s.state().phase, 'BLOCKED');
  let calls = 0;
  const resolver = async (req, role) => {
    calls++;
    assert.equal(role, 'question');
    return { index: req.requirements.findIndex((x) => x.includes('两位小数')) };
  };
  await resolveQuestion(s, 'units', resolver);
  await resolveQuestion(s, 'units', resolver);
  await resolveQuestion(s, 'amounts', async () => ({ index: 0, message: '新权限' }));
  step(s);
  assert.equal(calls, 1);
  const last = s.get("select * from jobs where target='units' order by id desc");
  assert.equal(last.sid, 'units');
  assert.match(JSON.parse(last.body).feedback, /两位小数/);
  assert.equal(s.state().tasks.amounts.state, 'BLOCKED');
  assert.equal(
    s.get("select count(*) n from events where kind='needs_attention' and target='amounts'").n,
    1
  );
});

for (const altered of [false, true])
  test(
    altered
      ? 'plan modified after dispatch blocks a PASS'
      : 'a missed user requirement triggers rework even with passing checks',
    async (t) => {
      const s = await begin(t);
      const w = s.get("select * from jobs where target='units'");
      fs.writeFileSync(w.cwd + '/units.md', '一元等于100分');
      s.run(
        "update jobs set status='DONE',sid='worker',answer=? where id=?",
        JSON.stringify({ status: 'READY', summary: 'done', evidence: ['units.md'] }),
        w.id
      );
      step(s);
      const v = s.get("select * from jobs where role='verify'");
      const b = JSON.parse(v.body);
      const file = v.cwd + '/' + b.finalPlan.file;
      assert.deepEqual(load(file), s.state().plan);
      assert.equal(b.task.work, s.state().plan.tasks.find((k) => k.id === 'units').work);
      assert.equal(
        fs.readFileSync(v.cwd + '/' + b.reviewDir + '/candidate/units.md', 'utf8'),
        '一元等于100分'
      );
      if (altered) {
        fs.chmodSync(file, 0o600);
        fs.writeFileSync(file, '{}');
      }
      const answer = {
        version: b.candidate.version,
        goal: { status: altered ? 'PASS' : 'FAIL', evidence: '任务目标不满足，见 units.md' },
        items: [{ index: 0, status: 'PASS', evidence: '一元等于100分' }],
      };
      s.run(
        "update jobs set status='DONE',sid='reviewer',answer=? where id=?",
        JSON.stringify(answer),
        v.id
      );
      step(s);
      const r = s.state().tasks.units;
      if (altered) {
        assert.equal(r.state, 'BLOCKED');
        assert.match(r.blocker, /验收计划快照已变化/);
      } else {
        const j = s.get('select * from jobs where id=?', r.job);
        assert.equal(j.sid, 'worker');
        assert.equal(j.role, 'worker');
        assert.deepEqual(JSON.parse(j.body).feedback.goal, answer.goal);
      }
    }
  );

test('verifier gets a relative modified repository path and cannot approve an altered tree', async (t) => {
  const s = await begin(t);
  const m = s.state();
  m.plan.tasks.find((t) => t.id === 'amounts').requires = ['coding'];
  s.save(m);
  const w = s.get("SELECT * FROM jobs WHERE role='worker' AND target='amounts'");
  fs.writeFileSync(w.cwd + '/values.csv', '1.00\n2.50\n');
  fs.writeFileSync(w.cwd + '/format.js', 'const precision=2');
  s.run(
    "UPDATE jobs SET status='DONE',sid='author',answer=? WHERE id=?",
    JSON.stringify({ status: 'READY', summary: 'done', evidence: ['values.csv'] }),
    w.id
  );
  step(s);
  const v = s.get("SELECT * FROM jobs WHERE role='verify'");
  const body = JSON.parse(v.body);
  assert.equal(body.repositoryPath, 'amounts-1/repository');
  const code = v.cwd + '/' + body.repositoryPath + '/format.js';
  assert.equal(fs.readFileSync(code, 'utf8'), 'const precision=2');
  fs.chmodSync(code, 0o600);
  fs.writeFileSync(code, 'changed');
  const result = {
    version: body.candidate.version,
    goal: { status: 'PASS', evidence: 'ok' },
    items: [{ index: 0, status: 'PASS', evidence: 'ok' }],
  };
  s.run(
    "UPDATE jobs SET status='DONE',sid='reviewer',answer=? WHERE id=?",
    JSON.stringify(result),
    v.id
  );
  step(s);
  assert.equal(s.state().tasks.amounts.state, 'BLOCKED');
  assert.match(s.state().tasks.amounts.blocker, /仓库已变动/);
});

test('the final verifier edits a new copy then must retest the published version before DONE', async (t) => {
  const s = init(t),
    p = load('examples/plan.json');
  p.tasks = [p.tasks[1]];
  p.final = 'units';
  p.acceptance = ['说明换算关系'];
  complete(s, p);
  complete(s, { findings: [] }, 'critic');
  complete(s, s.state().draft);
  await allocate(s, choices);
  step(s);
  const w = s.get("select * from jobs where role='worker'");
  fs.writeFileSync(w.cwd + '/units.md', '1 元 = 10 分');
  const finish = (id, sid, answer) => {
    s.run(
      "update jobs set status='DONE',sid=?,answer=? where id=?",
      sid,
      JSON.stringify(answer),
      id
    );
    step(s);
  };
  finish(w.id, 'worker', { status: 'READY', summary: 'done', evidence: ['units.md'] });
  const current = () => s.get('select * from jobs where id=?', s.state().tasks.units.job);
  const first = current(),
    body = JSON.parse(first.body);
  const review = (version, status) => ({
    version,
    goal: { status, evidence: 'amount' },
    items: body.checks.map((_, index) => ({ index, status, evidence: 'amount' })),
  });
  finish(first.id, 'verifier', review(body.candidate.version, 'FAIL'));
  const repair = current(),
    b = JSON.parse(repair.body);
  assert.equal(repair.role, 'verify');
  assert.equal(repair.sid, 'verifier');
  assert.equal(b.feedback.result, 'FAIL');
  fs.writeFileSync(repair.cwd + '/' + b.repairDir + '/units.md', '1 元 = 100 分');
  finish(repair.id, 'verifier', {
    version: b.candidate.version,
    status: 'READY',
    summary: 'fixed',
    evidence: ['100'],
  });
  const retest = current(),
    next = JSON.parse(retest.body);
  assert.equal(retest.role, 'verify');
  assert.notEqual(next.candidate.version, body.candidate.version);
  assert.equal(s.state().phase, 'WORK');
  assert.equal(fs.readFileSync(w.cwd + '/units.md', 'utf8'), '1 元 = 10 分');
  assert.equal(next.executionEvidence.workers[0].previousVersion, body.candidate.version);
  assert.equal(s.get("select count(*) n from jobs where role='worker'").n, 1);
  finish(retest.id, 'verifier', {
    ...review(next.candidate.version, 'PASS'),
    report: '1 元等于 100 分，复测通过。',
  });
  assert.equal(s.state().phase, 'DONE');
  const { report } = await import('../src/pipeline.js');
  assert.match(report(s.state()), /1 元等于 100 分/);
  assert(!report(s.state()).includes('1 元 = 10 分'));
});

import { diagnose } from '../src/pipeline.js';
test('a real BLOCKED handoff permits bounded self-checks only on the original session', async (t) => {
  const s = await begin(t);
  for (let i = 0; i < 3; i++) {
    const id = s.state().tasks.units.job;
    s.run(
      "update jobs set status='DONE',sid='same',answer=? where id=?",
      JSON.stringify({ status: 'BLOCKED', summary: '本地断言失败', evidence: ['output'] }),
      id
    );
    step(s);
    await diagnose(s, async (req, role) => {
      assert.equal(role, 'diagnosis');
      assert.equal(req.allowed.includes('SELF_CHECK'), i < 2);
      return { action: 'SELF_CHECK', reason: '仅检查本地文件' };
    });
    const r = s.state().tasks.units;
    assert.equal(r.state, i < 2 ? 'RUNNING' : 'BLOCKED');
    assert.equal(s.get('select sid from jobs where id=?', r.job).sid, 'same');
  }
  assert.equal(s.state().tasks.units.diagnosis.action, 'ESCALATE');
  assert.equal(s.get("select count(*) n from jobs where target='units'").n, 3);
});
test('quiet and unknown jobs cannot be retried by a diagnostic answer', async (t) => {
  const s = await begin(t);
  const id = s.state().tasks.units.job;
  s.run("update jobs set status='RUNNING',sid='same',touched=0 where id=?", id);
  step(s);
  let calls = 0;
  const unsafe = async () => {
    calls++;
    return { action: 'SELF_CHECK', reason: 'retry' };
  };
  await diagnose(s, unsafe);
  await diagnose(s, unsafe);
  assert.equal(calls, 1);
  assert.equal(s.state().tasks.units.state, 'RUNNING');
  s.run("update jobs set status='UNKNOWN' where id=?", id);
  step(s);
  await diagnose(s, unsafe);
  assert.equal(calls, 2);
  assert.equal(s.state().tasks.units.state, 'UNKNOWN');
  assert.equal(s.get("select count(*) n from jobs where target='units'").n, 1);
});
test('a delayed diagnosis cannot undo manual intervention', async (t) => {
  const s = await begin(t);
  const id = s.state().tasks.units.job;
  s.run(
    "update jobs set status='DONE',sid='same',answer=? where id=?",
    JSON.stringify({ status: 'BLOCKED', summary: 'need input', evidence: [] }),
    id
  );
  step(s);
  await diagnose(s, async () => {
    input(s, 'continue', 'units', '用户补充');
    return { action: 'SELF_CHECK', reason: 'obsolete' };
  });
  assert.equal(s.get("select count(*) n from jobs where target='units'").n, 2);
  assert.equal(s.get("select count(*) n from events where kind='decision_obsolete'").n, 1);
});

test('pause between decision and application persists the answer and does not re-infer', async (t) => {
  const s = await begin(t);
  const { resolveQuestion } = await import('../src/pipeline.js');
  const id = s.state().tasks.units.job;
  s.run(
    "update jobs set status='DONE',sid='origin',answer=? where id=?",
    JSON.stringify({ status: 'QUESTION', question: '目标？', summary: '待定', evidence: [] }),
    id
  );
  step(s);
  let calls = 0;
  const choose = async () => {
    calls++;
    input(s, 'pause');
    return { index: 0 };
  };
  await resolveQuestion(s, 'units', choose);
  assert.equal(s.get("select status from decisions where role='question'").status, 'READY');
  const again = openStore(s.dir);
  try {
    input(again, 'resume');
    step(again);
    await resolveQuestion(again, 'units', choose);
    await resolveQuestion(again, 'units', choose);
    step(again);
    assert.equal(calls, 1);
    assert.equal(again.get("select count(*) n from events where kind='worker_answer'").n, 1);
    assert.equal(
      again.get("select sid from jobs where target='units' order by id desc").sid,
      'origin'
    );
  } finally {
    again.db.close();
  }
});
test('a crashed Pi question lookup can resume from the durable request', async (t) => {
  const s = await begin(t);
  const { resolveQuestion } = await import('../src/pipeline.js');
  const id = s.state().tasks.units.job;
  s.run(
    "update jobs set status='DONE',sid='origin',answer=? where id=?",
    JSON.stringify({ status: 'QUESTION', question: '目标？', summary: '待定', evidence: [] }),
    id
  );
  step(s);
  s.log('question_lookup', 'units', { job: id });
  s.run(
    "INSERT INTO decisions(key,role,target,status,request,tries,through) VALUES(?,'question','units','RUNNING',?,1,1)",
    'question/' + id,
    JSON.stringify({ requirements: [s.state().request], question: '目标？' })
  );
  await resolveQuestion(s, 'units', async (req) => {
    assert(req.supervisor.tasks.length);
    return { index: 0 };
  });
  step(s);
  assert.equal(s.state().tasks.units.state, 'RUNNING');
  assert.equal(s.get("select tries from decisions where role='question'").tries, 2);
});

test('planning failure receives advisory diagnosis without a new dispatch', async (t) => {
  const s = init(t);
  s.run("update jobs set status='UNKNOWN',error='lost connection'");
  step(s);
  await diagnose(s, async (req) => {
    assert.deepEqual(req.allowed, ['ESCALATE']);
    return { action: 'ESCALATE', reason: '检查原会话' };
  });
  assert.equal(s.state().diagnosis.reason, '检查原会话');
  assert.equal(s.get('select count(*) n from jobs').n, 1);
});

test('assignment sees bounded history while Worker and question authority remain mission-local', async (t) => {
  const { resolveQuestion } = await import('../src/pipeline.js');
  const s = init(t);
  const shared = (await import('../src/memory.js')).memoryStore();
  try {
    shared.run(
      "insert into memory values(1,'old','task','样例金额','样例金额','已完成','旧的单位是美元')"
    );
    shared.run(
      'insert into items(rowid,goal,keywords,summary,lesson) select id,goal,keywords,summary,lesson from memory'
    );
  } finally {
    shared.db.close();
  }
  complete(s, load('examples/plan.json'));
  complete(s, { findings: [] }, 'critic');
  complete(s, s.state().draft);
  await allocate(s, (req) => {
    assert.equal(req.referenceOnly[0].lesson, '旧的单位是美元');
    return choices(req);
  });
  step(s);
  const w = s.get("select * from jobs where target='units'");
  assert(!w.body.includes('美元'));
  s.run(
    "update jobs set status='DONE',sid='origin',answer=? where id=?",
    JSON.stringify({
      status: 'QUESTION',
      question: '样例金额的单位？',
      summary: '核实',
      evidence: [],
    }),
    w.id
  );
  step(s);
  await resolveQuestion(s, 'units', async (req) => {
    assert(req.referenceOnly.length);
    assert(!JSON.stringify(req.requirements).includes('美元'));
    return { index: -1 };
  });
  assert.equal(s.get("select count(*) n from jobs where target='units'").n, 1);
  assert.equal(s.state().tasks.units.state, 'BLOCKED');
});

test('manual answers retire a suspended question after controller restart', async (t) => {
  const { retireObsolete, checkpoint } = await import('../src/decisions.js');
  const s = await begin(t);
  const id = s.state().tasks.units.job;
  s.run(
    "update jobs set status='DONE',sid='origin',answer=? where id=?",
    JSON.stringify({ status: 'QUESTION', question: '目标？', summary: '待定', evidence: [] }),
    id
  );
  step(s);
  s.run(
    "INSERT INTO decisions(key,role,target,status,request,tries,through) VALUES(?,'question','units','RUNNING','{}',1,1)",
    'question/' + id
  );
  input(s, 'continue', 'units', '手动答复');
  step(s);
  retireObsolete(s, s.state());
  assert.deepEqual(checkpoint(s).decisions, []);
  assert.equal(s.get("select count(*) n from jobs where target='units'").n, 2);
});

test('deep interview persists one question, binds a reply to the same Planner and preserves it through revision', async (t) => {
  const s = init(t, 'claude', true);
  const first = s.get('select * from jobs');
  const body = JSON.parse(first.body);
  assert.match(body.planningSkill, /Deep Interview/);
  assert(JSON.stringify(body.schema).includes('QUESTION'));
  const q = {
    status: 'QUESTION',
    question: '最终单位是什么？',
    summary: '要汇总金额',
    reason: '决定结果单位',
  };
  complete(s, q, 'original');
  assert.equal(s.state().phase, 'CLARIFY');
  for (let i = 0; i < 3; i++) step(s);
  assert.equal(s.get('select count(*) n from jobs').n, 1);
  const restored = openStore(s.dir);
  try {
    input(restored, 'clarify', '2', '无效');
    input(restored, 'clarify', '1', '元');
    input(restored, 'clarify', '1', '重复');
    step(restored);
    assert.equal(restored.get("select count(*) n from events where kind='control_rejected'").n, 2);
    const next = restored.get('select * from jobs where id=2');
    assert.equal(next.sid, 'original');
    assert.equal(next.role, 'planner');
    assert.equal(JSON.parse(next.body).clarifications[0].answer, '元');
    complete(restored, { ...q, question: '保留几位？' }, 'original');
    input(restored, 'clarify', '2', '两位小数');
    step(restored);
    assert.equal(restored.state().revision, 0);
    complete(restored, load('examples/plan.json'), 'original');
    assert.equal(restored.state().phase, 'CRITIC');
    const critic = JSON.parse(restored.get('select * from jobs where id=4').body);
    assert.deepEqual(
      critic.clarifications.map((a) => a.answer),
      ['元', '两位小数']
    );
    assert(!critic.planningSkill);
    complete(restored, { verdict: 'REVISE', feedback: ['明确精度'] }, 'reviewer');
    const fix = restored.get('select * from jobs where id=5');
    assert.equal(fix.sid, 'original');
    assert.deepEqual(JSON.parse(fix.body).clarifications, critic.clarifications);
    complete(restored, load('examples/plan.json'), 'original');
    complete(restored, { verdict: 'PASS', feedback: [] }, 'reviewer2');
    await allocate(restored, (req) => {
      assert.deepEqual(req.clarifications, critic.clarifications);
      return choices(req);
    });
    step(restored);
    for (const j of restored.all("select * from jobs where role='worker'")) {
      const task = JSON.parse(j.body);
      assert.deepEqual(task.clarifications, critic.clarifications);
      assert(!task.planningSkill);
    }
  } finally {
    restored.db.close();
  }
});

test('a pause committed between scheduler snapshot and claim prevents a new ACP session', (t) => {
  const s = init(t);
  const snapshot = s.state();
  const id = snapshot.current;
  input(s, 'pause');
  assert.equal(claimJob(s, id), false);
  step(s);
  assert.equal(s.get('SELECT count(*) AS n FROM inbox').n, 0);
  assert.equal(s.state().paused, true);
  assert.equal(claimJob(s, id), false);
  assert.equal(s.get('SELECT status FROM jobs WHERE id=?', id).status, 'QUEUED');
  assert.equal(s.get('SELECT count(*) AS n FROM dispatch').n, 0);
  input(s, 'resume');
  step(s);
  assert.equal(claimJob(s, id), true);
  assert.equal(s.get('SELECT stage FROM dispatch WHERE job=?', id).stage, 'OPENING');
});
