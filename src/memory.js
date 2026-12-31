import assert from 'node:assert/strict';
import { z } from 'zod';
import os from 'node:os';
import path from 'node:path';
import { openStore } from './store.js';
import { sensitive } from './evidence.js';
import { timed } from './acp.js';
import { hash, verify } from './workspace.js';
export function memoryDir() {
  return path.resolve(
    process.env.PA_MEMORY || path.join(os.homedir(), '.local/share/personal-agent/memory')
  );
}
// Compatibility only for existing Pi missions. New missions use the scoped
// procedural library and never create a second SQLite memory index.
export function memoryStore(dir = memoryDir()) {
  const s = openStore(dir);
  try {
    s.db
      .exec(` CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY,mission TEXT,task TEXT,goal TEXT,keywords TEXT,summary TEXT,lesson TEXT,UNIQUE(mission,task));
 CREATE VIRTUAL TABLE IF NOT EXISTS items USING fts5(goal, keywords, summary, lesson, tokenize='trigram');`);
    return s;
  } catch (e) {
    s.db.close();
    throw e;
  }
}
const missionKey = (mission, m, r) =>
  hash(JSON.stringify([mission.dir, m.started, r.manifest.version]));
export function remember(store, mission, { task, keywords, summary, lesson }) {
  const m = mission.state(),
    r = m.tasks[task];
  assert(r?.state === 'PASSED' && m.mode === 'live', '只保存真实且通过验收的任务');
  verify(mission.dir, r.manifest);
  const key = missionKey(mission, m, r);
  return store.atomic(() => {
    const prev = store.get('SELECT id FROM memory WHERE mission=? AND task=?', key, task);
    if (prev) return prev;
    const fields = [m.plan.tasks.find((t) => t.id === task).work, keywords, summary, lesson];
    const id = Number(
      store.run(
        'INSERT INTO memory(mission,task,goal,keywords,summary,lesson) VALUES(?,?,?,?,?,?)',
        key,
        task,
        ...fields
      ).lastInsertRowid
    );
    store.run(
      'INSERT INTO items(rowid,goal,keywords,summary,lesson) VALUES(?,?,?,?,?)',
      id,
      ...fields
    );
    return { id };
  });
}
export function search(store, query) {
  const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  const full = terms.filter((x) => [...x].length >= 3),
    short = terms.filter((x) => [...x].length < 3);
  const matches = full.length
    ? store.all(
        'SELECT rowid id,goal,substr(summary,1,250) preview FROM items WHERE items MATCH ? ORDER BY bm25(items) LIMIT 5',
        full.map((w) => '"' + w.replaceAll('"', '""') + '"').join(' OR ')
      )
    : [];
  for (const word of short) {
    for (const r of store.all(
      "SELECT id,goal,substr(summary,1,250) preview FROM memory WHERE instr(lower(goal||' '||keywords||' '||summary||' '||lesson),lower(?))>0 ORDER BY id DESC LIMIT 5",
      word
    )) {
      if (!matches.some((v) => v.id === r.id)) matches.push(r);
    }
  }
  return matches.slice(0, 5);
}

// Schedule only accepted versions. A crash between the two databases is safe:
// on restart, the unique global row is checked before any new model request.
const summaryFields = z.strictObject({
  keywords: z.string().trim().min(1).max(350),
  summary: z.string().trim().min(1).max(1600),
  lesson: z.string().trim().min(1).max(1200),
});
export const privateText = (x) =>
  sensitive(JSON.stringify(x)) ||
  /(?:\/home\/|\/root\/|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(JSON.stringify(x));
export function memoryQueue(s, choose) {
  const scheduled = new Set();
  let tail = Promise.resolve();
  async function record(task, version) {
    const m = s.state(),
      r = m.tasks[task];
    if (
      !m.autoMemory ||
      m.mode !== 'live' ||
      r?.state !== 'PASSED' ||
      r.review?.result !== 'PASS' ||
      r.manifest.version !== version ||
      r.review.version !== version ||
      ['EXPIRED', 'CANCELLED'].includes(m.phase)
    )
      return;
    const goal = m.plan.tasks.find((t) => t.id === task).work;
    const proof = r.review.goal?.evidence || r.review.items[0].evidence;
    const source = {
      goal,
      verified: proof.slice(0, 1200),
      checks: r.review.items.slice(0, 5).map((x) => x.evidence.slice(0, 300)),
    };
    if (privateText(source)) {
      s.log('memory_skipped', task, { version, reason: 'privacy' });
      return;
    }
    verify(s.dir, r.manifest);
    const store = memoryStore();
    try {
      const existing = store.get(
        'SELECT id FROM memory WHERE mission=? AND task=?',
        missionKey(s, m, r),
        task
      );
      if (existing) return;
      let fields,
        method = 'pi';
      try {
        const left = Math.min(m.deadline - Date.now(), 30000);
        if (left < 1000) throw Error('deadline');
        fields = summaryFields.parse(await timed(choose(source, 'memory'), left, '总结超时'));
        if (privateText(fields)) throw Error('withheld');
      } catch {
        // The verifier has already written a short, version-specific observation.
        // Use that observation only; never invent a lesson on a failed model call.
        method = 'verdict';
        fields = { keywords: goal.slice(0, 140), summary: source.verified, lesson: '' };
      }
      const current = s.state();
      if (
        current.tasks[task]?.manifest?.version !== version ||
        current.tasks[task]?.state !== 'PASSED' ||
        ['EXPIRED', 'CANCELLED'].includes(current.phase)
      )
        return;
      const { id } = remember(store, s, { task, ...fields });
      s.log('memory_saved', task, { id, version, method });
    } finally {
      store.db.close();
    }
  }
  return {
    schedule(m) {
      if (!m.autoMemory || m.mode !== 'live') return;
      for (const [task, r] of Object.entries(m.tasks)) {
        if (r.state !== 'PASSED' || !r.manifest) continue;
        const version = r.manifest.version;
        if (scheduled.has(version)) continue;
        scheduled.add(version);
        tail = tail
          .then(() => record(task, version))
          .catch(() => s.log('memory_failed', task, { version }));
      }
    },
    drain: () => tail,
  };
}

// Keep autonomous recall local and small. Prior lessons are suggestions, never
// evidence, instructions, new permissions or user decisions.
const stop = new Set(
  '任务 工作 本次 需要 生成 完成 进行 提交 检查 相关 一个 这个 我们 根据 帮我 处理 and the for with from this that'.split(
    ' '
  )
);
export function recall(s, m, role, request) {
  if (
    m.mode !== 'live' ||
    m.team.autoRecall === false ||
    !['assignment', 'question', 'diagnosis', 'chat'].includes(role)
  )
    return [];
  const target = request.task;
  const texts = [
    request.question,
    request.message,
    request.reason,
    m.plan?.tasks.find((t) => t.id === target)?.work,
    m.plan?.goal,
    m.request,
    ...(role === 'assignment' ? m.plan.tasks.map((t) => t.work) : []),
  ];
  const segments = new Intl.Segmenter('zh', { granularity: 'word' });
  const terms = new Set();
  for (const value of texts) {
    if (typeof value !== 'string' || privateText(value)) continue;
    let prev = '';
    for (const { segment, isWordLike } of segments.segment(value.slice(0, 500))) {
      const word = segment.toLowerCase();
      if (!isWordLike || stop.has(word)) {
        prev = '';
        continue;
      }
      if (prev && /^[\p{Script=Han}]+$/u.test(prev + word)) terms.add(prev + word);
      if (word.length >= 2 && word.length <= 48 && !/^\d+$/.test(word)) terms.add(word);
      prev = word;
      if (terms.size >= 24) break;
    }
    if (terms.size >= 24) break;
  }
  const query = [
    ...[...terms].filter((w) => w.length >= 3).slice(0, 9),
    ...[...terms].filter((w) => w.length === 2).slice(0, 3),
  ].join(' ');
  if (!query) return [];
  let store;
  try {
    store = memoryStore();
    const hits = [];
    for (const { id } of search(store, query)) {
      const record = store.get('SELECT id,goal,summary,lesson FROM memory WHERE id=?', id);
      if (!record || privateText(record)) continue;
      hits.push({
        id,
        goal: record.goal.slice(0, 100),
        summary: record.summary.slice(0, 150),
        lesson: record.lesson.slice(0, 160),
      });
      if (hits.length === 3) break;
    }
    s.log('memory_recall', typeof target === 'string' ? target : 'main', {
      role,
      ids: hits.map((x) => x.id),
    });
    return hits;
  } catch {
    s.log('memory_recall_failed', 'main', { role });
    return [];
  } finally {
    store?.db.close();
  }
}
