import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { codexHomes } from './codex-home.js';
const USAGE_CACHE_MS = 180_000;
let codexUsageCache = { at: 0, data: null };
let agyUsageCache = { at: 0, data: null, error: null };
let agyInflight = null;

function collectJsonlFiles(dir, depth = 0, out = []) {
  if (depth > 4 || !fs.existsSync(dir)) return out;
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectJsonlFiles(full, depth + 1, out);
    else if (ent.isFile() && ent.name.endsWith('.jsonl')) {
      try {
        out.push({ path: full, mtime: fs.statSync(full).mtimeMs, size: fs.statSync(full).size });
      } catch {}
    }
  }
  return out;
}

function readTailLines(filePath, size, maxBytes = 262144) {
  const start = Math.max(0, size - maxBytes);
  const len = size - start;
  if (len <= 0) return [];
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(len);
    const bytes = fs.readSync(fd, buf, 0, len, start);
    const txt = buf.toString('utf8', 0, bytes);
    const lines = txt.split('\n');
    return start > 0 ? lines.slice(1) : lines;
  } finally {
    fs.closeSync(fd);
  }
}

function normCodexBucket(raw, labelFallback) {
  if (!raw || typeof raw.used_percent !== 'number') return null;
  const resetMs = typeof raw.resets_at === 'number' ? raw.resets_at * 1000 : null;
  const resetPassed = resetMs !== null && resetMs <= Date.now();
  const usedPercent = Math.max(0, Math.min(100, Math.round(raw.used_percent)));
  const remainingPercent = resetPassed ? 100 : Math.max(0, 100 - usedPercent);
  const winMin = Number(raw.window_minutes || 0);
  const window =
    winMin >= 1440 ? 'weekly' : winMin >= 60 ? `${Math.round(winMin / 60)}h` : labelFallback;
  return {
    window,
    usedPercent: resetPassed ? 0 : usedPercent,
    remainingPercent,
    resetAt: resetMs ? new Date(resetMs).toISOString() : null,
    resetPassed,
  };
}

function readCodexUsage(force = false) {
  if (!force && codexUsageCache.data && Date.now() - codexUsageCache.at < 30_000) {
    return codexUsageCache.data;
  }
  const files = codexHomes()
    .flatMap((h) => collectJsonlFiles(path.join(h, 'sessions')))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 10);
  let best = null;
  for (const f of files) {
    try {
      const lines = readTailLines(f.path, f.size);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line || !line.includes('"rate_limits"')) continue;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        const rl = obj?.payload?.rate_limits;
        if (!rl || (!rl.primary && !rl.secondary)) continue;
        const tsMs = Date.parse(obj.timestamp || '') || f.mtime;
        if (!best || tsMs > best.tsMs) {
          const primary = normCodexBucket(rl.primary, '5h');
          const secondary = normCodexBucket(rl.secondary, 'weekly');
          const buckets = [primary, secondary].filter(Boolean);
          const totalTokens =
            Number(obj?.payload?.info?.total_token_usage?.total_tokens || 0) || null;
          best = {
            tsMs,
            data: {
              ok: true,
              source: 'codex-sessions',
              plan: rl.plan_type || null,
              credits: rl.credits
                ? {
                    hasCredits: Boolean(rl.credits.has_credits),
                    unlimited: Boolean(rl.credits.unlimited),
                    balance: String(rl.credits.balance ?? '0'),
                  }
                : null,
              updatedAt: new Date(tsMs).toISOString(),
              latestSessionTokens: totalTokens,
              buckets,
            },
          };
        }
        break;
      }
    } catch {}
  }
  const data = best
    ? best.data
    : { ok: false, source: 'codex-sessions', error: '暂无 Codex 会话额度快照', buckets: [] };
  codexUsageCache = { at: Date.now(), data };
  return data;
}

function fetchAntigravityUsageNow() {
  if (agyInflight) return agyInflight;
  const localBin = path.join(os.homedir(), '.local', 'bin');
  const agyBin = fs.existsSync(path.join(localBin, 'agy')) ? path.join(localBin, 'agy') : 'agy';
  agyInflight = new Promise((resolve) => {
    execFile(
      agyBin,
      ['usage', '--json'],
      {
        timeout: 35_000,
        killSignal: 'SIGKILL',
        maxBuffer: 256 * 1024,
        env: { ...process.env, PATH: `${localBin}:${process.env.PATH || ''}` },
      },
      (error, stdout) => {
        agyInflight = null;
        if (error) {
          agyUsageCache = {
            at: Date.now(),
            data: agyUsageCache.data,
            error: '暂无法读取 Antigravity 额度',
          };
          return resolve(
            agyUsageCache.data || {
              ok: false,
              source: 'agy-cli',
              error: agyUsageCache.error,
              buckets: [],
            }
          );
        }
        try {
          const raw = String(stdout || '').trim();
          const jsonStart = raw.indexOf('{');
          const parsed = JSON.parse(jsonStart >= 0 ? raw.slice(jsonStart) : raw);
          const groups = parsed?.command?.data?.groups || [];
          const buckets = [];
          for (const g of groups) {
            for (const b of g.buckets || []) {
              if (b.remaining_fraction == null) continue;
              const frac = Number(b.remaining_fraction);
              if (!Number.isFinite(frac)) continue;
              const remainingPercent = Math.max(0, Math.min(100, Math.round(frac * 100)));
              buckets.push({
                id: b.id || b.window || '',
                group: g.name || 'Gemini Models',
                window: b.window === 'weekly' ? 'weekly' : b.window || '5h',
                remainingPercent,
                usedPercent: Math.max(0, 100 - remainingPercent),
                resetAt: b.reset_time || null,
                description: b.description || '',
              });
            }
          }
          // Sort so 5h comes first, then weekly
          buckets.sort((a, b) => (a.window === '5h' ? -1 : b.window === '5h' ? 1 : 0));
          const data = {
            ok: buckets.length > 0,
            source: 'agy-cli',
            groupName: groups[0]?.name || 'Gemini Models',
            updatedAt: new Date().toISOString(),
            buckets,
          };
          agyUsageCache = { at: Date.now(), data, error: null };
          resolve(data);
        } catch {
          agyUsageCache = {
            at: Date.now(),
            data: agyUsageCache.data,
            error: '解析 agy usage 输出失败',
          };
          resolve(
            agyUsageCache.data || {
              ok: false,
              source: 'agy-cli',
              error: agyUsageCache.error,
              buckets: [],
            }
          );
        }
      }
    );
  });
  return agyInflight;
}

export async function getUsageSummary(force = false) {
  const codex = readCodexUsage(force);
  const age = Date.now() - agyUsageCache.at;
  const stale = age > (agyUsageCache.error ? 30000 : USAGE_CACHE_MS);
  if (!pressured() && (force || stale)) {
    const pending = fetchAntigravityUsageNow();
    if (force) {
      let timer;
      try {
        await Promise.race([
          pending,
          new Promise((resolve) => {
            timer = setTimeout(resolve, 1200);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  const antigravity = {
    ...(agyUsageCache.data ?? { ok: false, source: 'agy-cli', buckets: [] }),
    refreshing: !!agyInflight,
    stale: !limits(agyUsageCache.data),
    error:
      agyUsageCache.error ??
      (!agyUsageCache.data ? (agyInflight ? '正在查询…' : '暂无缓存数据') : undefined),
  };
  return { codex, antigravity, checkedAt: new Date().toISOString() };
}

export function limits(data, now = Date.now()) {
  if (
    !data?.ok ||
    !Number.isFinite(Date.parse(data.updatedAt)) ||
    now - Date.parse(data.updatedAt) > 600000
  )
    return null;
  const windows = data.buckets.filter(
    (b) =>
      Number.isFinite(b.remainingPercent) &&
      !b.resetPassed &&
      (!b.resetAt || Date.parse(b.resetAt) > now)
  );
  if (!windows.length) return null;
  const tight = windows.reduce((a, b) =>
    a.remainingPercent === b.remainingPercent
      ? Date.parse(a.resetAt) > Date.parse(b.resetAt)
        ? a
        : b
      : a.remainingPercent < b.remainingPercent
        ? a
        : b
  );
  return {
    buckets: windows.map(({ window, remainingPercent, resetAt }) => ({
      window,
      remainingPercent,
      resetAt,
    })),
    remaining: tight.remainingPercent,
    resetAt: tight.resetAt,
    at: Date.parse(data.updatedAt),
  };
}
// Publish the local sample before ASSIGN even if the remote provider is slow.
export function sampleQuota(s, provider = 'codex') {
  const m = s.state();
  if (!m?.autonomous || m.team.agents.codex?.command?.[0] !== 'codex-acp') return;
  try {
    const fresh = limits(provider === 'codex' ? readCodexUsage(true) : agyUsageCache.data);
    s.atomic(() => {
      const state = s.state();
      if (['DONE', 'CANCELLED', 'EXPIRED', 'INCOMPLETE'].includes(state.phase)) return;
      state.quota ??= {};
      const last = state.quota[provider];
      if (
        last &&
        (!fresh || last.at >= fresh.at) &&
        Date.now() - last.at <= 600000 &&
        !(Date.parse(last.resetAt) <= Date.now())
      )
        return;
      state.quota[provider] = fresh;
      s.save(state);
      s.log('quota_snapshot', 'main', state.quota);
    });
  } catch {
    /* A failed sample is not a zero balance. */
  }
}
export function watchQuota(s) {
  const m = s.state();
  if (!m.autonomous || m.team.agents.codex?.command?.[0] !== 'codex-acp') return () => {};
  let stopped = false;
  async function poll() {
    sampleQuota(s);
    if (!m.team.agents.antigravity?.enabled) return;
    if (!pressured() && Date.now() - agyUsageCache.at > USAGE_CACHE_MS)
      await fetchAntigravityUsageNow();
    if (!stopped) sampleQuota(s, 'antigravity');
  }
  poll();
  const timer = setInterval(poll, 60000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

// The subscription is shared by controller, verifier and workers. Counters
// expire; an old sample cannot hold the scheduler indefinitely.
export function headroom(m, agent, now = Date.now()) {
  if (m.cooldowns?.[agent] > now) return 0;
  const q = m.quota?.[agent];
  if (!q || now - q.at > 600000 || Date.parse(q.resetAt) <= now) return null;
  return q.remaining;
}
export function reserve(m, id) {
  const amount = headroom(m, id);
  return amount !== null && amount <= (id === 'codex' ? 15 : 5);
}

export function pressured() {
  try {
    const match = fs.readFileSync('/proc/pressure/memory', 'utf8').match(/full avg10=([\d.]+)/);
    return Number(match?.[1]) > 12;
  } catch {
    return false;
  }
}
