import { timed } from './acp.js';

export function enqueueSteering(s, job, text) {
  s.run("INSERT INTO steering(job,text,state) VALUES(?,?,'QUEUED')", job, text);
}
function receipt(s, j, ids, state) {
  for (const id of ids) {
    if (
      s.run(
        "UPDATE steering SET state=? WHERE id=? AND job=? AND state IN ('QUEUED','SENDING')",
        state,
        id,
        j.id
      ).changes
    )
      s.log('steering', j.target, { job: j.id, sequence: id, status: state });
  }
}
function queued(s, j) {
  return s.all("SELECT id,text FROM steering WHERE job=? AND state='QUEUED' ORDER BY id", j.id);
}
// Only called in the same transaction as the SENT transition.
export function foldSteering(s, j, body) {
  const rows = queued(s, j);
  if (!rows.length) return;
  body.steering = [...(body.steering ?? []), ...rows.map((x) => x.text)];
  receipt(
    s,
    j,
    rows.map((x) => x.id),
    'IN_PROMPT'
  );
}
// FIFO per active job. Never start a second prompt behind the scheduler's back.
export function steer(s, j, peer) {
  if (
    j.steering ||
    j.cancelling ||
    !peer?.emit ||
    peer.closed ||
    peer.interrupting ||
    j.role !== 'worker'
  )
    return;
  const rows = queued(s, j);
  if (
    !rows.length ||
    s.get(
      "SELECT 1 FROM steering WHERE job=? AND state IN ('BOUNDARY','UNCERTAIN','SENDING')",
      j.id
    )
  )
    return;
  const ids = rows.map((x) => x.id);
  const state = s.state();
  if (
    state.phase !== 'WORK' ||
    state.paused ||
    Date.now() >= state.deadline ||
    s.get("SELECT 1 FROM inbox WHERE kind IN ('pause','cancel','question') LIMIT 1") ||
    state.quotaWait ||
    state.tasks[j.target]?.job !== j.id ||
    !s.get(
      "SELECT 1 FROM jobs WHERE id=? AND sid=? AND status='RUNNING' AND cancel=0",
      j.id,
      peer.sid
    )
  )
    return;
  if (!peer.supportsSteer) {
    // Standard ACP only supports cancellation. Wait for a safe tool boundary
    // and require the original prompt's cancellation ACK before resuming.
    if (!peer.seenOutput || peer.tools.size || peer.unsafeTool || !state.autonomous) return;
    peer.interrupting = true;
    s.atomic(() => receipt(s, j, ids, 'BOUNDARY'));
    peer.cancel();
    return;
  }
  const row = rows[0];
  s.run("UPDATE steering SET state='SENDING' WHERE id=? AND state='QUEUED'", row.id);
  j.steering = timed(peer.steer(row.id, row.text), 10000, 'steering timeout')
    .then(
      (result) => (result?.outcome === 'injected' ? 'INJECTED' : 'BOUNDARY'),
      () => 'UNCERTAIN'
    )
    .then((status) => {
      s.atomic(() => receipt(s, j, [row.id], status));
      if (status === 'INJECTED') setImmediate(() => steer(s, j, peer));
    })
    .finally(() => {
      delete j.steering;
    });
}
// A lost acknowledgement is never replayed as a new command. Ask for a
// reconciliation of the user's constraint in the original session.
export function followUp(s, j) {
  const rows = s.all(
    "SELECT * FROM steering WHERE job=? AND state NOT IN ('INJECTED','IN_PROMPT','FOLLOW_UP') ORDER BY id",
    j.id
  );
  if (!rows.length) return;
  s.run(
    "UPDATE steering SET state='FOLLOW_UP' WHERE job=? AND state NOT IN ('INJECTED','IN_PROMPT')",
    j.id
  );
  s.log('steering', j.target, { job: j.id, status: 'FOLLOW_UP' });
  const reconcile = rows.some((x) => ['UNCERTAIN', 'SENDING'].includes(x.state))
    ? '之前的补充指令回执不确定。先核查是否已落实，只补未完成部分，禁止重复执行外部操作。\n'
    : '';
  return reconcile + rows.map((x) => x.text).join('\n');
}
