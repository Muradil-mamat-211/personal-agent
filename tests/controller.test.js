import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { openStore } from '../src/store.js';
import { checkpoint } from '../src/decisions.js';
import { create } from '../src/pipeline.js';
import { Team } from '../src/contracts.js';
import { curate } from '../src/curation.js';
import { codexController } from '../src/controller.js';
import { Peer } from '../src/acp.js';
import {
  caseKey,
  selectCases,
  libraryScope,
  publishCase,
  materialize,
  safeForRecall,
} from '../src/library.js';
import { hash } from '../src/workspace.js';
const cmd = [process.execPath, path.resolve('tests/fake-acp.js')];
const team = Team.parse(JSON.parse(fs.readFileSync('config/duo/team.json')));
for (const a of Object.values(team.agents)) a.command = cmd;
const request = '对样例金额 100 和 250 分生成一份可复核的元单位报告';
function fixture(t) {
  const dir = fs.mkdtempSync('/tmp/pa-duo-');
  process.env.PA_MEMORY = dir + '/memory';
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('ACP refuses silent model fallback, resumes the same controller with verified settings', async (t) => {
  const dir = fixture(t);
  const p = new Peer([...cmd, '--ignore-profile'], dir);
  try {
    await p.init();
    await p.open();
    await assert.rejects(p.configure(team.agents.codex.profile), /未确认/);
    await assert.rejects(p.configure({ model: 'not-real' }), /不支持/);
  } finally {
    p.close();
  }
  const s = openStore(dir + '/run');
  t.after(() => s.db.close());
  create(s, { team, request });
  const ask = async () => {
    const cc = codexController(s);
    try {
      assert.deepEqual(await cc({ requirements: ['x'] }, 'question'), { index: 0 });
    } finally {
      cc.dispose();
    }
  };
  await ask();
  const sid = checkpoint(s).session;
  assert(sid);
  await ask();
  assert.equal(checkpoint(s).session, sid);
  assert.equal(
    s.get(
      "SELECT json_extract(data,'$.method') method FROM events WHERE kind='controller_session' ORDER BY id DESC LIMIT 1"
    ).method,
    'session/resume'
  );
});
test('project-scoped full and worker cases use separate rankings, integrity checks and private snapshots', (t) => {
  const dir = fixture(t);
  const scope = libraryScope();
  const data = {
    description: '金额换算 全局报告',
    subtasks: [
      {
        task: 'T1',
        agent: 'codex',
        description: '金额换算 smoke.py token_count',
        observations: 'A',
      },
      { task: 'T2', agent: 'antigravity', description: '金额说明', observations: 'B' },
    ],
  };
  const key = hash('one');
  assert.equal(publishCase(scope, key, data), true);
  assert.equal(publishCase(scope, key, data), false);
  assert.throws(() => publishCase(scope, hash('secret'), { ...data, description: 'password=abc' }));
  assert.equal(safeForRecall({ description: 'a@example.test' }), false);
  assert.equal(selectCases(hash('other').slice(0, 24), 'codex', '金额').length, 0);
  assert.equal(selectCases(scope, null, '全局报告').length, 1);
  const hits = selectCases(scope, 'codex', '金额换算');
  assert.equal(hits.length, 1);
  assert.equal(selectCases(scope, 'codex', 'smoke').length, 1);
  assert.equal(selectCases(scope, 'codex', 'count').length, 1);
  assert.equal(JSON.parse(hits[0].text).observations, 'A');
  assert.equal(selectCases(scope, 'claude', '金额').length, 0);
  const hint = materialize(dir, hits);
  const file = path.join(dir, path.dirname(hint.index), 'case-1.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o400);
  assert.equal(fs.readFileSync(file, 'utf8'), hits[0].text);
  const orig = path.join(process.env.PA_MEMORY, 'procedures', scope, 'F001', 'record.json');
  fs.chmodSync(orig, 0o600);
  fs.writeFileSync(orig, '{}');
  assert.equal(selectCases(scope, 'codex', '金额换算').length, 0);
});
test(
  'independent Codex controller, serial verifier, repair, atomic dual-level memory and next mission replay',
  { timeout: 90000 },
  async (t) => {
    const dir = fixture(t);
    for (const name of ['first', 'second']) {
      const s = openStore(dir + '/' + name);
      t.after(() => s.db.close());
      create(s, { request, team: { ...team, reviewPolicy: 'all' }, seconds: 55 });
      const proc = spawn(process.execPath, ['src/host.js', s.dir], {
        env: {
          ...process.env,
          PA_TEST_FINAL_FAIL: '1',
          CODEX_HOME: dir + '/mock-codex',
          PA_TEST_MISSING_CHECK: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let log = '';
      proc.stdout.on('data', (chunk) => (log += chunk));
      proc.stderr.on('data', (chunk) => (log += chunk));
      const end = once(proc, 'exit');
      try {
        for (let n = 0; n < 650 && proc.exitCode === null; n++) {
          if (s.state().phase === 'BLOCKED')
            throw Error(
              log +
                JSON.stringify(
                  s.all(
                    'SELECT kind,substr(data,1,280) message FROM events ORDER BY id DESC LIMIT 7'
                  )
                )
            );
          await sleep(50);
        }
        assert.equal(proc.exitCode, 0, log);
      } finally {
        if (proc.exitCode === null) {
          proc.kill();
          await end;
        }
      }
      const m = s.state();
      assert.equal(m.phase, 'DONE', log);
      assert.equal(m.controller, 'codex');
      assert(!m.memory);
      const proof = JSON.parse(
        s.get("SELECT body FROM jobs WHERE role='verify' AND target='amounts' ORDER BY id LIMIT 1")
          .body
      ).executionEvidence;
      assert.equal(proof.taskCount, 3);
      assert(proof.workers[0].skills.includes('testing'));
      assert(proof.workers[0].turns[0].native.gaps.length > 0);
      assert(!s.get("SELECT name FROM sqlite_master WHERE name IN ('memory','items')"));
      assert.equal(
        s.get("SELECT count(*) n FROM events WHERE kind='verifier_coverage_retry'").n,
        2
      );
      const changes = s
        .all(
          "SELECT json_extract(data,'$.profile.mode') mode FROM events WHERE kind='profile_changed' ORDER BY id"
        )
        .map((x) => x.mode);
      assert.deepEqual(changes, ['workspace-write', 'read-only']);
      const main = checkpoint(s).session;
      assert(main && !s.get('SELECT id FROM jobs WHERE sid=?', main));
      const turns = s
        .all("SELECT data FROM events WHERE kind='controller_turn'")
        .map((e) => JSON.parse(e.data));
      assert.deepEqual(
        turns.map((t) => t.role),
        ['assignment', 'curate']
      );
      assert(turns.every((t) => t.sid === main));
      assert.equal(s.get("SELECT count(distinct sid) n FROM jobs WHERE role='verify'").n, 1);
      assert.equal(s.get("SELECT count(distinct sid) n FROM jobs WHERE role='planner'").n, 1);
      assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='memory_saved'").n, 1);
      assert.match(fs.readFileSync(s.dir + '/assistant.jsonl', 'utf8'), /controller_session/);
      const full = JSON.parse(
        selectCases(m.scope, null, request).find((r) => r.id === caseKey(m) + '/full.json').text
      );
      assert.equal(full.subtasks.length, 3);
      assert(full.curated);
      assert(full.subtasks.some((x) => x.prior_failures.length));
      assert(full.subtasks.find((x) => x.task === 'report').repaired_by_verifier);
      assert.equal(full.subtasks.find((x) => x.task === 'units').agent, 'antigravity');
      assert.equal(
        selectCases(m.scope, 'antigravity', '编写单位说明')[0].id.endsWith('/task-units.json'),
        true
      );
      await curate(s, () => assert.fail('must not pay twice'));
      assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='memory_saved'").n, 1);
      if (name === 'second') {
        assert.equal(
          s.get(
            "SELECT count(*) n FROM jobs WHERE role='worker' AND json_extract(body,'$.continueFrom') IS NOT NULL AND json_extract(body,'$.experience') IS NOT NULL"
          ).n,
          0
        );
        assert.equal(
          s.get(
            "SELECT json_array_length(body,'$.experience.recent') n FROM jobs WHERE role='planner' ORDER BY id LIMIT 1"
          ).n,
          1
        );
      }
      const refs = s
        .all("SELECT target FROM events WHERE kind='memory_recall'")
        .map((e) => e.target);
      assert.deepEqual(
        refs.sort(),
        name === 'first'
          ? []
          : [
              'controller',
              'planner',
              ...Array(s.get("SELECT count(distinct sid) n FROM jobs WHERE role='worker'").n).fill(
                'worker'
              ),
            ]
      );
      assert.equal(
        s.get(
          "SELECT count(*) n FROM jobs WHERE role IN ('critic','verify') AND json_extract(body,'$.experience') IS NOT NULL"
        ).n,
        0
      );
    }
  }
);

test('completed missions index the evicted record through the same read-only fake ACP controller only once', async (t) => {
  const dir = fixture(t);
  const s = openStore(path.join(dir, 'indexer'));
  const scope = libraryScope();
  t.after(() => s.db.close());
  const task = {
    task: 'T1',
    description: '处理金额',
    version: 'v',
    verified: true,
    agent: 'codex',
  };
  const full = { mission: 'mock', description: request, subtasks: [task] };
  for (let i = 0; i < 25; i++) publishCase(scope, hash('test' + i), full, i);
  const m = {
    team,
    missionId: full.mission,
    scope,
    autoMemory: true,
    controller: 'codex',
    mode: 'live',
    phase: 'DONE',
    deadline: Date.now() + 90000,
    plan: { tasks: [{ id: 'T1' }] },
    tasks: { T1: { manifest: { version: task.version } } },
  };
  s.save(m);
  publishCase(scope, caseKey(m), full, 100);
  const cc = codexController(s);
  try {
    await curate(s, cc);
    await curate(s, cc);
    const root = path.join(process.env.PA_MEMORY, 'procedures', scope);
    const summary = fs.readFileSync(path.join(root, 'SUMMARY.md'), 'utf8');
    assert.match(summary, /F001\/T1.md/);
    assert.doesNotMatch(summary, /F026/);
    assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='memory_indexed'").n, 1);
    assert.equal(
      s.get(
        "SELECT count(*) n FROM events WHERE kind='controller_turn' AND json_extract(data,'$.role')='index'"
      ).n,
      1
    );
  } finally {
    cc.dispose();
  }
});
