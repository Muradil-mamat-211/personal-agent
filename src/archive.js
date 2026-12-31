// One immutable, versioned record per accepted mission. Markdown is a view of record.json.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { hash } from './workspace.js';
import { id } from './contracts.js';
import { sensitive } from './evidence.js';

export function libraryScope(source) {
  const scope = process.env.PA_SCOPE?.trim() || (source ? fs.realpathSync(source) : 'personal');
  return hash(scope).slice(0, 24);
}
export function directory(p, create = false) {
  if (create) fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(p);
  assert(
    st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077),
    '记忆目录须为当前用户私有目录'
  );
  return p;
}
export function base(scope, create = false) {
  assert(/^[a-f0-9]{24}$/.test(scope));
  const root = path.resolve(
    process.env.PA_MEMORY || path.join(os.homedir(), '.local/share/personal-agent/memory')
  );
  const parent = path.join(root, 'procedures'),
    dir = path.join(parent, scope);
  for (const p of [root, parent, dir]) {
    if (create || fs.existsSync(p)) directory(p, create);
  }
  return dir;
}
export function write(file, data) {
  fs.writeFileSync(file, data, { flag: 'wx', mode: 0o400, flush: true });
}
export function replace(file, data) {
  const tmp = file + '.' + randomUUID();
  try {
    write(tmp, data);
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
export function safeRead(p, max = 2 * 1024 * 1024) {
  const fd = fs.openSync(
    p,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const st = fs.fstatSync(fd);
    assert(
      st.isFile() &&
        st.size < max &&
        st.nlink === 1 &&
        st.uid === process.getuid() &&
        !(st.mode & 0o077),
      '记忆文件不安全'
    );
    return fs.readFileSync(fd, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
}
export function safeForRecall(obj) {
  const text = JSON.stringify(obj);
  return (
    !sensitive(text) &&
    !/(?:\/(?:home|root|Users)\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/[^"\s]*[?#]|-----BEGIN [^-]*KEY)/i.test(
      text
    )
  );
}
export function caseKey(m) {
  return hash(
    JSON.stringify([m.missionId, m.plan.tasks.map((t) => [t.id, m.tasks[t.id].manifest.version])])
  );
}
export const keyPattern = /^[0-9a-f]{64}$/;
const numberPattern = /^F\d{3,}$/;
export const oneLine = (value) =>
  String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim();
const bullet = (xs) => (xs ?? []).map((x) => '- ' + oneLine(x)).join('\n');
export function taskFile(task) {
  // "full_task" itself is a valid planner-generated task id.
  return task === 'full_task' ? '_full_task.md' : id.parse(task) + '.md';
}
export function pages(full) {
  const md = new Map();
  md.set(
    'full_task.md',
    [
      '# ' + oneLine(full.description),
      '## 目标\n' + (full.goal ?? full.description),
      '## 规划\n' + (full.high_level_plan ?? ''),
      '## 子任务\n' +
        bullet(
          full.subtasks.map(
            (t) => '[' + t.task + '](' + taskFile(t.task) + ') · ' + t.agent + ' · ' + t.description
          )
        ),
      '## 验收报告\n' + (full.final_answer ?? ''),
      '## 经验\n' + bullet(full.reflections),
    ].join('\n\n') + '\n'
  );
  for (const t of full.subtasks) {
    const file = taskFile(t.task);
    assert(!md.has(file), '子任务编号重复');
    md.set(
      file,
      [
        '# ' + t.task + ' · ' + oneLine(t.description),
        '执行者 ' + t.agent + ' · 前置任务 ' + (t.needs?.join(', ') || '无'),
        ...(t.repaired_by_verifier
          ? ['原执行者 ' + t.original_agent + '，由验收者修复。原交接记录不能证明修复方法。']
          : []),
        '## 步骤\n' + bullet(t.steps),
        '## 观察\n' + (t.observations ?? ''),
        '## 经验\n' + (t.reflection ?? ''),
        '## 历史验收失败\n' + bullet(t.prior_failures),
        '## 验收依据\n' + (t.proof ?? ''),
        '版本 ' +
          (t.version ?? '') +
          ' · ' +
          (t.verification === 'worker_self_check'
            ? '执行者自检，整体已验收'
            : t.verified
              ? '已通过'
              : '未确认'),
      ].join('\n\n') + '\n'
    );
  }
  return md;
}
function validate(full) {
  assert(
    typeof full.description === 'string' &&
      full.description.trim() &&
      full.description.length <= 24000
  );
  assert(Array.isArray(full.subtasks) && full.subtasks.length <= 40);
  for (const t of full.subtasks) {
    id.parse(t.task);
    id.parse(t.agent);
    assert(
      typeof t.description === 'string' &&
        (t.verified !== false || t.verification === 'worker_self_check')
    );
  }
  assert(safeForRecall(full), '不归档可疑私密内容');
}
// Old hash-named directories retain their original files and stable identifiers.
// New F numbers are permanent addresses, never used to infer completion order.
export function listCases(scope, onSkip = () => {}) {
  const root = base(scope);
  if (!fs.existsSync(root)) return [];
  const entries = [];
  for (const name of fs.readdirSync(root)) {
    const legacy = keyPattern.test(name);
    if (!legacy && !numberPattern.test(name)) continue;
    try {
      const dir = directory(path.join(root, name));
      const manifest = JSON.parse(safeRead(path.join(dir, 'index.json')));
      const meta = legacy
        ? manifest.find((x) => x.kind === 'full' && x.file === 'full.json')
        : manifest;
      const file = legacy ? 'full.json' : 'record.json';
      const key = legacy ? name : meta.key;
      const completed = legacy ? fs.lstatSync(path.join(dir, file)).mtimeMs : meta.completed;
      assert(keyPattern.test(key) && keyPattern.test(meta.digest) && Number.isFinite(completed));
      entries.push({ dir, folder: name, key, file, completed, digest: meta.digest });
    } catch {
      onSkip(name);
    }
  }
  return entries.sort(
    (a, b) => b.completed - a.completed || b.folder.localeCompare(a.folder, 'en', { numeric: true })
  );
}
export function readCase(entry) {
  const text = safeRead(path.join(directory(entry.dir), entry.file));
  assert.equal(hash(text), entry.digest, '记忆校验失败');
  const data = JSON.parse(text);
  validate(data);
  return data;
}
export function hasCase(scope, key) {
  assert(keyPattern.test(key));
  return listCases(scope).some((c) => c.key === key);
}
export function publishCase(scope, key, full, completed = Date.now()) {
  assert(keyPattern.test(key) && Number.isFinite(completed));
  validate(full);
  const root = base(scope, true);
  const text = JSON.stringify(full);
  assert(Buffer.byteLength(text) < 2 * 1024 * 1024);
  const tmp = fs.mkdtempSync(path.join(root, '.stage-'));
  try {
    write(path.join(tmp, 'record.json'), text);
    for (const [file, body] of pages(full)) write(path.join(tmp, file), body);
    write(path.join(tmp, 'index.json'), JSON.stringify({ key, completed, digest: hash(text) }));
    // Concurrent publishers race for the next directory. rename cannot replace
    // a committed non-empty directory. Recheck the key after losing the race.
    for (;;) {
      const names = fs.readdirSync(root).filter((n) => numberPattern.test(n));
      const next = names.reduce((max, n) => Math.max(max, Number(n.slice(1))), 0) + 1;
      assert(Number.isSafeInteger(next));
      if (hasCase(scope, key)) return false;
      try {
        fs.renameSync(tmp, path.join(root, 'F' + String(next).padStart(3, '0')));
        return true;
      } catch (e) {
        if (!['ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e;
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
export function readMissionCase(m) {
  if (!m.scope || !m.autoMemory || m.phase !== 'DONE') return;
  const key = caseKey(m);
  const entry = listCases(m.scope).find((c) => c.key === key);
  if (!entry) return;
  const result = readCase(entry);
  assert(result.mission === m.missionId && result.subtasks.length === m.plan.tasks.length);
  for (const t of result.subtasks)
    assert(
      (t.verified ||
        (t.task !== m.plan.final &&
          t.verification === 'worker_self_check' &&
          m.tasks[t.task].review.method === 'self' &&
          m.tasks[m.plan.final].review.result === 'PASS')) &&
        t.version === m.tasks[t.task].manifest.version
    );
  return result;
}
