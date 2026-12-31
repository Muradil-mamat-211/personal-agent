import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { hash } from '../src/workspace.js';
import { base, listCases, publishCase, readCase } from '../src/archive.js';
import { attachExperience } from '../src/library.js';
import { consolidate, indexState } from '../src/topics.js';

const scope = hash('demo').slice(0, 24);
const mission = { scope, mode: 'live', team: {} };
function fixture(t) {
  const cwd = fs.mkdtempSync('/tmp/pa-topic-');
  const previous = process.env.PA_MEMORY;
  process.env.PA_MEMORY = path.join(cwd, 'storage');
  t.after(() => {
    if (previous === undefined) delete process.env.PA_MEMORY;
    else process.env.PA_MEMORY = previous;
    fs.rmSync(cwd, { recursive: true, force: true });
  });
  const events = [];
  const store = { log: (...x) => events.push(x) };
  const recall = (role = 'planner', m = mission) => attachExperience(store, m, cwd, role, 'claude');
  return { cwd, root: base(scope), events, recall };
}
function record(n) {
  return {
    mission: 'test' + n,
    description: '请求 ' + n,
    goal: '检查训练',
    subtasks: [
      {
        task: 'T1',
        agent: 'codex',
        description: '调试显存',
        verified: true,
        proof: '已通过',
        observations: 'OBS_' + n,
        steps: ['运行小样本'],
      },
      {
        task: 'T2',
        agent: 'antigravity',
        description: '编写报告',
        verified: true,
        proof: '验收结果',
        observations: 'RESULT_' + n,
      },
    ],
  };
}
function publish(a, b = a) {
  for (let i = a; i <= b; i++) assert(publishCase(scope, hash('r' + i), record(i), i));
}
function answer({ incoming, currentTopics }, role) {
  assert.equal(role, 'index');
  const add_sources = [incoming, ...incoming.subtasks].map(({ source, description }) => ({
    path: source,
    label: description,
  }));
  return {
    operations: [
      currentTopics.length
        ? {
            action: 'UPDATE_TOPIC',
            id: currentTopics[0].id,
            add_keywords: ['CUDA', 'OOM'],
            description: '训练和报告',
            add_sources,
          }
        : {
            action: 'CREATE_TOPIC',
            domain: '训练',
            topic: '显存',
            keywords: ['CUDA'],
            description: '训练任务',
            add_sources,
          },
    ],
  };
}
test('one shared markdown view, 25/26/27 boundary, delta, idempotent restore, no raw experience injection', async (t) => {
  const { root, cwd, recall } = fixture(t);
  publish(1, 25);
  await consolidate(scope, () => assert.fail('no index turn'));
  assert(!fs.existsSync(root + '/SUMMARY.md'));
  const first = recall('worker');
  assert.equal(first.recent.length, 25);
  assert.equal(first.recent.at(-1).source, 'F001/full_task.md');
  assert.equal(first.historical, undefined);
  assert(!JSON.stringify(first).includes('OBS_'));
  assert.match(fs.readFileSync(path.join(cwd, first.root, 'F001/T1.md'), 'utf8'), /OBS_1/);
  assert.match(fs.readFileSync(path.join(cwd, first.root, 'F001/T2.md'), 'utf8'), /RESULT_1/);
  assert(!fs.existsSync(path.join(cwd, first.root, 'F001/record.json')));
  for (const role of ['critic', 'verify', 'curate', 'index']) assert.equal(recall(role), undefined);
  assert.equal(recall('worker', { ...mission, team: { autoRecall: false } }), undefined);
  assert.equal(recall('worker', { ...mission, mode: 'demo' }), undefined);
  assert.equal(recall('worker', { ...mission, scope: hash('other').slice(0, 24) }), undefined);
  const called = [];
  const run = () =>
    consolidate(scope, (request, role) => {
      called.push(request.incoming.source);
      assert.equal(request.incoming.subtasks.length, 2);
      assert.equal(request.currentTopics.length, called.length === 1 ? 0 : 1);
      return answer(request, role);
    });
  publish(26);
  await run();
  assert.deepEqual(called, ['F001/full_task.md']);
  const view = recall('controller');
  assert.equal(view.recent[0].description, '请求 26');
  assert.equal(view.recent.at(-1).description, '请求 2');
  assert.match(view.historical, /F001\/T2.md/);
  assert.doesNotMatch(view.historical, /F002/);
  publish(27);
  await run();
  const summary = fs.readFileSync(root + '/SUMMARY.md', 'utf8');
  assert.match(summary, /Keywords: CUDA, OOM/);
  assert.match(summary, /F001\/T1.md/);
  assert.match(summary, /F002\/T2.md/);
  assert.equal(indexState(root).topics[0].sources.length, 6);
  const preview = recall('worker');
  assert.equal(preview.historical.match(/^  - F\d+\//gm).length, 5);
  assert.doesNotMatch(preview.historical, /F001\/full_task\.md/);
  assert.match(preview.historical, /其余来源见 SUMMARY\.md/);
  assert.match(preview.usage, /Keywords.*Description.*grep.*SUMMARY\.md.*Sources/);
  const full = fs.readFileSync(path.join(cwd, preview.index), 'utf8');
  assert.equal(full, summary);
  assert.equal(full.match(/^  - F\d+\//gm).length, 6);
  const hit = execFileSync('grep', ['-nF', '### 显存', preview.index], { cwd, encoding: 'utf8' });
  const section = full.split('\n').slice(Number.parseInt(hit, 10)).join('\n');
  const hidden = section.match(/^  - (F001\/full_task\.md) —/m)[1];
  assert.match(fs.readFileSync(path.join(cwd, preview.root, hidden), 'utf8'), /请求 1/);
  fs.unlinkSync(root + '/SUMMARY.md');
  await run();
  assert.deepEqual(called, ['F001/full_task.md', 'F002/full_task.md']);
  assert.equal(fs.readFileSync(root + '/SUMMARY.md', 'utf8'), summary);
});
test('invalid model replies preserve previous topics and cursor; backlog remains discoverable', async (t) => {
  const { root, recall } = fixture(t);
  publish(1, 26);
  await consolidate(scope, answer);
  publish(27);
  const before = fs.readFileSync(root + '/SUMMARY.md', 'utf8');
  for (const bad of ['../file.md', 'F002/unknown.md', 'F001/T2.md', 'F002/T1.md\nextra']) {
    await assert.rejects(
      consolidate(scope, (req, r) => {
        const a = answer(req, r);
        a.operations[0].add_sources[0].path = bad;
        return a;
      })
    );
  }
  assert.equal(fs.readFileSync(root + '/SUMMARY.md', 'utf8'), before);
  assert.equal(Object.keys(indexState(root).processed).length, 1);
  assert.match(recall().historical, /F002\/full_task.md/);
  await consolidate(scope, answer);
  assert.equal(Object.keys(indexState(root).processed).length, 2);
});
test('overlapping consolidation calls serialize; out-of-order completion and noop do not replay', async (t) => {
  const { root, recall } = fixture(t);
  publish(1, 25);
  publishCase(scope, hash('late'), record(0), 0);
  let calls = 0;
  async function run({ incoming }) {
    assert.equal(incoming.source, 'F026/full_task.md');
    calls++;
    await delay(35);
    return { operations: [] };
  }
  await Promise.all([consolidate(scope, run), consolidate(scope, run)]);
  assert.equal(calls, 1);
  assert.equal(recall().recent[0].description, '请求 25');
  assert.equal(Object.keys(indexState(root).processed).length, 1);
});
test('old hash folders remain readable, but corrupt archives and symlink targets are excluded', (t) => {
  const { root, recall } = fixture(t);
  const key = hash('old');
  const dir = path.join(root, key);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const text = JSON.stringify(record(8));
  fs.writeFileSync(dir + '/full.json', text, { mode: 0o400 });
  fs.writeFileSync(
    dir + '/index.json',
    JSON.stringify([{ kind: 'full', file: 'full.json', digest: hash(text) }]),
    { mode: 0o400 }
  );
  assert.equal(readCase(listCases(scope)[0]).mission, 'test8');
  assert.equal(publishCase(scope, key, record(8)), false);
  assert.equal(recall().recent[0].source, key + '/full_task.md');
  fs.renameSync(dir + '/full.json', dir + '/linked');
  fs.symlinkSync(dir + '/linked', dir + '/full.json');
  assert.equal(recall(), undefined);
});

test('merge preserves existing sources, deduplicates, and rejects sensitive deltas', async (t) => {
  const { root } = fixture(t);
  publish(1, 26);
  await consolidate(scope, ({ incoming }) => ({
    operations: incoming.subtasks.map((item, i) => ({
      action: 'CREATE_TOPIC',
      domain: 'Training',
      topic: 'topic ' + i,
      keywords: ['CUDA'],
      description: 'GPU',
      add_sources: [{ path: item.source, label: item.description }],
    })),
  }));
  publish(27);
  await assert.rejects(
    consolidate(scope, () => ({
      operations: [{ action: 'UPDATE_TOPIC', id: 'M1', description: 'password=1234' }],
    }))
  );
  await consolidate(scope, ({ incoming }) => ({
    operations: [
      { action: 'MERGE_TOPIC', id: 'M1', from: 'M2' },
      {
        action: 'UPDATE_TOPIC',
        id: 'M1',
        add_keywords: ['cuda', 'OOM'],
        add_sources: [{ path: incoming.source, label: '新任务' }],
      },
    ],
  }));
  const state = indexState(root);
  assert.equal(state.topics.length, 1);
  assert.deepEqual(state.topics[0].keywords, ['CUDA', 'OOM']);
  assert.deepEqual(
    state.topics[0].sources.map((s) => s.path),
    ['F001/T1.md', 'F001/T2.md', 'F002/full_task.md']
  );
});

test('failed inference leaves no cursor; first 25 are excluded on retry even after another completion', async (t) => {
  const { root, recall } = fixture(t);
  publish(1, 26);
  await assert.rejects(
    consolidate(scope, async () => {
      throw Error('offline');
    }),
    /offline/
  );
  assert(!fs.existsSync(path.join(root, 'consolidation.json')));
  publish(27);
  const seen = [];
  await consolidate(scope, (req, role) => {
    seen.push(req.incoming.source);
    return answer(req, role);
  });
  assert.deepEqual(seen, ['F001/full_task.md', 'F002/full_task.md']);
  const snap = recall('worker');
  assert.doesNotMatch(snap.historical, /待整理/);
  assert.match(snap.historical, /F002\/T1.md/);
});

test('a corrupted task cannot block new work, occupy a recent slot or enter a model request', async (t) => {
  const { root, recall } = fixture(t);
  publish(1, 28);
  const damaged = ['F001', 'F028'];
  for (const folder of damaged) {
    const file = path.join(root, folder, 'record.json');
    fs.chmodSync(file, 0o600);
    fs.writeFileSync(file, '{}');
  }
  const seen = [];
  await assert.rejects(
    consolidate(scope, (req, r) => {
      seen.push(req.incoming.source);
      return answer(req, r);
    }),
    /校验失败/
  );
  assert.deepEqual(seen, ['F002/full_task.md']);
  const snap = recall();
  assert.equal(snap.recent.length, 25);
  assert.equal(snap.recent.at(-1).description, '请求 3');
  assert.doesNotMatch(JSON.stringify(snap), /F001|F028/);
  assert.match(snap.historical, /F002\/T2.md/);
});
