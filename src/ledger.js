import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codexHomes } from './codex-home.js';

const number = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
const counters = ['input', 'cached', 'output', 'total'];
// Read only a bounded tail; never copy raw rollouts, profile information or prompts.
export function counter(sid, dir, home) {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(sid)) return;
  const homes = home ? [home] : codexHomes();
  for (const codexHome of homes) {
    try {
      const stamp = Number.parseInt(sid.slice(0, 13).replace('-', ''), 16);
      const times = new Set(
        [stamp, Date.now(), Date.now() - 86400000]
          .filter((x) => x > 0 && x < Date.now() + 86400000)
          .map((t) => new Date(t).toISOString().slice(0, 10))
      );
      for (const day of times) {
        const folder = path.resolve(codexHome, 'sessions', ...day.split('-'));
        if (!fs.existsSync(folder) || fs.realpathSync(folder) !== folder) continue;
        const files = fs
          .readdirSync(folder)
          .filter((f) => f.startsWith('rollout-') && f.endsWith('-' + sid + '.jsonl'));
        if (files.length !== 1) continue;
        const fd = fs.openSync(
          path.join(folder, files[0]),
          fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
        );
        try {
          const st = fs.fstatSync(fd);
          if (!st.isFile() || st.uid !== process.getuid() || st.nlink !== 1) continue;
          function read(start, n) {
            const b = Buffer.alloc(n);
            return b.subarray(0, fs.readSync(fd, b, 0, n, start)).toString();
          }
          const meta = JSON.parse(read(0, Math.min(131072, st.size)).split('\n')[0]);
          if (meta.type !== 'session_meta' || meta.payload.id !== sid || meta.payload.cwd !== dir)
            continue;
          const start = Math.max(0, st.size - 512 * 1024);
          for (const line of read(start, st.size - start)
            .split('\n')
            .reverse()) {
            if (!line.includes('"total_token_usage"')) continue;
            let e;
            try {
              e = JSON.parse(line);
            } catch {
              continue;
            }
            const x = e.payload?.info?.total_token_usage;
            if (e.type === 'event_msg' && e.payload.type === 'token_count' && x)
              return {
                input: number(x.input_tokens),
                cached: number(x.cached_input_tokens),
                output: number(x.output_tokens),
                total: number(x.total_tokens),
              };
          }
        } finally {
          fs.closeSync(fd);
        }
      }
    } catch {
      /* usage is optional */
    }
  }
}
function persistMeter(s, { role, target, job, agent, sid, cwd, profile }, acp) {
  const native = agent === 'codex' && !acp && counter(sid, cwd);
  const last = s.get(
    "SELECT data FROM events WHERE kind='usage_record' AND json_extract(data,'$.sid')=? ORDER BY id DESC LIMIT 1",
    sid
  );
  const prev = last && JSON.parse(last.data);
  const delta = {};
  for (const k of counters) {
    const cur = native?.[k],
      before = prev?.cumulative?.[k] ?? (prev ? null : 0);
    delta[k] = native
      ? cur != null && before != null && cur >= before
        ? cur - before
        : null
      : number(acp?.[k]);
  }
  s.log('usage_record', target, {
    job,
    role,
    agent,
    sid,
    model: profile?.model,
    source: native ? 'native' : acp ? 'acp' : 'unavailable',
    cumulative: native || undefined,
    delta,
  });
}
// Reconcile old interrupted turns without changing the original mission.
export function usageRows(db) {
  const entries = db
    .prepare(
      "SELECT kind,target,data FROM events WHERE kind IN ('token_usage','usage_record') ORDER BY id"
    )
    .all();
  const rows = [],
    unpaired = new Map();
  for (const event of entries) {
    const item = JSON.parse(event.data);
    if (event.kind === 'usage_record') {
      rows.push(event);
      if (item.role !== 'compaction') unpaired.delete(item.job);
    } else if (item.job != null) unpaired.set(item.job, event);
  }
  if (unpaired.size) {
    const lookup = db.prepare(
      "SELECT role,agent,json_extract(body,'$.stage') stage FROM jobs WHERE id=?"
    );
    for (const [job, event] of unpaired) {
      const j = lookup.get(job);
      if (!j) continue;
      const raw = JSON.parse(event.data);
      const delta = Object.fromEntries(counters.map((k) => [k, number(raw[k])]));
      rows.push({
        target: event.target,
        data: JSON.stringify({
          job,
          role: j.stage ?? j.role,
          agent: j.agent,
          delta,
          source: 'acp_recovered',
        }),
      });
    }
  }
  return rows;
}
export function totals(rows) {
  const groups = new Map();
  for (const { target, data } of rows) {
    const { role, agent, model, delta } = JSON.parse(data);
    const key = JSON.stringify([target, role, agent, model]);
    if (!groups.has(key)) groups.set(key, { target, role, agent, model, turns: 0, missing: 0 });
    const g = groups.get(key);
    g.turns++;
    if (delta.total == null) g.missing++;
    if (delta.cached != null && delta.output != null && delta.total != null) {
      const n = delta.total - delta.output - delta.cached;
      if (n >= 0 && (delta.input === n || delta.input === n + delta.cached))
        g.uncached = (g.uncached ?? 0) + n;
    }
    for (const k of counters) if (delta[k] != null) g[k] = (g[k] ?? 0) + delta[k];
  }
  return [...groups.values()];
}

// Billing telemetry is advisory. Do not repeat an already received model call
// merely because a usage event or its native counters could not be recorded.
export function recordMeter(s, meta, acp) {
  try {
    persistMeter(s, meta, acp);
  } catch {
    console.warn('usage_record unavailable', meta.role, meta.job ?? 'controller');
  }
}
