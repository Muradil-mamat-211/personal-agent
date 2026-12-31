import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import assert from 'node:assert/strict';
export const encode = JSON.stringify;
export const err = (e) =>
  String(e?.message ?? e)
    .replace(/(bearer\s+|sk-)[\w.-]+/gi, '[redacted]')
    .slice(0, 1100);
export const diagnostic = (e) =>
  [
    err(e),
    ...String(e?.stack ?? '')
      .split('\n')
      .filter((x) => x.trimStart().startsWith('at '))
      .slice(0, 12)
      .map(err),
  ].join('\n');
export function openStore(root) {
  process.umask(0o077);
  const dir = path.resolve(root);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  assert(
    st.isDirectory() && !(st.mode & 0o077) && st.uid === process.getuid(),
    '状态目录必须为自己的私有目录 0700'
  );
  const db = new DatabaseSync(path.join(dir, 'state.sqlite'));
  retry(() =>
    db.exec(`PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS mission (id INTEGER PRIMARY KEY CHECK (id=1), body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, role TEXT, target TEXT, agent TEXT, cwd TEXT, body TEXT, status TEXT DEFAULT 'QUEUED', sid TEXT, answer TEXT, error TEXT, touched INTEGER, cancel INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, time INTEGER, kind TEXT, target TEXT, data TEXT);
 CREATE INDEX IF NOT EXISTS usage_events ON events(id) WHERE kind IN ('token_usage','usage_record');
 CREATE INDEX IF NOT EXISTS event_messages ON events(id) WHERE kind='user_message';
 CREATE INDEX IF NOT EXISTS event_turn_order ON events(id) WHERE kind='turn_end';
 CREATE TABLE IF NOT EXISTS steering(id INTEGER PRIMARY KEY,job INTEGER NOT NULL,text TEXT NOT NULL,state TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS steering_job ON steering(job,state);
 CREATE TABLE IF NOT EXISTS handoff_proofs(job INTEGER PRIMARY KEY,version TEXT NOT NULL,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS visible(id INTEGER PRIMARY KEY,job INTEGER NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS visible_job ON visible(job,id);
 CREATE TABLE IF NOT EXISTS summaries(cache TEXT PRIMARY KEY,summary TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS dispatch(job INTEGER PRIMARY KEY,stage TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS decisions(key TEXT PRIMARY KEY,role TEXT,target TEXT,request TEXT,status TEXT,through INTEGER,tries INTEGER DEFAULT 0,response TEXT,error TEXT);
 CREATE TABLE IF NOT EXISTS pi_entries(seq INTEGER PRIMARY KEY,entry TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS pi_presence (instance TEXT PRIMARY KEY, until_ms INTEGER);
 CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY, kind TEXT,target TEXT,text TEXT);
`)
  );
  // Retry only the individual busy SQLite statement, never the enclosing callback.
  function retry(op) {
    for (let i = 0; ; i++)
      try {
        return op();
      } catch (e) {
        if (
          i >= 2 ||
          !(e.errcode === 5 || e.errcode === 6 || /database is locked/i.test(e.message))
        )
          throw e;
        Atomics.wait(
          new Int32Array(new SharedArrayBuffer(4)),
          0,
          0,
          50 * 2 ** i + Math.random() * 50
        );
      }
  }
  const run = (sql, ...args) => retry(() => db.prepare(sql).run(...args)),
    get = (sql, ...args) => db.prepare(sql).get(...args),
    all = (sql, ...args) => db.prepare(sql).all(...args);
  const log = (kind, target, data = {}) =>
    run(
      'INSERT INTO events(time,kind,target,data) VALUES(?,?,?,?)',
      Date.now(),
      kind,
      target,
      encode(data)
    );
  const state = () => JSON.parse(get('SELECT body FROM mission')?.body ?? 'null');
  const save = (m) => run('INSERT OR REPLACE INTO mission VALUES(1,?)', encode(m));
  function atomic(f) {
    retry(() => db.exec('BEGIN IMMEDIATE'));
    try {
      const x = f();
      assert(!x?.then, 'transaction must be synchronous');
      retry(() => db.exec('COMMIT'));
      return x;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return { dir, db, run, get, all, log, state, save, atomic };
}
// QUEUED describes dispatch, not a new scheduler phase. Never save this view
// back into the mission: restart and steering rely on the original phase.
export function taskView(db, tasks) {
  const queued = new Set(
    db
      .prepare("SELECT id FROM jobs WHERE status='QUEUED'")
      .all()
      .map((j) => j.id)
  );
  return Object.fromEntries(
    Object.entries(tasks).map(([id, r]) => [
      id,
      queued.has(r.job) && ['RUNNING', 'VERIFYING'].includes(r.state)
        ? { ...r, queuedFor: r.state, state: 'QUEUED' }
        : r,
    ])
  );
}
// A task can be ready or blocked before its first dispatch.
export function job(s, id) {
  return id == null ? undefined : s.get('SELECT * FROM jobs WHERE id=?', id);
}
export function addJob(s, role, target, agent, cwd, body, sid = null) {
  const result = s.run(
    'INSERT INTO jobs(role,target,agent,cwd,body,sid,touched) VALUES(?,?,?,?,?,?,?)',
    role,
    target,
    agent,
    cwd,
    encode(body),
    sid,
    Date.now()
  );
  const job = Number(result.lastInsertRowid);
  s.log('queued', target, { role, job, agent, sid, body });
  return job;
}
export function exportLog(s) {
  const file = path.join(s.dir, 'transcript.jsonl');
  const temp = file + '.' + randomUUID();
  const fd = fs.openSync(temp, 'wx');
  try {
    for (const e of s.db.prepare('SELECT * FROM events ORDER BY id').iterate()) {
      fs.writeFileSync(fd, encode({ ...e, data: JSON.parse(e.data) }) + '\n');
    }
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(temp, file);
  const history = path.join(s.dir, 'assistant.jsonl');
  const stage = history + '.' + randomUUID();
  const out = fs.openSync(stage, 'wx');
  try {
    if (s.state()?.controller === 'codex') {
      for (const e of s.db
        .prepare(
          "SELECT * FROM events WHERE kind IN ('controller_session','controller_turn','controller_request','controller_response','assistant_reply','user_message','curation_result','diagnosed','question_lookup','decision_ready') ORDER BY id"
        )
        .iterate()) {
        let data = JSON.parse(e.data);
        if (e.kind === 'decision_ready') {
          const d = s.get('SELECT request,response FROM decisions WHERE key=?', data.key);
          if (d)
            data = { ...data, request: JSON.parse(d.request), response: JSON.parse(d.response) };
        }
        fs.writeFileSync(out, encode({ ...e, data }) + '\n');
      }
    } else
      for (const row of s.db.prepare('SELECT entry FROM pi_entries ORDER BY seq').iterate())
        fs.writeFileSync(out, row.entry + '\n');
  } finally {
    fs.closeSync(out);
  }
  fs.renameSync(stage, history);
}
export function notify(dir, who) {
  const c = net.createConnection(path.join(dir, who + '.sock'));
  c.on('error', () => {});
  c.once('connect', () => c.end());
}
export async function listen(dir, who, wake) {
  const file = path.join(dir, who + '.sock');
  assert(Buffer.byteLength(file) < 106, 'Unix socket 路径过长');
  if (fs.existsSync(file)) {
    assert(fs.lstatSync(file).isSocket());
    const stale = await new Promise((resolve) => {
      const c = net.createConnection(file);
      c.once('connect', () => {
        c.end();
        resolve(false);
      });
      c.on('error', (e) => resolve(e.code === 'ECONNREFUSED'));
    });
    if (!stale) throw Error(who + ' already running');
    fs.unlinkSync(file);
  }
  const srv = net.createServer((c) => {
    c.on('error', () => {});
    c.end();
    wake();
  });
  await new Promise((ok, bad) => {
    srv.once('error', bad);
    srv.listen(file, ok);
  });
  return srv;
}
