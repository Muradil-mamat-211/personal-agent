import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, Team, assign, ready, verdict, allocationContext } from '../src/contracts.js';
const load = (p) => JSON.parse(readFileSync(p));
const t = Team.parse(load('config/claude/team.json')),
  p = validate(load('examples/plan.json'), t);
const assignment = p.tasks.map((x, i) => ({
  task: x.id,
  agent: i === 1 ? 'claude' : 'codex',
  reason: '符合技能',
}));
test('Pi gets human preferences and current capacity, cannot select ineligible agents', () => {
  const request = allocationContext(p, t, '偏好', { codex: 1 });
  assert.equal(request.agentMemory, '偏好');
  assert.equal(request.candidates[0].eligible[0].busy, 1);
  for (const bad of [
    assignment.slice(1),
    [assignment[1], ...assignment.slice(1)],
    assignment.map((a) => ({ ...a, agent: 'claude' })),
  ])
    assert.throws(() => assign(p, t, bad));
});
test('plan is a connected DAG with confined outputs', () => {
  for (const edit of [
    (x) => (x[0].needs = ['report']),
    (x) => (x[2].needs = ['units']),
    (x) => (x[1].outputs = ['../x']),
    (x) => (x[0].needs = ['missing']),
    (x) => (x[0].requires = ['browser']),
    (x) => (x[0].id = 'units'),
  ]) {
    const bad = structuredClone(p);
    edit(bad.tasks);
    assert.throws(() => validate(bad, t));
  }
});
test('two branches must both pass', () => {
  const m = assign(p, t, assignment);
  assert.deepEqual(
    ready(p, m).map((a) => a.id),
    ['amounts', 'units']
  );
  m.amounts.state = 'PASSED';
  m.units.state = 'VERIFYING';
  assert.equal(ready(p, m).length, 0);
  m.units.state = 'PASSED';
  assert.equal(ready(p, m)[0].id, 'report');
});
test('review cannot skip checks or use stale results', () => {
  const r = { version: 'v1', items: [{ index: 0, status: 'PASS', evidence: 'x' }] };
  assert.throws(() => verdict(r, [1, 2], 'v1'));
  assert.throws(() => verdict(r, [1], 'v2'));
  assert.equal(verdict(r, [1], 'v1').result, 'PASS');
});
import { parseJSON } from '../src/contracts.js';
test('adapter diagnostics before JSON are retained in transcript but do not break validation', () => {
  assert.deepEqual(parseJSON('Warning: metadata unavailable\n\n{"verdict":"PASS"}'), {
    verdict: 'PASS',
  });
  assert.throws(() => parseJSON('{"verdict":"PASS"} extra'));
  assert.throws(() => parseJSON('{"verdict":'));
});

test('allocation shows competing specialists, dispatch favors the long branch without a layer barrier', () => {
  const q = structuredClone(p);
  q.tasks[1].requires = ['writing'];
  q.tasks.push({ ...q.tasks[1], id: 'mid', needs: ['units'] });
  q.tasks[2].needs = ['amounts', 'mid'];
  const plan = validate(q, t);
  const ctx = allocationContext(plan, t, '写作优先给 Claude');
  assert.equal(ctx.parallel, t.parallel);
  const units = ctx.candidates.find((x) => x.task === 'units');
  assert.deepEqual(units.eligible.find((x) => x.name === 'codex').reservedFor, ['amounts']);
  assert.equal(units.chain, 3);
  const tasks = Object.fromEntries(plan.tasks.map((x) => [x.id, { state: 'WAITING' }]));
  assert.deepEqual(
    ready(plan, tasks).map((x) => x.id),
    ['units', 'amounts']
  );
  tasks.units.state = 'PASSED';
  tasks.amounts.state = 'VERIFYING';
  assert.deepEqual(
    ready(plan, tasks).map((x) => x.id),
    ['mid']
  );
});

test('goal review remains independent of the checklist and fails closed on missing evidence', () => {
  const x = { version: 'v1', items: [{ index: 0, status: 'PASS', evidence: 'format matches' }] };
  assert.throws(() => verdict(x, ['format'], 'v1', true));
  for (const status of ['PASS', 'UNKNOWN', 'FAIL']) {
    const withGoal = { ...x, goal: { status, evidence: 'checked the actual amounts' } };
    assert.equal(verdict(withGoal, ['format'], 'v1', true).result, status);
  }
  assert.throws(() =>
    verdict({ ...x, goal: { status: 'PASS', evidence: ' ' } }, ['format'], 'v1', true)
  );
  assert.equal(
    verdict(
      {
        ...x,
        goal: { status: 'PASS', evidence: 'ok' },
        items: [{ index: 0, status: 'FAIL', evidence: 'wrong' }],
      },
      ['format'],
      'v1',
      true
    ).result,
    'FAIL'
  );
});
