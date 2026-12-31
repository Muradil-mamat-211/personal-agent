import { headroom } from './usage.js';

export const quotaError = (e) =>
  /(?:usage|spend)LimitExceeded|rate_limit_reached|quota.{0,28}(exhaust|limit|reached|exceed)|usage[ _-]limit|insufficient_quota|resource_exhausted|额度耗尽|rate.limit.exceeded|too many requests|\b429\b/i.test(
    String(e) +
      ' ' +
      (e?.code === 429 ? '429' : '') +
      ' ' +
      (e?.data ? JSON.stringify(e.data).slice(0, 4096) : '')
  );

// Called under the mission write lock. Several roles can share one subscription.
// Never debit task time or spend another model call while that subscription is parked.
export function park(s, m, role, agent, now = Date.now()) {
  if (!m.autonomous || ['DONE', 'CANCELLED', 'EXPIRED', 'INCOMPLETE'].includes(m.phase)) return;
  const q = m.quota?.[agent];
  const reset = q?.remaining === 0 ? Date.parse(q.resetAt) : NaN;
  const prior = m.quotaWait;
  if (prior && prior.agent !== agent) return;
  const until = reset > now ? reset : Math.max(now + 300000, m.cooldowns?.[agent] ?? 0);
  m.quotaWait = {
    agent,
    role,
    since: prior?.since ?? now,
    until: Math.max(until, prior?.until ?? 0),
    sample: q?.at ?? 0,
    knownReset: reset > now || !!prior?.knownReset,
  };
  s.log('quota_wait', 'main', m.quotaWait);
}
export function releaseQuota(s, m, now = Date.now()) {
  const w = m.quotaWait;
  if (!w) return;
  const q = m.quota?.[w.agent];
  const fresh = q?.at > Math.max(w.since, w.sample) && q.remaining > 0;
  if (now < w.until && !fresh) return;
  if ((fresh || (w.knownReset && now >= w.until)) && m.cooldowns) delete m.cooldowns[w.agent];
  if (headroom(m, w.agent, now) === 0) {
    park(s, m, w.role, w.agent, now);
    return;
  }
  const elapsed = Math.max(0, now - w.since);
  m.deadline += elapsed;
  delete m.quotaWait;
  s.log('quota_resumed', 'main', { role: w.role, agent: w.agent, elapsed });
}
