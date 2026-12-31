import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  base,
  listCases,
  readCase,
  oneLine,
  safeRead,
  safeForRecall,
  replace,
  taskFile,
} from './archive.js';
import { timed } from './acp.js';

export const WINDOW = 25;
const instruction = fs.readFileSync(
  new URL('../prompts/memory-index.txt', import.meta.url),
  'utf8'
);
const line = (size) =>
  z
    .string()
    .trim()
    .min(1)
    .max(size)
    .regex(/^[^\p{Cc}\p{Cf}\u2028\u2029]+$/u);
const name = line(100);
const ref = z.string().regex(/^M[1-9]\d*$/);
const source = z.strictObject({
  path: z.string().regex(/^(?:F\d{3,}|[0-9a-f]{64})\/[A-Za-z_][\w-]{0,40}\.md$/),
  label: line(160),
});
const common = { domain: name, topic: name, description: line(400) };
const Topic = z.strictObject({
  ...common,
  id: ref,
  keywords: z.array(name),
  sources: z.array(source),
});
const State = z.strictObject({
  version: z.literal(1),
  next: z.int().positive(),
  processed: z.record(z.string().regex(/^[0-9a-f]{64}$/), z.string().regex(/^[0-9a-f]{64}$/)),
  topics: z.array(Topic),
});
const add = z.array(source).max(41);
const changes = z.strictObject({
  operations: z
    .array(
      z.discriminatedUnion('action', [
        z.strictObject({
          action: z.literal('CREATE_TOPIC'),
          ...common,
          keywords: z.array(name).min(1).max(32),
          add_sources: add.min(1),
        }),
        z.strictObject({
          action: z.literal('UPDATE_TOPIC'),
          id: ref,
          description: line(400).optional(),
          add_keywords: z.array(name).max(32).optional(),
          add_sources: add.optional(),
        }),
        z.strictObject({ action: z.literal('MERGE_TOPIC'), id: ref, from: ref }),
      ])
    )
    .max(100),
});
function unique(list, key) {
  const seen = new Set();
  return list.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
const lower = (x) => x.normalize('NFKC').toLowerCase();
function extend(topic, keywords, sources) {
  topic.keywords = unique([...topic.keywords, ...keywords], lower);
  topic.sources = unique([...topic.sources, ...sources], (s) => s.path);
}
function apply(state, answer, incoming) {
  const { operations } = changes.parse(answer);
  assert(safeForRecall(operations), '历史索引含敏感信息');
  const allowed = new Set([incoming.source, ...incoming.subtasks.map((t) => t.source)]);
  const existing = new Set(state.topics.map((t) => t.id));
  for (const op of operations) {
    for (const s of op.add_sources ?? []) assert(allowed.has(s.path), '引用不在本次任务清单中');
    if (op.action === 'CREATE_TOPIC') {
      assert(
        !state.topics.some(
          (t) => lower(t.domain) === lower(op.domain) && lower(t.topic) === lower(op.topic)
        ),
        '重复主题'
      );
      const t = {
        id: 'M' + state.next++,
        domain: op.domain,
        topic: op.topic,
        description: op.description,
        keywords: [],
        sources: [],
      };
      extend(t, op.keywords, op.add_sources);
      state.topics.push(t);
      continue;
    }
    const t = state.topics.find((t) => t.id === op.id);
    assert(existing.has(op.id) && t, '无效的目标主题');
    if (op.action === 'MERGE_TOPIC') {
      const other = state.topics.find((x) => x.id === op.from);
      assert(
        other && existing.has(op.from) && t !== other && t.domain === other.domain,
        '不可合并的主题'
      );
      extend(t, other.keywords, other.sources);
      state.topics.splice(state.topics.indexOf(other), 1);
    } else {
      extend(t, op.add_keywords ?? [], op.add_sources ?? []);
      if (op.description) t.description = op.description;
    }
  }
}
// Only the materialized Markdown is visible to agents. The JSON holds the
// progress cursor and the source links together, so a crash cannot split them.
export function indexState(root) {
  const file = path.join(root, 'consolidation.json');
  if (!fs.existsSync(file)) return { version: 1, next: 1, processed: {}, topics: [] };
  const data = State.parse(JSON.parse(safeRead(file, 64 * 1024 * 1024)));
  assert(safeForRecall(data.topics), '索引不安全');
  return data;
}
export function renderTopics(topics, limit = Infinity) {
  const lines = ['# Historical Memory Topics'];
  for (const [domain, list] of Object.entries(Object.groupBy(topics, (t) => t.domain))) {
    lines.push('', '## ' + domain);
    for (const t of list) {
      lines.push(
        '',
        '### ' + t.topic,
        '',
        '- Keywords: ' + t.keywords.join(', '),
        '- Description: ' + t.description,
        '- Sources:'
      );
      for (const s of t.sources.slice(-limit)) lines.push('  - ' + s.path + ' — ' + s.label);
      if (t.sources.length > limit) lines.push('  - 其余来源见 SUMMARY.md');
    }
  }
  return lines.join('\n') + '\n';
}
function refresh(root, state) {
  const file = path.join(root, 'SUMMARY.md');
  if (!state.topics.length && !Object.keys(state.processed).length && !fs.existsSync(file)) return;
  const body = renderTopics(state.topics);
  if (!fs.existsSync(file) || safeRead(file, 64 * 1024 * 1024) !== body) replace(file, body);
}
function compact(entry, record) {
  const short = (s, n = 480) => oneLine(s).slice(0, n);
  return {
    source: entry.folder + '/full_task.md',
    description: short(record.description, 1200),
    goal: short(record.goal),
    plan: short(record.high_level_plan, 1000),
    outcome: short(record.final_answer),
    reflections: record.reflections?.map((x) => short(x)),
    subtasks: record.subtasks.map((t) => ({
      source: entry.folder + '/' + taskFile(t.task),
      description: short(t.description),
      agent: t.agent,
      needs: t.needs,
      observation: short(t.observations),
      reflection: short(t.reflection),
      proof: short(t.proof),
      priorFailures: t.prior_failures?.map((x) => short(x, 160)),
      repaired: t.repaired_by_verifier,
      steps: t.steps?.map((x) => short(x, 120)),
    })),
  };
}
// Linux flock is held by the parent's open directory descriptor across await.
// Exiting releases the lock even on SIGKILL. No SQLite write txn spans inference.
async function acquire(fd, deadline) {
  for (;;) {
    const p = spawnSync('flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] });
    if (p.status === 0) return;
    if (p.status !== 1) throw p.error ?? Error('无法锁定记忆目录');
    if (Date.now() + 250 >= deadline) throw Error('索引正在更新，留待下次重试');
    await delay(250);
  }
}
export async function consolidate(
  scope,
  choose,
  { deadline = Date.now() + 90000, log = () => {} } = {}
) {
  const root = base(scope, true);
  const fd = fs.openSync(
    root,
    fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW
  );
  try {
    await acquire(fd, deadline);
    const state = indexState(root);
    // Repair a missing/outdated Markdown view before considering new work.
    refresh(root, state);
    // A broken archive should not consume a recent slot or block later records.
    // Only load the recent window and unprocessed records, not the indexed history.
    let invalid = 0;
    const skip = (name) => {
      invalid++;
      log('memory_invalid', { name });
    };
    const entries = listCases(scope, skip);
    let remaining = WINDOW;
    const older = [];
    for (const entry of entries) {
      if (remaining === 0) {
        if (state.processed[entry.key] !== entry.digest) older.push(entry);
        continue;
      }
      try {
        readCase(entry);
        remaining--;
      } catch {
        skip(entry.folder);
      }
    }
    for (const entry of older.reverse()) {
      let incoming;
      try {
        incoming = compact(entry, readCase(entry));
      } catch {
        skip(entry.folder);
        continue;
      }
      const left = deadline - Date.now();
      if (left <= 0) throw Error('索引整理时间不足，留待下次重试');
      const currentTopics = state.topics.map(({ sources, ...topic }) => ({
        ...topic,
        sourceCount: sources.length,
      }));
      const answer = await timed(
        choose({ instruction, incoming, currentTopics }, 'index'),
        left,
        '索引整理超时'
      );
      apply(state, answer, incoming);
      state.processed[entry.key] = entry.digest;
      const data = JSON.stringify(State.parse(state));
      assert(Buffer.byteLength(data) < 64 * 1024 * 1024, '历史索引超过存储限制');
      replace(path.join(root, 'consolidation.json'), data);
      refresh(root, state);
      log('memory_indexed', { folder: entry.folder, operations: answer.operations.length });
    }
    if (invalid) throw Error('部分任务记忆校验失败，修复后将自动重试');
  } finally {
    fs.closeSync(fd);
  }
}
