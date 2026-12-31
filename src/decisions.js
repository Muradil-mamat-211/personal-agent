import { park, quotaError } from './quota-wait.js';
import { headroom } from './usage.js';
import { controllerSession } from './controller.js';
import { recall } from './memory.js';
// One decision at a time per controller. Only pure model calls and read-only
// tools run outside the transaction. All effects commit with the decision id.
import { timed } from './acp.js';
import { err, taskView } from './store.js';

export function context(s, m) {
  const through = s.get('SELECT coalesce(max(id),0) n FROM events').n;
  const since = s.get("SELECT coalesce(max(through),0) n FROM decisions WHERE status='APPLIED'").n;
  const recent = s
    .all(
      `SELECT id,kind,target,substr(data,1,360) detail FROM events
    WHERE id>? AND id<=? AND kind IN ('progress','worker_answer','control','verdict','needs_attention','controller_recovered','delivery_unknown','diagnosed','worker_question','quiet')
    ORDER BY id DESC LIMIT 12`,
      since,
      through
    )
    .reverse();
  return {
    through,
    phase: m.phase,
    paused: !!m.paused,
    tasks: Object.entries(taskView(s.db, m.tasks)).map(([task, r]) => ({
      task,
      agent: r.agent,
      needs: r.needs,
      state: r.state,
      job: r.job,
      delivery: r.job ? s.get('SELECT status FROM jobs WHERE id=?', r.job)?.status : undefined,
      blocker: r.blocker?.slice(0, 240),
      version: r.manifest?.version,
    })),
    recent,
  };
}

export function pending(s, key) {
  const row = s.get('SELECT status FROM decisions WHERE key=?', key);
  return !row || row.status !== 'APPLIED';
}

export async function decide(
  s,
  choose,
  { key, role, target, request, apply, valid, fail, begin, sync }
) {
  let row = s.get('SELECT * FROM decisions WHERE key=?', key);
  if (row?.status === 'APPLIED') return;
  if (!row) {
    const m = s.state();
    const state = context(s, m);
    const history = m.controller === 'codex' ? [] : recall(s, m, role, request);
    const body = {
      ...request,
      supervisor: state,
      ...(history.length ? { referenceOnly: history } : {}),
    };
    s.atomic(() => {
      begin?.(body);
      s.run(
        "INSERT INTO decisions(key,role,target,request,status,through) VALUES(?,?,?,?,'RUNNING',?)",
        key,
        role,
        target,
        JSON.stringify(body),
        state.through
      );
      s.log('decision_started', target, { key, role });
    });
    row = s.get('SELECT * FROM decisions WHERE key=?', key);
  }
  if (row.status === 'RUNNING') {
    const m = s.state();
    if (m.autonomous && m.controller === 'codex' && (m.quotaWait || headroom(m, 'codex') === 0)) {
      s.atomic(() => {
        const current = s.state();
        if (!current.quotaWait) {
          park(s, current, 'controller', 'codex');
          s.save(current);
        }
      });
      return;
    }
    let result,
      error,
      entries = [];
    try {
      if (row.tries >= 2) throw Error('上次主控推理反复中断，已停止自动重试');
      s.run('UPDATE decisions SET tries=tries+1 WHERE key=?', key);
      const body = JSON.parse(row.request);
      if (row.tries || m.autonomous) body.supervisor = context(s, m);
      if (m.autonomous && role === 'assignment') body.quota = m.quota;
      result = await timed(
        choose(body, role, (items) => {
          entries = items;
        }),
        Math.max(1, Math.min(m.deadline - Date.now(), m.team.turnSeconds * 1000)),
        '主控推理超时'
      );
      if (result === undefined) throw Error('主控无响应');
    } catch (e) {
      choose.abort?.(role);
      error = quotaError(e) ? 'quota_exhausted' : err(e);
      entries = [];
    }
    if (error && m.autonomous && m.controller === 'codex' && quotaError(error)) {
      s.atomic(() => {
        const current = s.state();
        s.run("UPDATE decisions SET tries=max(0,tries-1) WHERE key=? AND status='RUNNING'", key);
        park(s, current, 'controller', 'codex');
        s.save(current);
      });
      return;
    }
    if (
      error &&
      m.autonomous &&
      row.tries < 1 &&
      /SIGKILL|超时|timeout|ECONNRESET|EAI_AGAIN|closed|断开/i.test(error) &&
      Date.now() + 2000 < m.deadline
    ) {
      s.log('decision_retry', target, { role, key, error });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return;
    }
    s.atomic(() => {
      for (const item of entries) {
        s.run('INSERT INTO pi_entries(entry) VALUES(?)', JSON.stringify(item));
        if (item.type === 'compaction')
          s.log('compaction', 'main', {
            id: item.id,
            firstKeptEntryId: item.firstKeptEntryId,
            summary: item.summary,
          });
      }
      s.run(
        "UPDATE decisions SET status='READY',response=?,error=? WHERE key=?",
        JSON.stringify(result) ?? null,
        error ?? null,
        key
      );
      s.log('decision_ready', target, { key, role, error });
    });
    row = s.get('SELECT * FROM decisions WHERE key=?', key);
  }
  sync?.();
  s.atomic(() => {
    const m = s.state();
    if (s.get('SELECT 1 FROM inbox LIMIT 1') || (m.paused && role !== 'chat')) return;
    if (!pending(s, key)) return;
    const current =
      valid(m) &&
      Date.now() < m.deadline &&
      !['CANCELLED', 'EXPIRED', 'DONE', 'INCOMPLETE'].includes(m.phase);
    if (current) {
      s.db.exec('SAVEPOINT apply_decision');
      try {
        if (row.error) throw Error(row.error);
        apply(m, JSON.parse(row.response), JSON.parse(row.request));
        s.save(m);
      } catch (e) {
        s.db.exec('ROLLBACK TO apply_decision');
        const original = s.state();
        fail(original, err(e));
        s.save(original);
      }
      s.db.exec('RELEASE apply_decision');
    }
    s.run("UPDATE decisions SET status='APPLIED' WHERE key=?", key);
    s.log(current ? 'decision_applied' : 'decision_obsolete', target, { key, role });
  });
}

export function checkpoint(s) {
  const header = s.get(
    "SELECT json_extract(entry,'$.id') id FROM pi_entries WHERE json_extract(entry,'$.type')='session' LIMIT 1"
  );
  const compact = s.get(
    "SELECT seq,json_extract(entry,'$.id') id,json_extract(entry,'$.firstKeptEntryId') firstKept FROM pi_entries WHERE json_extract(entry,'$.type')='compaction' ORDER BY seq DESC LIMIT 1"
  );
  return {
    phase: s.state().phase,
    session: controllerSession(s) ?? header?.id ?? null,
    controller: s.state().controller ?? 'pi',
    compaction: compact ?? null,
    lastEntry:
      s.state().controller === 'codex'
        ? s.get("SELECT coalesce(max(id),0) last FROM events WHERE kind='controller_turn'").last
        : s.get('SELECT coalesce(max(seq),0) last FROM pi_entries').last,
    event: s.get('SELECT coalesce(max(id),0) last FROM events').last,
    inbox: s.get('SELECT count(*) n FROM inbox').n,
    decisions: s.all("SELECT key,status,tries FROM decisions WHERE status<>'APPLIED'"),
    jobs: s.all(
      "SELECT jobs.id,target,role,status,sid,stage FROM jobs LEFT JOIN dispatch ON job=jobs.id WHERE status IN ('QUEUED','RUNNING','UNKNOWN') ORDER BY jobs.id"
    ),
  };
}

// The controller may have died before it noticed a user's reply or a worker
// completion. Retire outdated work without spending another inference.
export function retireObsolete(s, m) {
  const terminal = ['CANCELLED', 'EXPIRED', 'DONE', 'INCOMPLETE'].includes(m.phase);
  for (const { key, target, role } of s.all(
    "SELECT key,target,role FROM decisions WHERE status<>'APPLIED'"
  )) {
    const [, number, signal] = key.split('/');
    const id = Number(number);
    let obsolete = terminal;
    if (role === 'resolve' && Number.isInteger(id)) obsolete ||= m.tasks[target]?.job !== id;
    if (role === 'question') obsolete ||= m.tasks[target]?.question?.job !== id;
    if (role === 'diagnosis') {
      const job = s.get('SELECT status,cancel FROM jobs WHERE id=?', id);
      const expected = { stalled: 'DONE', quiet: 'RUNNING' }[signal] ?? signal;
      obsolete ||=
        !job ||
        job.cancel ||
        job.status !== expected ||
        (m.tasks[target]?.job !== id && m.current !== id);
    }
    if (!obsolete) continue;
    s.atomic(() => {
      s.run("UPDATE decisions SET status='APPLIED' WHERE key=?", key);
      s.log('decision_obsolete', target, { key, role });
    });
  }
}
