import { z } from 'zod';
import assert from 'node:assert/strict';
export const id = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_-]{0,40}$/)
  .refine((s) => !Object.hasOwn(Object.prototype, s));
const text = z.string().trim().min(1).max(6000);
const list = z.array(text).max(40);
const file = z
  .string()
  .max(180)
  .regex(/^[\p{L}\p{N}_. -]+(?:\/[\p{L}\p{N}_. -]+)*$/u)
  .refine(
    (p) =>
      p.split('/').every((s) => s.trim() === s && s !== '.' && s !== '..' && s !== '.git') &&
      !/^(inputs|candidate|\.pa)(\/|$)/.test(p)
  );
const Profile = z.strictObject({
  model: z.string().trim().min(1).max(120),
  effort: z.string().trim().min(1).max(40),
});
const RoleProfile = z.strictObject({
  agent: z.enum(['codex', 'claude', 'antigravity']).optional(),
  model: z.string().trim().min(1).max(120),
  effort: z.string().trim().min(1).max(40),
});
export const RoleProfiles = z.strictObject({
  planner: RoleProfile.optional(),
  critic: Profile.optional(),
  controller: Profile.optional(),
  worker: z.record(id, Profile).optional(),
  verify: Profile.optional(),
  curate: Profile.optional(),
});
const agent = z.strictObject({
  enabled: z.boolean(),
  slots: z.int().min(1).max(16),
  skills: z.array(id).min(1),
  command: list.min(1),
  profile: Profile.optional(),
});
export const Team = z.strictObject({
  planner: z.enum(['codex', 'claude', 'antigravity']).optional(),
  roleProfiles: RoleProfiles.optional(),
  curate: z.boolean().optional(),
  deepInterview: z.boolean().optional(),
  codexMemoryRoles: z.array(z.enum(['critic', 'worker', 'verify'])).optional(),
  autoMemory: z.boolean().optional(),
  autoRecall: z.boolean().optional(),
  reviewPolicy: z.enum(['selective', 'all']).optional(),
  codexEvidence: z.union([z.boolean(), z.literal('auto')]).optional(),
  parallel: z.int().min(1).max(16),
  turnSeconds: z.int().positive(),
  staleSeconds: z.int().positive(),
  maxRework: z.int().min(0).max(8),
  planRevisions: z.int().min(0).max(5),
  maxSelfChecks: z.int().min(0).max(5),
  reportSeconds: z.int().positive(),
  agents: z.record(id, agent),
});
const Task = z.strictObject({
  id,
  work: text,
  requires: z.array(id).min(1),
  needs: z.array(id),
  outputs: z.array(file).min(1).max(30),
  checks: list.min(1),
});
export function resolveRoleProfile(team, role, agentId) {
  const base = team?.agents?.[agentId]?.profile;
  const rp = team?.roleProfiles;
  if (!rp) return base ? { ...base } : {};
  if (role === 'worker') {
    const ov = rp.worker?.[agentId];
    return ov ? { ...ov } : base ? { ...base } : {};
  }
  if (role === 'curate') {
    const ov = rp.curate ?? rp.controller;
    return ov ? { ...ov } : base ? { ...base } : {};
  }
  const ov = rp[role];
  if (ov && (!ov.agent || ov.agent === agentId)) {
    return { model: ov.model, effort: ov.effort };
  }
  return base ? { ...base } : {};
}
export function effectiveRoleProfiles(team) {
  const plannerAgent = team?.roleProfiles?.planner?.agent ?? team?.planner ?? 'claude';
  const worker = {};
  for (const [aid, a] of Object.entries(team?.agents ?? {})) {
    if (a?.enabled) worker[aid] = resolveRoleProfile(team, 'worker', aid);
  }
  return {
    planner: { agent: plannerAgent, ...resolveRoleProfile(team, 'planner', plannerAgent) },
    critic: { agent: 'codex', ...resolveRoleProfile(team, 'critic', 'codex') },
    controller: { agent: 'codex', ...resolveRoleProfile(team, 'controller', 'codex') },
    worker,
    verify: { agent: 'codex', ...resolveRoleProfile(team, 'verify', 'codex') },
    curate: { agent: 'codex', ...resolveRoleProfile(team, 'curate', 'codex') },
  };
}
export const Plan = z.strictObject({
  goal: text,
  constraints: list,
  tasks: z.array(Task).min(1).max(40),
  final: id,
  acceptance: list.min(1),
});
export const PlanningBlock = z.strictObject({ status: z.literal('BLOCKED'), reason: text });
export const PlanDiagnosis = z.strictObject({
  findings: z
    .array(
      z.strictObject({
        code: z.enum(['E1', 'E2', 'E3', 'E4', 'E5', 'E6']),
        location: text,
        problem: text,
        fix: text,
      })
    )
    .max(40),
});
export const PlannerQuestion = z.strictObject({
  status: z.literal('QUESTION'),
  summary: z.string().trim().min(1).max(1200),
  reason: z.string().trim().min(1).max(800),
  question: z.string().trim().min(1).max(1500),
});
export const Critique = z.strictObject({ verdict: z.enum(['PASS', 'REVISE']), feedback: list });
const unique = (xs, label) => assert.equal(new Set(xs).size, xs.length, '重复' + label);
export const eligible = (t, team) =>
  Object.entries(team.agents)
    .filter(([, a]) => a.enabled && t.requires.every((c) => a.skills.includes(c)))
    .map(([k]) => k);
export function validate(input, team) {
  const p = Plan.parse(input),
    all = new Map(p.tasks.map((t) => [t.id, t]));
  unique(
    p.tasks.map((t) => t.id),
    '任务'
  );
  const done = new Set(),
    path = new Set();
  function visit(k) {
    if (done.has(k)) return;
    const t = all.get(k);
    assert(t, '未知依赖 ' + k);
    assert(!path.has(k), '循环依赖 ' + k);
    unique(t.needs, '依赖');
    unique(t.outputs, '交付路径');
    for (const a of t.outputs)
      assert(!t.outputs.some((b) => b.startsWith(a + '/')), '文件目录冲突');
    assert(eligible(t, team).length, '无合格执行者 ' + k);
    path.add(k);
    t.needs.forEach(visit);
    path.delete(k);
    done.add(k);
  }
  visit(p.final);
  assert.equal(done.size, all.size, '最终交付必须覆盖所有分支');
  return p;
}
// Validated DAG. Depth predicts contention, it never creates a dispatch barrier.
function graphHints(plan) {
  const index = new Map(plan.tasks.map((t) => [t.id, t]));
  const layers = new Map(),
    remaining = new Map();
  function stage(k) {
    if (!layers.has(k)) layers.set(k, 1 + Math.max(0, ...index.get(k).needs.map(stage)));
    return layers.get(k);
  }
  function chain(k) {
    const next = plan.tasks.filter((t) => t.needs.includes(k));
    if (!remaining.has(k)) remaining.set(k, 1 + Math.max(0, ...next.map((t) => chain(t.id))));
    return remaining.get(k);
  }
  return Object.fromEntries(
    plan.tasks.map((t) => [t.id, { stage: stage(t.id), chain: chain(t.id) }])
  );
}
// Before allocation, explore each eligible worker's possible paths. After allocation,
// the same rules on singleton candidate sets give the actual disjoint session chains.
function sessionOptions(plan, allowed) {
  const outgoing = new Map(plan.tasks.map((t) => [t.id, []]));
  for (const t of plan.tasks) for (const k of t.needs) outgoing.get(k).push(t);
  const paths = [];
  for (const agent of new Set(Object.values(allowed).flat())) {
    const next = new Map();
    const incoming = new Set();
    for (const [from, children] of outgoing) {
      if (children.length !== 1 || !allowed[from].includes(agent)) continue;
      const child = children[0];
      if (!allowed[child.id].includes(agent)) continue;
      const others = child.needs.filter((k) => k !== from && allowed[k].includes(agent));
      // At a join every other parent must be assignable to a different worker.
      if (others.some((k) => allowed[k].length === 1)) continue;
      next.set(from, { to: child.id, others });
      incoming.add(child.id);
    }
    for (const start of next.keys()) {
      if (incoming.has(start)) continue;
      const tasks = [start],
        otherAgentsFor = [];
      while (next.has(tasks.at(-1))) {
        const { to, others } = next.get(tasks.at(-1));
        tasks.push(to);
        otherAgentsFor.push(...others);
      }
      paths.push({ agent, tasks, ...(otherAgentsFor.length ? { otherAgentsFor } : {}) });
    }
  }
  return paths;
}
export function allocationContext(plan, team, memory, load = {}) {
  const graph = graphHints(plan);
  const allowed = Object.fromEntries(plan.tasks.map((t) => [t.id, eligible(t, team)]));
  const exclusive = plan.tasks.filter((t) => allowed[t.id].length === 1);
  return {
    ...(memory?.orchestrationSkill
      ? { orchestrationSkill: memory.orchestrationSkill }
      : { agentMemory: memory }),
    parallel: team.parallel,
    plan,
    sessionOptions: sessionOptions(plan, allowed),
    requiredHandoffs: plan.tasks.flatMap((t) =>
      t.needs
        .filter((k) => !allowed[k].some((agent) => allowed[t.id].includes(agent)))
        .map((from) => ({ from, to: t.id }))
    ),
    candidates: plan.tasks.map((t) => ({
      task: t.id,
      needs: t.needs,
      ...graph[t.id],
      eligible: allowed[t.id].map((name) => ({
        name,
        skills: team.agents[name].skills,
        capacity: team.agents[name].slots,
        busy: load[name] ?? 0,
        reservedFor: exclusive
          .filter(
            (x) =>
              x.id !== t.id && graph[x.id].stage === graph[t.id].stage && allowed[x.id][0] === name
          )
          .map((x) => x.id),
      })),
    })),
  };
}
export function assign(plan, team, result) {
  plan = validate(plan, team);
  const choices = z
    .array(z.strictObject({ task: id, agent: id, reason: text, needs: z.array(id).optional() }))
    .parse(result);
  unique(
    choices.map((c) => c.task),
    '分配'
  );
  assert.equal(choices.length, plan.tasks.length, '分配数量不匹配');
  const tasks = Object.fromEntries(
    plan.tasks.map((t) => {
      const c = choices.find((x) => x.task === t.id);
      assert(c && eligible(t, team).includes(c.agent), '能力不匹配 ' + t.id);
      if (c.needs) assert.deepEqual(c.needs, t.needs, '分配不能改变计划依赖 ' + t.id);
      return [
        t.id,
        {
          agent: c.agent,
          needs: [...t.needs],
          reason: c.reason,
          state: 'WAITING',
          attempt: 1,
          selfChecks: 0,
        },
      ];
    })
  );
  const selected = Object.fromEntries(choices.map((c) => [c.task, [c.agent]]));
  for (const { tasks: chain } of sessionOptions(plan, selected)) {
    for (const [i, key] of chain.entries()) {
      tasks[key].sessionRoot = chain[0];
      if (i) tasks[key].continueFrom = chain[i - 1];
    }
  }
  return tasks;
}
export function assignmentRows(tasks, plan) {
  return Object.entries(tasks).map(([task, { agent, needs, reason }]) => ({
    task,
    agent,
    needs: needs ?? plan?.tasks.find((t) => t.id === task)?.needs,
    reason,
  }));
}
export function ready(plan, tasks) {
  const graph = graphHints(plan);
  return plan.tasks
    .filter(
      (t) => tasks[t.id].state === 'WAITING' && t.needs.every((k) => tasks[k].state === 'PASSED')
    )
    .sort((a, b) => graph[b.id].chain - graph[a.id].chain);
}
export function verdict(input, checks, version, requireGoal = false, finalReport = false) {
  const assessment = z.strictObject({
    status: z.enum(['PASS', 'FAIL', 'UNKNOWN']),
    evidence: text,
  });
  const item = assessment.extend({ index: z.int().nonnegative() });
  const v = z
    .strictObject({
      version: text,
      ...(requireGoal ? { goal: assessment } : {}),
      ...(finalReport ? { report: z.string().trim().min(1).max(12000).optional() } : {}),
      items: z.array(item),
    })
    .parse(input);
  assert.equal(v.version, version, '验收版本过期');
  assert(
    v.items.length === checks.length && v.items.every((x, i) => x.index === i),
    '检查项未逐项覆盖'
  );
  return {
    ...v,
    result: ['FAIL', 'UNKNOWN', 'PASS'].find(
      (val) => v.goal?.status === val || v.items.some((i) => i.status === val)
    ),
  };
}
export function parseJSON(raw) {
  // Some adapters prepend diagnostics and in-progress assistant messages. Accept
  // only a complete final JSON value, never a partial prefix or embedded fragment.
  const body = raw
    .trim()
    .replace(/^(?:\x60{3}(?:json)?\s*)/i, '')
    .replace(/\s*\x60{3}$/, '');
  try {
    return JSON.parse(body);
  } catch (error) {
    const start = [...body.matchAll(/\n[ \t]*(?=[{\[])/g)].slice(-64);
    for (const m of start.reverse()) {
      try {
        return JSON.parse(body.slice(m.index).trim());
      } catch {}
    }
    throw error;
  }
}

// Only a surplus closing brace immediately after a complete array item.
// JSON.parse identifies the offending structural token outside quoted text.
// Never synthesize missing fields, infer a verdict or accept a partial answer.
export function parseVerdictJSON(text) {
  try {
    return { value: parseJSON(text), removed: 0 };
  } catch (original) {
    let body = text.trim();
    for (let n = 0; n <= 2; n++) {
      try {
        return { value: JSON.parse(body), removed: n };
      } catch (e) {
        const pos = Number(e.message.match(/position (\d+)/)?.[1]);
        if (
          n === 2 ||
          body[pos] !== '}' ||
          !/\}\s*$/.test(body.slice(0, pos)) ||
          !/^\s*(?:\]|,\s*\{)/.test(body.slice(pos + 1))
        )
          throw original;
        body = body.slice(0, pos) + body.slice(pos + 1);
      }
    }
  }
}
