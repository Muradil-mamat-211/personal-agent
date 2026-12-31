import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { permission, isolatedCheck } from '../src/permissions.js';
import { addJob, job, openStore, taskView } from '../src/store.js';
import { step, create } from '../src/pipeline.js';
import { parseVerdictJSON, Team, verdict } from '../src/contracts.js';
import { usageRows, totals, recordMeter } from '../src/ledger.js';
import { sampleQuota } from '../src/usage.js';
import { resolveIssue } from '../src/autonomy.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-dispatch-')),
    s = openStore(dir + '/mission');
  const team = Team.parse(JSON.parse(fs.readFileSync('config/duo/team.json')));
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { force: true, recursive: true });
  });
  return { s, dir, team };
}
test('reserve routing before the first Job detaches a session chain without creating a checkpoint', async (t) => {
  const { s, team } = setup(t);
  const tasks = ['A', 'B', 'C'].map((id, i) => ({
    id,
    checks: ['check'],
    needs: i ? ['ABC'[i - 1]] : [],
    work: 'code',
    outputs: ['out'],
    requires: ['coding'],
  }));
  const m = {
    mode: 'live',
    team,
    phase: 'WORK',
    controller: 'codex',
    autonomous: true,
    request: 'code',
    deadline: Date.now() + 60000,
    quota: { codex: { remaining: 7, at: Date.now() } },
    plan: { goal: 'code', constraints: [], tasks, final: 'C', acceptance: [] },
    tasks: Object.fromEntries(
      tasks.map((t) => [
        t.id,
        {
          state: 'WAITING',
          agent: 'codex',
          needs: t.needs,
          attempt: 1,
          selfChecks: 0,
          sessionRoot: 'A',
          continueFrom: t.needs[0],
        },
      ])
    ),
  };
  s.save(m);
  assert.equal(job(s, undefined), undefined);
  step(s);
  const { A, B, C } = s.state().tasks;
  assert.equal(A.agent, 'antigravity');
  assert.equal(A.checkpoint, undefined);
  assert.equal(A.moves, undefined);
  assert.equal(job(s, A.job).status, 'QUEUED');
  assert.equal(B.sessionRoot, 'B');
  assert.equal(B.continueFrom, undefined);
  assert.equal(C.continueFrom, 'B');
  assert.equal(s.get('select count(*) n from jobs').n, 1);
  assert.equal(taskView(s.db, s.state().tasks).A.state, 'QUEUED');
  assert.equal(s.state().tasks.A.state, 'RUNNING');
  m.tasks.A.state = 'BLOCKED';
  s.save(m);
  await resolveIssue(s, m, assert.fail, assert.fail);
  assert.equal(s.state().tasks.A.state, 'DEFERRED');
});
test('permissions require scoped commands and one-time options, never display text or permanent grants', (t) => {
  const { dir } = setup(t);
  fs.writeFileSync(dir + '/out', 'x');
  fs.symlinkSync('/etc/passwd', dir + '/linked');
  const ctx = { cwd: dir, sessionCwd: dir, role: 'worker' };
  const check = (command, more = {}, role = 'worker') =>
    permission(
      {
        toolCall: { kind: 'execute', title: 'ls', rawInput: { command, ...more } },
        options: ['allow_always', 'allow_once', 'reject_once'].map((kind) => ({
          kind,
          optionId: kind,
        })),
      },
      { ...ctx, role }
    );
  for (const line of ['ls -lah && date -u', 'node -v', 'wc -l out'])
    assert.equal(check(line).outcome.optionId, 'allow_once');
  for (const line of [
    'ls; id',
    'ls\nid',
    'wc -l linked',
    'wc -c ../out',
    'curl example.com',
    'node -e "1+1"',
    undefined,
  ])
    assert.equal(check(line).outcome.optionId, 'reject_once');
  assert(!check('ls', { cwd: '/tmp' }).allowed);
  assert(!check('ls', { network: true }).allowed);
  assert(!check('ls', {}, 'planner').allowed);
  assert.equal(
    permission({ options: [{ kind: 'allow_always', optionId: 'a' }] }, ctx).outcome.outcome,
    'cancelled'
  );
});
test('disposable test cannot modify the original, inherit credentials or see host files', async (t) => {
  const { dir } = setup(t);
  fs.writeFileSync(
    dir + '/test.js',
    "const fs=require('node:fs');if(fs.existsSync('/etc/passwd')||fs.existsSync('.env')||process.env.PA_PRIVATE)process.exit(2);fs.writeFileSync('changed','yes');console.log('inside')"
  );
  fs.writeFileSync(dir + '/.env', 'x');
  const result = await isolatedCheck(dir, ['--test', 'test.js']);
  if (result.status === 'unavailable') return t.skip('bubblewrap unavailable');
  assert.equal(result.exitCode, 0, result.output);
  assert.match(result.output, /inside/);
  assert(!fs.existsSync(dir + '/changed'));
});
test('only surplus closing braces are removed, failure and version are authoritative', () => {
  const items = [0, 1].map((index) => ({
    index,
    status: index ? 'FAIL' : 'PASS',
    evidence: 'quoted }}]',
  }));
  const raw = JSON.stringify({ items, version: 'v1' })
    .replaceAll('"}', '"}}')
    .replace('v1"}}', 'v1"}');
  const { value, removed } = parseVerdictJSON(raw);
  assert.equal(removed, 2);
  assert.equal(verdict(value, ['a', 'b'], 'v1').result, 'FAIL');
  assert.throws(() => verdict(value, ['a', 'b'], 'v2'));
  assert.throws(() => parseVerdictJSON(raw.slice(0, -1)));
});
test('interrupted ACP usage is reconciled without counting a completed job twice', (t) => {
  const { s } = setup(t);
  const usage = { cached: 20, input: 60, output: 10, total: 90 };
  for (const role of ['worker', 'verify']) {
    const id = addJob(s, role, 'A', 'codex', s.dir, {});
    s.log('token_usage', 'A', { job: id, ...usage });
    if (role === 'worker')
      recordMeter(s, { job: id, agent: 'codex', role, target: 'A', sid: 's' }, usage);
  }
  const rows = totals(usageRows(s.db));
  assert.equal(rows.length, 2);
  assert(rows.every((r) => r.turns === 1 && r.total === 90 && r.uncached === 60));
});
test('synchronous quota sample exposes both fresh windows without waiting for another provider', (t) => {
  const { s, dir, team } = setup(t);
  const prev = process.env.CODEX_HOME;
  process.env.CODEX_HOME = dir;
  t.after(() => {
    if (prev) process.env.CODEX_HOME = prev;
    else delete process.env.CODEX_HOME;
  });
  fs.mkdirSync(dir + '/sessions');
  fs.writeFileSync(
    dir + '/sessions/log.jsonl',
    JSON.stringify({
      timestamp: new Date().toISOString(),
      payload: { rate_limits: { primary: { used_percent: 23 }, secondary: { used_percent: 92 } } },
    })
  );
  s.save({ phase: 'ASSIGN', team, autonomous: true });
  sampleQuota(s);
  const q = s.state().quota.codex;
  assert.equal(q.remaining, 8);
  assert.deepEqual(
    q.buckets.map((x) => x.remainingPercent),
    [77, 8]
  );
});
test(
  'real ACP transport retains the planner and worker sessions after denial and retries only verdict formatting',
  { timeout: 45000 },
  async (t) => {
    const { s, dir, team } = setup(t);
    for (const a of Object.values(team.agents))
      a.command = [process.execPath, path.resolve('tests/fake-acp.js'), '--denial-regression'];
    team.autoMemory = false;
    create(s, { team, request: 'test local report', seconds: 35 });
    const result = await promisify(execFile)(process.execPath, ['src/host.js', s.dir], {
      env: { ...process.env, CODEX_HOME: dir + '/mock', PA_MEMORY: dir + '/memory' },
      timeout: 40000,
    });
    assert.equal(
      s.state().phase,
      'DONE',
      result.stderr +
        JSON.stringify(
          s.all(
            "select kind,target,substr(data,1,180) detail from events where kind in ('needs_attention','exception','permission','deferred','permission_interrupted','tool_call')"
          )
        )
    );
    for (const target of ['planning', 'amounts']) {
      const item = s.get(
        "SELECT data FROM events WHERE kind='permission_resume' AND target=?",
        target
      );
      assert(item, target);
      const d = JSON.parse(item.data);
      assert(job(s, d.job).sid);
      assert.equal(job(s, d.previous).sid, job(s, d.job).sid);
    }
    assert.equal(s.get("select count(*) n from events where kind='verifier_format_retry'").n, 1);
    assert.equal(s.get("select count(*) n from jobs where role='verify'").n, 2);
    assert.equal(s.get("select count(distinct sid) n from jobs where role='verify'").n, 1);
    assert.equal(
      totals(usageRows(s.db)).reduce((sum, r) => sum + (r.total ?? 0), 0),
      240
    );
    const check = JSON.parse(
      s.get("select data from events where kind='permission_interrupted' and target='amounts'").data
    ).check;
    assert(check && (check.status === 'unavailable' || check.output.includes('isolated-check')));
  }
);
test(
  'a pending write at cancellation remains UNKNOWN with usage intact',
  { timeout: 25000 },
  async (t) => {
    const { s, dir, team } = setup(t);
    for (const a of Object.values(team.agents))
      a.command = [
        process.execPath,
        path.resolve('tests/fake-acp.js'),
        '--denial-regression',
        '--pending-write',
      ];
    team.autoMemory = false;
    create(s, { team, request: 'not safe to replay', seconds: 20 });
    await promisify(execFile)(process.execPath, ['src/host.js', s.dir], {
      env: { ...process.env, CODEX_HOME: dir + '/mock', PA_MEMORY: dir + '/memory' },
      timeout: 24000,
    });
    const j = s.get("select * from jobs where target='amounts' order by id desc");
    assert.equal(j.status, 'UNKNOWN');
    assert.equal(
      s.get("select count(*) n from events where kind='permission_resume' and target='amounts'").n,
      0
    );
    assert.equal(
      s.get(
        "select json_extract(data,'$.delta.total') n from events where kind='usage_record' and target='amounts'"
      ).n,
      120
    );
  }
);
test('missing checks stay in the original session. Exhausting the nudge budget sends an exception to independent review', (t) => {
  const { s, team } = setup(t);
  team.maxSelfChecks = 1;
  const a = {
    id: 'A',
    work: 'work',
    needs: [],
    outputs: ['out'],
    checks: ['one', 'two'],
    requires: ['coding'],
  };
  const b = { ...a, id: 'B', needs: ['A'] };
  const m = {
    mode: 'live',
    team,
    phase: 'WORK',
    controller: 'codex',
    autonomous: true,
    deadline: Date.now() + 60000,
    reviewPolicy: 'selective',
    goalReview: true,
    sharedVerifier: true,
    plan: { tasks: [a, b], goal: 'work', constraints: [], acceptance: [], final: 'B' },
    request: 'work',
    tasks: {
      A: { state: 'WAITING', agent: 'codex', selfChecks: 0, attempt: 1, needs: [] },
      B: { state: 'WAITING', agent: 'codex', selfChecks: 0, attempt: 1, needs: ['A'] },
    },
  };
  s.save(m);
  step(s);
  const answer = {
    status: 'READY',
    summary: 'ready',
    evidence: ['out'],
    selfCheck: [{ index: 0, status: 'PASS', evidence: 'one' }],
  };
  for (let i = 0; i < 2; i++) {
    const j = job(s, s.state().tasks.A.job);
    assert.equal(j.role, 'worker');
    if (i) assert.equal(j.sid, 'original');
    fs.writeFileSync(j.cwd + '/out', 'x');
    s.run(
      "update jobs set status='DONE',sid='original',answer=? where id=?",
      JSON.stringify(answer),
      j.id
    );
    step(s);
    assert.equal(s.state().tasks.B.state, 'WAITING');
  }
  assert.equal(s.state().tasks.A.state, 'VERIFYING');
  assert.equal(job(s, s.state().tasks.A.job).role, 'verify');
});
