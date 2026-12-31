import test from 'node:test';
import { memoryStore } from '../src/memory.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openStore } from '../src/store.js';
import { remember, search } from '../src/memory.js';
import { publish, workspace } from '../src/workspace.js';
test('FTS5, short terms, accepted candidates only and duplicate guard', (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-mem-'),
    s = memoryStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const cwd = workspace(dir, 'work', 'a');
  fs.writeFileSync(cwd + '/a.txt', 'v1');
  const manifest = publish(dir, { id: 'a', outputs: ['a.txt'] }, 1, []);
  const m = {
    mode: 'live',
    started: 1,
    tasks: { a: { manifest, state: 'RUNNING' } },
    plan: { tasks: [{ id: 'a', work: '验证中文操作' }] },
  };
  s.save(m);
  const x = { task: 'a', keywords: 'abc', summary: '数据库错误', lesson: '检查连接' };
  assert.throws(() => remember(s, s, x));
  m.tasks.a.state = 'PASSED';
  s.save(m);
  remember(s, s, x);
  remember(s, s, x);
  for (const q of ['数据库', '连接', 'abc', '中文 操作', '数据" OR abc'])
    assert.equal(search(s, q).length, 1);
});

import { memoryQueue } from '../src/memory.js';
function memoryFixture(t) {
  const dir = fs.mkdtempSync('/tmp/pa-auto-mem-'),
    mission = openStore(dir);
  const previous = process.env.PA_MEMORY;
  process.env.PA_MEMORY = dir + '/shared';
  const store = memoryStore();
  t.after(() => {
    if (previous === undefined) delete process.env.PA_MEMORY;
    else process.env.PA_MEMORY = previous;
    store.db.close();
    mission.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  fs.writeFileSync(workspace(dir, 'work', 'alpha') + '/out', 'ok');
  const manifest = publish(dir, { id: 'alpha', outputs: ['out'] }, 1, []);
  const m = {
    mode: 'live',
    autoMemory: true,
    started: 42,
    deadline: Date.now() + 60000,
    phase: 'WORK',
    plan: { tasks: [{ id: 'alpha', work: '金额换算' }] },
    tasks: {
      alpha: {
        manifest,
        state: 'PASSED',
        review: {
          version: manifest.version,
          result: 'PASS',
          goal: { evidence: '合计3.50元' },
          items: [{ evidence: '金额吻合' }],
        },
      },
    },
  };
  mission.save(m);
  return { m, mission, store };
}
test('automatic task memory writes once after PASS, indexes the lesson and survives restart', async (t) => {
  const { m, mission, store } = memoryFixture(t);
  let calls = 0;
  const choose = async (input, role) => {
    calls++;
    assert.equal(role, 'memory');
    assert.equal(input.goal, '金额换算');
    return { keywords: '人民币 换算', summary: '金额报告已通过', lesson: '独立复算总额' };
  };
  const queue = memoryQueue(mission, choose);
  queue.schedule(m);
  queue.schedule(m);
  await queue.drain();
  const second = memoryQueue(mission, choose);
  second.schedule(m);
  await second.drain();
  assert.equal(calls, 1);
  assert.equal(search(store, '独立复算').length, 1);
  assert.equal(store.get('SELECT COUNT(*) n FROM memory').n, 1);
  assert.equal(mission.get("select count(*) n from events where kind='memory_saved'").n, 1);
});
test('auto memory ignores unverified versions, demos, opt-out, private inputs and failures', async (t) => {
  const { m, mission, store } = memoryFixture(t);
  let calls = 0;
  for (const change of [
    (x) => (x.mode = 'demo'),
    (x) => (x.autoMemory = false),
    (x) => (x.tasks.alpha.state = 'VERIFYING'),
    (x) => (x.tasks.alpha.review.version = 'stale'),
    (x) => (x.tasks.alpha.review.result = 'FAIL'),
    (x) => (x.tasks.alpha.review.goal.evidence = 'password=example'),
  ]) {
    const copy = structuredClone(m);
    change(copy);
    mission.save(copy);
    const q = memoryQueue(mission, async () => calls++);
    q.schedule(copy);
    await q.drain();
  }
  assert.equal(calls, 0);
  assert.equal(store.get('select count(*) n from memory').n, 0);
});
test('summarizer failure uses accepted evidence without a fabricated lesson', async (t) => {
  const { m, mission, store } = memoryFixture(t);
  const q = memoryQueue(mission, async () => {
    throw Error('unavailable');
  });
  q.schedule(m);
  await q.drain();
  const row = store.get('select * from memory');
  assert.equal(row.summary, '合计3.50元');
  assert.equal(row.lesson, '');
  assert.equal(mission.state().tasks.alpha.state, 'PASSED');
});

import { recall } from '../src/memory.js';
test('automatic Chinese recall is bounded and ignores secrets, demos and opt-outs', (t) => {
  const { m, mission, store } = memoryFixture(t);
  m.team = {};
  m.request = '帮我排查数据库连接错误';
  m.plan.goal = '数据库连接';
  for (let i = 1; i <= 7; i++) {
    const fields = [
      '数据库连接',
      '数据库',
      '数据库连接超时',
      i === 1 ? 'password=hidden' : '检查连接池' + i,
    ];
    store.run("INSERT INTO memory VALUES(?,'old',?,?,?,?,?)", i, String(i), ...fields);
    store.run(
      'INSERT INTO items(rowid,goal,keywords,summary,lesson) VALUES(?,?,?,?,?)',
      i,
      ...fields
    );
  }
  const hits = recall(mission, m, 'assignment', {});
  assert.equal(hits.length, 3);
  assert(!JSON.stringify(hits).includes('hidden'));
  assert.equal(recall(mission, m, 'question', { question: '数据库？' }).length, 3);
  assert.deepEqual(recall(mission, m, 'memory', {}), []);
  assert.deepEqual(recall(mission, { ...m, mode: 'demo' }, 'assignment', {}), []);
  m.team.autoRecall = false;
  assert.deepEqual(recall(mission, m, 'assignment', {}), []);
});
