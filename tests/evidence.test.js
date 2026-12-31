import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionUsage,
  usage,
  extractTurn,
  checkBundle,
  sensitive,
  bundle,
} from '../src/evidence.js';
import { hash } from '../src/workspace.js';
import { openStore } from '../src/store.js';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const opts = { root: '/mission', cwd: '/mission/work/a', sid: 'only-worker', turnNumber: 1 };
const row = (type, payload) => ({ type, payload });
const log = (events) => Buffer.from(events.map((e) => JSON.stringify(e)).join('\n') + '\n');
const meta = row('session_meta', {
  id: opts.sid,
  cwd: opts.cwd,
  base_instructions: 'private prompt',
});
function turn(turn_id, cmd = 'cat inputs/data.csv', output = '1.00') {
  return [
    row('event_msg', { type: 'task_started', turn_id }),
    row('turn_context', {
      turn_id,
      cwd: opts.cwd,
      sandbox_policy: { type: 'workspace-write', network_access: false },
      permission_profile: { network: 'restricted' },
      approval_policy: 'on-request',
    }),
    row('response_item', { type: 'reasoning', text: 'private trace' }),
    row('response_item', { type: 'message', text: 'private message' }),
    row('response_item', { type: 'custom_tool_call', name: 'exec', call_id: 'c1', input: cmd }),
    row('response_item', {
      type: 'custom_tool_call_output',
      call_id: 'c1',
      output: [{ text: output }],
    }),
    row('event_msg', { type: 'task_complete', turn_id }),
  ];
}
test('Codex evidence selects exact turn and workspace, omits messages and previous commands', () => {
  const buf = log([meta, ...turn('one', 'old command'), ...turn('two')]);
  const x = extractTurn(buf, { ...opts, turnNumber: 2 });
  assert.deepEqual(x.gaps, []);
  assert.equal(x.calls[0].command, 'cat inputs/data.csv');
  assert.equal(x.policy.networkAccess, false);
  assert(!/private|old command/.test(JSON.stringify(x)));
  assert.throws(() => extractTurn(buf, opts));
  assert.throws(() => extractTurn(buf, { ...opts, sid: 'foreign-session', turnNumber: 2 }));
  assert.throws(() => extractTurn(buf, { ...opts, cwd: '/mission/work/b', turnNumber: 2 }));
  assert.throws(() => extractTurn(log([meta, ...turn('one').slice(0, -1)]), opts));
});
test('sensitive fields, over-budget and incomplete tool records are not treated as full proof', () => {
  const sample = extractTurn(
    log([meta, ...turn('one', 'printenv API_KEY', 'Authorization: Bearer hidden1234')]),
    opts
  );
  assert(!JSON.stringify(sample).includes('hidden1234'));
  assert(sample.gaps.includes('withheld'));
  assert(sensitive('export OPENAI_API_KEY=abc'));
  const missing = turn('one', 'a'.repeat(5000));
  missing.splice(-2, 1);
  const limited = extractTurn(log([meta, ...missing]), opts);
  assert(limited.gaps.includes('truncated'));
  assert(limited.gaps.includes('missing-tool-result'));
});
test('bundle includes only verified ancestors, fails closed on modified execution evidence', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'pa-bundle-')),
    s = openStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const m = {
    team: {},
    tasks: {},
    plan: {
      tasks: [
        { id: 'a', needs: [] },
        { id: 'b', needs: ['a'] },
        { id: 'other', needs: [] },
      ],
    },
  };
  for (const [idx, t] of m.plan.tasks.entries()) {
    const manifest = { version: t.id + '-v1', task: t.id };
    const j = {
      id: idx + 1,
      role: 'worker',
      sid: 's' + idx,
      target: t.id,
      agent: 'codex',
      cwd: path.join(dir, 'work', t.id),
    };
    s.run(
      "insert into jobs(id,role,target,status,cwd,sid) values(?, 'worker',?,'DONE',?,?)",
      j.id,
      t.id,
      j.cwd,
      j.sid
    );
    s.log('tool_call', t.id, {
      job: j.id,
      id: 'tool',
      kind: 'execute',
      title: 'not exported',
      status: 'in_progress',
    });
    s.log('tool_call_update', t.id, { job: j.id, id: 'tool', status: 'completed' });
    const r = (m.tasks[t.id] = { state: 'PASSED', manifest, job: 100 + idx });
    const inputs = Object.fromEntries(t.needs.map((k) => [k, m.tasks[k].manifest]));
    const res = bundle(s, m, t, j, manifest, inputs);
    r.evidence = res.info;
    const body = JSON.stringify({ executionEvidence: res.evidence });
    s.run("insert into jobs(id,role,target,body) values(?,'verify',?,?)", r.job, t.id, body);
    checkBundle(r, { body });
    assert(!body.includes('not exported'));
    if (t.id === 'b') {
      assert.deepEqual(
        res.evidence.workers.map((w) => w.task),
        ['b', 'a']
      );
      assert.equal(res.info.calls, 2);
      assert.equal(res.evidence.workers[0].inputs.a, 'a-v1');
      assert.throws(() => checkBundle(r, { body: body.replace('completed', 'failed') }));
      assert.throws(() => checkBundle({ ...r, manifest: { version: 'obsolete' } }, { body }));
    }
  }
});
test('usage reads the last cumulative counter once per native session and flags unavailable logs', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'pa-meter-')),
    s = openStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const sid = '00000000-0000-0000-0000-123456789abc';
  const folder = path.join(dir, 'sessions', '2026', '12', '01');
  fs.mkdirSync(folder, { recursive: true });
  const count = (n) =>
    row('event_msg', {
      type: 'token_count',
      info: {
        total_token_usage: {
          input_tokens: n,
          cached_input_tokens: 3,
          output_tokens: 2,
          total_tokens: n + 2,
        },
      },
    });
  const buf = log([row('session_meta', { id: sid, cwd: dir }), count(10), count(30)]);
  fs.writeFileSync(path.join(folder, 'rollout-' + sid + '.jsonl'), buf);
  assert.throws(() => sessionUsage(buf, sid, '/foreign'));
  for (const id of [sid, sid, 'invalid'])
    s.run(
      "insert into jobs(role,target,agent,sid,cwd,touched) values('worker','a','codex',?,?,?)",
      id,
      dir,
      Date.UTC(2026, 11, 1)
    );
  const r = usage(s, dir);
  assert.equal(r.unavailable, 1);
  assert.equal(r.sessions.length, 2);
  assert.deepEqual(r.totals, {
    samples: 2,
    input: 30,
    cached: 3,
    uncached: 27,
    output: 2,
    total: 32,
  });
  assert(!JSON.stringify(r).includes(sid));
});
