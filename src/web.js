import { getUsageSummary } from './usage.js';
import { orchestrationSkill } from './controller.js';
import { readMissionCase } from './library.js';
import { totals, usageRows } from './ledger.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { openStore, err, taskView } from './store.js';
import { input, create, writeReport } from './pipeline.js';
import { Team, RoleProfiles, effectiveRoleProfiles } from './contracts.js';
import { Peer } from './acp.js';
import { verify } from './workspace.js';
const root = fileURLToPath(new URL('../', import.meta.url));
const tasks = path.resolve(
  process.env.PA_TASKS || path.join(os.homedir(), '.local/state/personal-agent')
);
const cfg = process.env.PA_CONFIG || path.join(root, 'config');
const teamFile = path.join(cfg, 'team.json');
const read = (f) => fs.readFileSync(f, 'utf8');
let team = Team.parse(JSON.parse(read(teamFile)));
const buildAgentsSummary = () =>
  Object.fromEntries(
    Object.entries(team.agents).map(([id, { enabled, slots, skills, profile }]) => [
      id,
      { enabled, slots, skills, profile },
    ])
  );
const DEFAULT_MODEL_CATALOG = {
  codex: {
    models: [
      { value: 'gpt-6.3-astra', name: '6.3 Astra', description: '最强综合能力' },
      { value: 'gpt-6.2-astra', name: '6.2 Astra', description: '上一代复杂编程与专业任务' },
      { value: 'gpt-6.2-sol', name: '6.2 Sol', description: '快速日常编码主力' },
      { value: 'gpt-6.1-terra', name: '6.1 Terra', description: '视觉理解与操作专长' },
      { value: 'gpt-6.1-sol', name: '6.1 Sol', description: '上一代日常编码' },
      { value: 'gpt-6-astra', name: '6 Astra', description: '复杂推理与架构' },
      { value: 'gpt-6-sol', name: '6 Sol', description: '经典日常编码' },
      { value: 'gpt-6-luna', name: '6 Luna', description: '快速经济档位' },
      { value: 'gpt-5.6-luna', name: '5.6 Luna', description: '轻量快速档位' },
    ],
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
      { value: 'xhigh', name: 'Xhigh' },
      { value: 'max', name: 'Max' },
      { value: 'ultra', name: 'Ultra' },
      { value: 'persistent', name: 'Persistent' },
    ],
  },
  antigravity: {
    models: [
      { value: 'gemini-helium', name: 'Gemini Helium', description: '高能力多模态推理' },
      { value: 'gemini-4-hydrogen', name: 'Gemini Hydrogen', description: '高速规划与调研' },
    ],
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
      { value: 'xhigh', name: 'Extra' },
    ],
  },
};
let modelCatalog = structuredClone(DEFAULT_MODEL_CATALOG);
async function probeCatalog() {
  const next = structuredClone(DEFAULT_MODEL_CATALOG);
  for (const [id, a] of Object.entries(team.agents)) {
    if (!a.enabled) continue;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-cat-'));
    const p = new Peer(a.command, tmp);
    try {
      await p.init();
      await p.open();
      const modelOpt = p.options.find((o) => o.id === 'model');
      const effortOpt =
        p.options.find((o) => o.id === 'thought_level') ||
        p.options.find((o) => o.id === 'reasoning_effort');
      if (modelOpt?.options?.length || effortOpt?.options?.length) {
        next[id] = {
          models: (modelOpt?.options || []).map((o) => ({
            value: o.value,
            name: o.name || o.value,
            description: o.description || '',
          })),
          efforts: (effortOpt?.options || []).map((o) => ({
            value: o.value,
            name: o.name || o.value,
          })),
        };
      }
    } catch {
      // Retain cached fallback catalog for unavailable adapters.
    } finally {
      p.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  modelCatalog = next;
  return modelCatalog;
}
/* ─────────────────────────── Provider Usage (Codex & Antigravity) ─────────────────────────── */
const CORE_SKILLS = new Set([
  'agent-orchestration',
  'deep-interview',
  'plan-code-changes',
  'plan-research-decision',
]);
const skillsDir = path.join(root, 'skills');
function parseSkillMeta(raw, fallbackId) {
  const m = String(raw || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let name = fallbackId,
    description = '';
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const nm = line.match(/^name:\s*(.+)$/);
      if (nm) name = nm[1].trim();
      const dm = line.match(/^description:\s*(.+)$/);
      if (dm) description = dm[1].trim();
    }
  }
  return { name, description };
}
function readSkillList() {
  if (!fs.existsSync(skillsDir)) return [];
  const items = [];
  for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!ent.isDirectory() || !/^[a-z0-9][a-z0-9_-]{0,48}$/.test(ent.name)) continue;
    const f = path.join(skillsDir, ent.name, 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    try {
      const content = fs.readFileSync(f, 'utf8');
      const { name, description } = parseSkillMeta(content, ent.name);
      items.push({
        id: ent.name,
        name,
        description,
        content,
        isCore: CORE_SKILLS.has(ent.name),
        path: `skills/${ent.name}/SKILL.md`,
      });
    } catch {}
  }
  return items.sort((a, b) => {
    if (a.id === 'agent-orchestration') return -1;
    if (b.id === 'agent-orchestration') return 1;
    if (a.isCore !== b.isCore) return a.isCore ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}
function saveSkillFile(rawId, content) {
  if (typeof rawId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,48}$/.test(rawId))
    fail('Skill ID 仅允许小写字母、数字、- 和 _，且以字母或数字开头');
  if (typeof content !== 'string' || !content.trim() || content.length > 40000)
    fail('Skill 内容不能为空且不超过 40000 字');
  if (rawId === 'agent-orchestration') {
    const norm = content.replace(/\r\n/g, '\n').trimStart();
    if (!norm.startsWith('---\nname: agent-orchestration\n'))
      fail('agent-orchestration 必须保留顶部 frontmatter: ---\\nname: agent-orchestration\\n');
  }
  const dir = path.join(skillsDir, rawId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = path.join(dir, 'SKILL.md');
  const tmp = `${target}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, content.replace(/\r\n/g, '\n').trimEnd() + '\n', { mode: 0o600 });
  fs.renameSync(tmp, target);
  return readSkillList();
}
function deleteSkillFile(rawId) {
  if (typeof rawId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,48}$/.test(rawId))
    fail('无效的 Skill ID');
  if (CORE_SKILLS.has(rawId)) fail('系统核心 Skill 不允许删除', 403);
  const dir = path.join(skillsDir, rawId);
  if (!fs.existsSync(dir)) fail('Skill 不存在', 404);
  fs.rmSync(dir, { recursive: true, force: true });
  return readSkillList();
}
function validateTeamSkills(rawAgents) {
  if (!rawAgents || typeof rawAgents !== 'object') fail('缺少 agents 配置');
  const next = structuredClone(team);
  for (const [aid, patch] of Object.entries(rawAgents)) {
    if (!next.agents[aid]) continue;
    if (patch.skills !== undefined) {
      if (!Array.isArray(patch.skills) || !patch.skills.length)
        fail(`智能体 ${aid} 至少需要保留一个能力标签`);
      next.agents[aid].skills = Array.from(
        new Set(patch.skills.map((x) => String(x || '').trim()).filter(Boolean))
      );
    }
    if (typeof patch.enabled === 'boolean') next.agents[aid].enabled = patch.enabled;
    if (Number.isInteger(patch.slots) && patch.slots >= 1 && patch.slots <= 16)
      next.agents[aid].slots = patch.slots;
  }
  return Team.parse(next);
}
const getMetadata = () => ({
  agents: buildAgentsSummary(),
  planner: team.roleProfiles?.planner?.agent ?? team.planner ?? 'claude',
  parallel: team.parallel,
  roleProfiles: team.roleProfiles ?? {},
  effectiveProfiles: effectiveRoleProfiles(team),
});
const readClassic = () => read(root + 'web/index.html');
const readHtml = () => read(root + 'web/studio.html');
const fonts = read(root + 'web/fonts.css');
const sample = root + 'examples/result';
const sampleEvents = read(sample + '/transcript.jsonl')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line));
const memory = orchestrationSkill();
const demo = {
  id: 'demo',
  planner: 'claude',
  controller: 'pi',
  title: '金额换算与汇总报告',
  phase: 'DONE',
  request: sampleEvents.find((e) => e.kind === 'request').data.request,
  started: sampleEvents[0].time,
  finished: sampleEvents.at(-1).time,
  events: sampleEvents,
  plan: sampleEvents.find((e) => ['plan_approved', 'plan_refined'].includes(e.kind)).data.plan,
  tasks: {},
  memory,
};
const files = {};
for (const { task, agent, reason } of sampleEvents.find((e) => e.kind === 'assignment').data) {
  const manifest = sampleEvents.findLast((e) => e.kind === 'candidate' && e.target === task).data;
  demo.tasks[task] = { agent, reason, manifest, state: 'PASSED', attempt: manifest.attempt };
  verify(sample, manifest);
  files[task] = manifest.files.map((f) =>
    read(path.join(sample, 'artifacts', task, manifest.version, f.name))
  );
}
const live = process.argv.includes('--live');
if (process.argv[2] === '--export') {
  const licenses = ['inter', 'noto-sans-sc']
    .map((f) => read(root + 'web/fonts/' + f + '-LICENSE.txt'))
    .join('\n');
  const inline =
    '/*\n' +
    licenses +
    '*/\n' +
    fonts.replace(
      /url\(\/fonts\/([^)]+)\)/g,
      (_, file) =>
        'url(data:font/woff2;base64,' +
        fs.readFileSync(root + 'web/fonts/' + file).toString('base64') +
        ')'
    );
  const data = JSON.stringify({ demo, files, ...getMetadata() }).replaceAll('<', '\\u003c');
  fs.writeFileSync(
    process.argv[3],
    readHtml()
      .replace('<link rel="manifest" href="/manifest.webmanifest" />', '')
      .replace(
        '/mark.svg',
        'data:image/svg+xml;base64,' + fs.readFileSync(root + 'web/mark.svg').toString('base64')
      )
      .replace(
        '<link rel="stylesheet" href="/studio.css" />',
        () => '<style>' + inline + read(root + 'web/studio.css') + '</style>'
      )
      .replace(
        '<script src="/studio.js"></script>',
        () =>
          '<script>window.preview=' +
          data +
          '</script><script>' +
          read(root + 'web/studio.js') +
          '</script>'
      )
  );
  process.exit(0);
}
const port = Number(process.env.PA_PORT || 3000);
process.umask(0o077);
const fail = (msg, code = 400) => {
  throw Object.assign(new Error(msg), { status: code });
};
function check(id) {
  if (!/^[a-zA-Z0-9_-]{1,70}$/.test(id) || id === 'demo') fail('任务不存在', 404);
  const dir = path.join(tasks, id),
    file = path.join(dir, 'state.sqlite');
  if (!fs.existsSync(file) || !fs.lstatSync(dir).isDirectory() || !fs.lstatSync(file).isFile())
    fail('任务不存在', 404);
  return dir;
}
function load(id, full = true, mobile = false, cursor = null) {
  if (id === 'demo') return demo;
  const db = new DatabaseSync(path.join(check(id), 'state.sqlite'), { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=2000; BEGIN');
    const m = JSON.parse(db.prepare('SELECT body FROM mission').get().body);
    const { phase, paused, request, started, finished, deadline, error } = m;
    const summary = {
      id,
      title: request.split('\n')[0].slice(0, 72),
      request,
      questionCount:
        (m.autonomous ? 0 : Object.values(m.tasks).filter((t) => !!t.question).length) +
        Number(m.phase === 'CLARIFY'),
      completed: Object.values(m.tasks).filter((t) => t.state === 'PASSED').length,
      total: m.plan?.tasks.length ?? 0,
      phase,
      paused,
      started,
      finished,
      deadline,
      quotaWait: m.quotaWait,
      error,
    };
    if (!full) return summary;
    const displayed = taskView(db, m.tasks);
    if (mobile && cursor && phase !== 'DONE') {
      const last = db.prepare('SELECT max(id) AS id FROM events').get().id;
      const state = !m.scope || !m.autoMemory ? 'off' : 'waiting';
      if (cursor === [last, phase, state, paused].join('.')) return null;
    }
    // Keep recent dialogue available even if several hundred tool updates
    // arrived while the phone was in the background.
    const events = db
      .prepare(
        mobile
          ? `SELECT * FROM events WHERE id IN (
        SELECT id FROM (SELECT id FROM events ORDER BY id DESC LIMIT 500)
        UNION SELECT id FROM (SELECT id FROM events WHERE kind IN
          ('user_message','assistant_reply','control','planner_question','worker_question','control_rejected','assignment')
          ORDER BY id DESC LIMIT 100)
      ) ORDER BY id DESC`
          : 'SELECT * FROM events ORDER BY id DESC LIMIT 500'
      )
      .all()
      .reverse()
      .map((e) => ({ ...e, data: JSON.parse(e.data) }));
    let experience;
    const archive = events.findLast((e) =>
      ['memory_saved', 'memory_failed', 'memory_skipped'].includes(e.kind)
    );
    let memoryStatus =
      !m.scope || !m.autoMemory
        ? 'off'
        : phase !== 'DONE'
          ? 'waiting'
          : (archive?.kind ?? 'saving');
    if (m.scope && phase === 'DONE') {
      try {
        experience = readMissionCase(m);
        if (experience) memoryStatus = 'memory_saved';
        else if (memoryStatus === 'memory_saved') memoryStatus = 'missing';
        else if (memoryStatus === 'saving' && Date.now() - m.finished > 120000)
          memoryStatus = 'interrupted';
      } catch {
        memoryStatus = 'invalid';
      }
    }
    return {
      ...summary,
      experience,
      memoryStatus,
      indexStatus: events.findLast((e) =>
        ['memory_index_started', 'memory_index_pending', 'memory_index_ready'].includes(e.kind)
      )?.kind,
      tasks: m.autonomous
        ? Object.fromEntries(
            Object.entries(displayed).map(([id, { question, ...other }]) => [id, other])
          )
        : displayed,
      autonomous: m.autonomous,
      tokenUsage: totals(usageRows(db)),
      retry:
        m.phase === 'BLOCKED'
          ? m.plan && !Object.keys(m.tasks).length
            ? { kind: 'retry-assignment' }
            : (() => {
                const j = [
                  m.current,
                  ...Object.values(m.tasks)
                    .filter((t) => t.state === 'BLOCKED')
                    .map((t) => t.job),
                ].find(
                  (i) =>
                    i &&
                    db
                      .prepare(
                        "SELECT 1 FROM jobs WHERE id=? AND status='FAILED' AND answer IS NULL"
                      )
                      .get(i)
                );
                return j ? { kind: 'retry-setup', task: String(j) } : undefined;
              })()
          : undefined,
      plan: m.plan,
      memory: m.orchestrationSkill ?? m.memory,
      controller: m.controller ?? 'pi',
      planner: m.planner,
      roleProfiles: m.team ? effectiveRoleProfiles(m.team) : undefined,
      revision: m.revision,
      diagnosis: m.diagnosis,
      findings: m.apb?.critique?.findings,
      stage: phase === 'PLAN' && m.apb?.critique ? 'refine' : null,
      jobs: db
        .prepare(
          "SELECT id,role,agent,target,status,json_extract(body,'$.stage') stage FROM jobs ORDER BY id"
        )
        .all(),
      events,
      plannerQuestion: phase === 'CLARIFY' ? m.interview?.pending : undefined,
    };
  } finally {
    db.close();
  }
}
// Small snapshots for mobile clients. Never copy adapter prompts, raw tool
// results, private session ids or execution evidence into the conversation.
function thread(id, cursor) {
  const m = load(id, true, true, cursor);
  if (!m) return { cursor };
  const stamp = [m.events.at(-1)?.id, m.phase, m.memoryStatus, m.paused].join('.');
  if (cursor === stamp) return { cursor: stamp };
  const allowed = new Set([
    'state',
    'request',
    'progress',
    'plan_diagnosis',
    'plan_refined',
    'plan_approved',
    'assignment',
    'worker_question',
    'worker_answer',
    'needs_attention',
    'worker_routed',
    'permission_resume',
    'self_checked',
    'verifier_format_retry',
    'verifier_format_normalized',
    'worker_session_reuse',
    'verification_started',
    'verifier_repair_started',
    'verifier_repaired',
    'verifier_coverage_retry',
    'assistant_reply',
    'user_message',
    'memory_recall',
    'memory_saved',
    'memory_skipped',
    'memory_failed',
    'control',
    'control_rejected',
    'diagnosed',
    'resolution',
    'review_retried',
    'worker_migrated',
    'steering',
    'quota_wait',
    'quota_resumed',
    'recovery_prepared',
    'inputs_invalidated',
    'deferred',
    'assignment_fallback',
    'planner_question',
    'planner_answer',
    'service_restart',
    'controller_recovered',
    'delivery_unknown',
    'exception',
    'tool_call',
    'tool_call_update',
    'session',
    'verdict',
    'candidate',
    'queued',
    'turn_end',
    'controller_turn',
  ]);
  const events = m.events
    .filter((e) => allowed.has(e.kind) && !(m.autonomous && e.kind === 'worker_question'))
    .map(({ id, kind, target, time, data: d }) => {
      let data = {};
      for (const key of [
        'job',
        'role',
        'agent',
        'status',
        'action',
        'reason',
        'result',
        'kind',
        'stage',
        'phase',
        'error',
        'question',
        'version',
        'title',
        'text',
      ]) {
        const v = d?.[key];
        if (['string', 'number'].includes(typeof v))
          data[key] = typeof v === 'string' ? v.slice(0, key === 'text' ? 12000 : 800) : v;
      }
      if (
        ![
          'assistant_reply',
          'user_message',
          'control',
          'worker_answer',
          'planner_answer',
          'progress',
        ].includes(kind)
      )
        delete data.text;
      if (kind === 'queued') data.stage = d.body?.stage;
      if (kind === 'tool_call' && typeof data.title === 'string')
        data.title = data.title.split('\n')[0].slice(0, 120);
      if (kind === 'memory_recall') data.count = d.ids?.length;
      if (kind === 'session') data.model = d.profile?.model;
      if (kind === 'controller_session' || kind === 'controller_turn')
        data.model = d.profile?.model;
      if (kind === 'control' && d.kind === 'answer') {
        try {
          data.text = JSON.parse(d.text).message;
        } catch {
          delete data.text;
        }
      }
      return { id, kind, target, time, data };
    });
  const tasks = Object.fromEntries(
    Object.entries(m.tasks).map(([id, t]) => [
      id,
      {
        state: t.state,
        agent: t.agent,
        reason: t.reason,
        needs: t.needs,
        attempt: t.attempt,
        continueFrom: t.continueFrom,
        blocker: t.blocker,
        diagnosis: t.diagnosis,
        question: t.question && { job: t.question.job, question: t.question.question },
        summary: t.handoff?.summary,
        review: t.review,
        files: t.state === 'PASSED' ? t.manifest?.files : [],
      },
    ])
  );
  const question = m.plannerQuestion;
  return {
    cursor: stamp,
    mission: {
      ...m,
      tasks,
      events,
      experience: undefined,
      memory: undefined,
      plannerQuestion: question && { job: question.job, question: question.question },
      diagnosis: m.diagnosis && { reason: m.diagnosis.reason },
    },
  };
}
function listing() {
  const rows = [];
  if (fs.existsSync(tasks))
    for (const ent of fs.readdirSync(tasks, { withFileTypes: true })) {
      if (ent.isDirectory() && ent.name !== 'demo')
        try {
          rows.push(load(ent.name, false));
        } catch {}
    }
  return rows.sort((a, b) => b.started - a.started);
}
function validateRoleProfilesOverride(rawRoles, rawPlanner) {
  const next = structuredClone(team);
  if (rawPlanner !== undefined) {
    if (!['codex', 'claude', 'antigravity'].includes(rawPlanner)) fail('无效的规划者');
    if (!next.agents[rawPlanner]?.enabled) fail(`规划者 ${rawPlanner} 未启用`);
    next.planner = rawPlanner;
  }
  if (rawRoles !== undefined) {
    const parsed = RoleProfiles.parse(rawRoles);
    const pAgent = parsed.planner?.agent ?? next.planner ?? 'claude';
    if (!next.agents[pAgent]?.enabled) fail(`规划者 ${pAgent} 未启用`);
    if (parsed.planner?.agent) next.planner = parsed.planner.agent;
    if (parsed.worker) {
      for (const aid of Object.keys(parsed.worker)) {
        if (!next.agents[aid]?.enabled) fail(`执行者 ${aid} 未启用`);
      }
    }
    next.roleProfiles = parsed;
  }
  return Team.parse(next);
}
function launch(request, requestId, roleProfiles, plannerOverride) {
  if (!live) fail('启用真实执行需使用 ./pa web --live', 403);
  if (typeof request !== 'string' || !request.trim() || request.length > 12000)
    fail('请填写任务，最多 12000 字');
  if (
    requestId !== undefined &&
    (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId))
  )
    fail('无效的请求编号');
  const id = 'run-' + (requestId ?? randomUUID().slice(0, 12));
  if (requestId && fs.existsSync(path.join(tasks, id, 'state.sqlite'))) {
    const previous = load(id, false);
    if (previous.request !== request.trim()) fail('请求编号已被占用', 409);
    return { id };
  }
  const missionTeam =
    roleProfiles !== undefined || plannerOverride !== undefined
      ? validateRoleProfilesOverride(roleProfiles, plannerOverride)
      : team;
  const dir = path.join(tasks, id);
  if (Buffer.byteLength(dir + '/controller.sock') >= 106) fail('请缩短 PA_TASKS 目录路径');
  const s = openStore(dir);
  try {
    create(s, {
      request: request.trim(),
      web: true,
      team: missionTeam,
      planner: missionTeam.roleProfiles?.planner?.agent ?? missionTeam.planner ?? 'claude',
      seconds: Number(process.env.PA_SECONDS || 28800),
    });
    writeReport(s);
  } finally {
    s.db.close();
  }
  launchHost(dir);
  return { id };
}
function launchHost(dir) {
  const fd = fs.openSync(
    path.join(dir, 'service.log'),
    fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW,
    0o600
  );
  try {
    spawn('flock', ['--nonblock', '--no-fork', dir, process.execPath, root + 'src/host.js', dir], {
      detached: true,
      stdio: ['ignore', fd, fd],
      cwd: root,
    })
      .on('error', (e) => console.error(err(e)))
      .unref();
  } finally {
    fs.closeSync(fd);
  }
}
function resumeWebJobs() {
  if (!live || !process.argv.includes('--recover') || !fs.existsSync(tasks)) return;
  for (const entry of fs.readdirSync(tasks, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^run-(?:[a-f0-9]{8}-[a-f0-9]{3}|[a-f0-9]{32})$/.test(entry.name))
      continue;
    try {
      const dir = check(entry.name);
      const db = new DatabaseSync(path.join(dir, 'state.sqlite'), { readOnly: true });
      const get = (sql) => db.prepare(sql).get();
      try {
        db.exec('PRAGMA busy_timeout=2000; BEGIN');
        const m = JSON.parse(get('SELECT body FROM mission')?.body ?? 'null');
        if (
          !m?.web ||
          m.controller !== 'codex' ||
          m.mode !== 'live' ||
          ['EXPIRED', 'CANCELLED', 'INCOMPLETE'].includes(m.phase)
        )
          continue;
        if (
          m.phase === 'DONE' &&
          (!m.autoMemory ||
            (get(
              "SELECT id FROM events WHERE kind IN ('memory_saved','memory_skipped','memory_failed') LIMIT 1"
            ) &&
              !(
                m.deadline > Date.now() &&
                get(
                  "SELECT kind FROM events WHERE kind IN ('memory_index_started','memory_index_pending','memory_index_ready') ORDER BY id DESC LIMIT 1"
                )?.kind === 'memory_index_started'
              )))
        )
          continue;
        // A host that exhausted its restart budget must not start another
        // crash loop or spend quota merely because the web service restarted.
        if (
          m.phase === 'BLOCKED' &&
          !get('SELECT 1 FROM inbox LIMIT 1') &&
          get(
            "SELECT 1 FROM events WHERE kind='needs_attention' AND json_extract(data,'$.role') IN ('serve','manager') AND id>(SELECT coalesce(max(id),0) FROM events WHERE kind='controller_recovered') LIMIT 1"
          )
        )
          continue;
        // Only auto-restart a trusted local configuration. A moved or edited
        // mission needs an explicit 'pa up' from the operator.
        if (
          !Object.entries(m.team.agents).every(
            ([id, a]) =>
              !a.enabled ||
              (team.agents[id]?.enabled &&
                JSON.stringify(a.command) === JSON.stringify(team.agents[id].command))
          )
        )
          continue;
        launchHost(dir);
      } finally {
        db.close();
      }
    } catch (e) {
      console.error('跳过恢复', entry.name, err(e));
    }
  }
}
http
  .createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const send = (data, mime = 'application/json') => {
      res.setHeader('Content-Type', mime + '; charset=utf-8');
      res.end(mime === 'application/json' ? JSON.stringify(data) : data);
    };
    try {
      const host = req.headers.host;
      if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host)) fail('仅限本机', 403);
      const url = new URL(req.url, 'http://' + host),
        q = url.searchParams,
        id = q.get('id');
      if (req.method === 'GET') {
        if (url.pathname === '/') return send(readHtml(), 'text/html');
        if (/^\/vendor\/(agent-mascot|three\.module\.min)\.js$/.test(url.pathname))
          return send(read(root + 'web' + url.pathname), 'text/javascript');
        if (url.pathname === '/classic') return send(readClassic(), 'text/html');
        if (url.pathname === '/studio.js')
          return send(read(root + 'web/studio.js'), 'text/javascript');
        if (url.pathname === '/studio.css')
          return send(fonts + read(root + 'web/studio.css'), 'text/css');
        if (url.pathname === '/mark.svg') return send(read(root + 'web/mark.svg'), 'image/svg+xml');
        if (url.pathname === '/manifest.webmanifest')
          return send(read(root + 'web/manifest.webmanifest'), 'application/manifest+json');
        if (url.pathname === '/api/thread') {
          return send(thread(id, q.get('cursor')));
        }
        if (url.pathname === '/style.css')
          return send(fonts + read(root + 'web/style.css'), 'text/css');
        if (/^\/fonts\/[a-z0-9-]+\.woff2$/.test(url.pathname)) {
          res.setHeader('Cache-Control', 'private,max-age=86400');
          res.setHeader('Content-Type', 'font/woff2');
          return res.end(fs.readFileSync(root + 'web' + url.pathname));
        }
        if (url.pathname === '/app.js') return send(read(root + 'web/app.js'), 'text/javascript');
        if (url.pathname === '/api/list')
          return send({
            rows: listing().map(({ request, ...row }) => row),
            live,
            ...getMetadata(),
          });
        if (url.pathname === '/api/usage') {
          const data = await getUsageSummary(q.get('refresh') === '1');
          if (id && id !== 'demo') {
            const db = new DatabaseSync(path.join(check(id), 'state.sqlite'), { readOnly: true });
            try {
              data.perTask = totals(usageRows(db));
              for (const a of ['codex', 'antigravity']) {
                const rows = data.perTask.filter((r) => r.agent === a);
                data[a] = {
                  ...data[a],
                  totalTokens: rows.some((r) => r.total != null)
                    ? rows.reduce((sum, r) => sum + (r.total ?? 0), 0)
                    : null,
                  missingTurns: rows.reduce((sum, r) => sum + r.missing, 0),
                };
              }
              data.mission = id;
            } finally {
              db.close();
            }
          }
          return send(data);
        }
        if (url.pathname === '/api/models') {
          if (q.get('refresh') === '1') await probeCatalog();
          return send({
            catalog: modelCatalog,
            ...getMetadata(),
            live,
          });
        }
        if (url.pathname === '/api/skills') {
          const all = readSkillList();
          if (id) {
            const one = all.find((x) => x.id === id);
            if (!one) fail('Skill 不存在', 404);
            return send({ skill: one, live });
          }
          return send({ skills: all, agents: buildAgentsSummary(), live });
        }
        if (url.pathname === '/api/experience') {
          const { memory, memoryStatus, experience, indexStatus } = load(id);
          return send({ memory, memoryStatus, experience, indexStatus });
        }
        if (url.pathname === '/api/task') return send(load(id));
        if (url.pathname === '/api/file') {
          const m = load(id),
            task = q.get('task'),
            n = q.get('n');
          const r = m.tasks[task],
            f = r?.manifest?.files?.[n];
          if (r?.state !== 'PASSED' || !f?.name || !/^\d+$/.test(n)) fail('没有已验收文件', 404);
          const base = id === 'demo' ? sample : check(id);
          verify(base, r.manifest);
          const data = fs.readFileSync(
            path.join(base, 'artifacts', task, r.manifest.version, f.name)
          );
          if (createHash('sha256').update(data).digest('hex') !== f.sha256) fail('文件版本已变动');
          if (q.has('download')) {
            res.setHeader(
              'Content-Disposition',
              "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(f.name))
            );
            res.setHeader('Content-Type', 'application/octet-stream');
            return res.end(data);
          }
          if (data.length > 250000 || data.includes(0))
            return send({ text: '此文件请下载后查看。' });
          return send({ text: data.toString() });
        }
      }
      if (req.method === 'POST') {
        if (
          req.headers.origin !== 'http://' + host ||
          req.headers['content-type'] !== 'application/json' ||
          (req.headers['x-pi-ui'] !== '1' && req.headers['x-pa-ui'] !== '1')
        )
          fail('请求来源错误', 403);
        let raw = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 50000) fail('内容过长');
        }
        const body = JSON.parse(raw);
        if (url.pathname === '/api/models') {
          if (!live) fail('只读模式无法修改默认模型配置', 403);
          const next = validateRoleProfilesOverride(body.roleProfiles, body.planner);
          const tmpFile = `${teamFile}.tmp.${process.pid}`;
          fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
          fs.renameSync(tmpFile, teamFile);
          team = next;
          return send({ ok: true, catalog: modelCatalog, ...getMetadata(), live });
        }
        if (url.pathname === '/api/skills') {
          if (!live) fail('只读模式无法修改 Skill', 403);
          const updated =
            body.action === 'delete'
              ? deleteSkillFile(body.id)
              : saveSkillFile(body.id, body.content);
          return send({ ok: true, skills: updated, agents: buildAgentsSummary(), live });
        }
        if (url.pathname === '/api/team-skills') {
          if (!live) fail('只读模式无法修改智能体能力标签', 403);
          const next = validateTeamSkills(body.agents);
          const tmpFile = `${teamFile}.tmp.${process.pid}`;
          fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
          fs.renameSync(tmpFile, teamFile);
          team = next;
          return send({ ok: true, skills: readSkillList(), agents: buildAgentsSummary(), live });
        }
        if (url.pathname === '/api/new')
          return send(launch(body.request, body.requestId, body.roleProfiles, body.planner));
        if (url.pathname === '/api/action') {
          if (!live) fail('只读模式', 403);
          if (
            ![
              'pause',
              'resume',
              'cancel',
              'message',
              'clarify',
              'chat',
              'answer',
              'retry-assignment',
              'retry-setup',
            ].includes(body.kind)
          )
            fail('操作不可用');
          const s = openStore(check(id));
          try {
            const m = s.state();
            const receipt = body.requestId;
            let signature;
            if (receipt !== undefined) {
              if (typeof receipt !== 'string' || !/^[a-f0-9]{32}$/.test(receipt))
                fail('请求编号错误');
              signature = createHash('sha256').update(JSON.stringify(body)).digest('hex');
              s.db.exec(
                'CREATE TABLE IF NOT EXISTS mobile_receipts(id TEXT PRIMARY KEY,digest TEXT)'
              );
              const prior = s.get('SELECT digest FROM mobile_receipts WHERE id=?', receipt);
              if (prior) {
                if (prior.digest !== signature) fail('请求编号重复', 409);
                return send({ queued: true });
              }
            }
            function enqueue(...args) {
              s.atomic(() => {
                if (receipt) s.run('INSERT INTO mobile_receipts VALUES(?,?)', receipt, signature);
                input(s, ...args);
              });
            }
            if (['DONE', 'CANCELLED', 'EXPIRED', 'INCOMPLETE'].includes(m.phase))
              fail('该任务已结束');
            if (
              ['message', 'chat', 'answer'].includes(body.kind) &&
              (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 5000)
            )
              fail('请输入有效消息');
            if (body.kind === 'retry-assignment' || body.kind === 'retry-setup') {
              if (m.phase !== 'BLOCKED' || m.paused || m.deadline <= Date.now())
                fail('当前任务不可重试');
              if (body.kind === 'retry-assignment') {
                if (!m.plan || Object.keys(m.tasks).length) fail('分配未阻塞');
                enqueue(body.kind);
                return send({ queued: true });
              }
              const id = Number(body.task);
              if (
                !Number.isSafeInteger(id) ||
                !s.get(
                  "SELECT 1 FROM jobs WHERE id=? AND status='FAILED' AND answer IS NULL",
                  id
                ) ||
                !(
                  id === m.current ||
                  Object.values(m.tasks).some((r) => r.state === 'BLOCKED' && r.job === id)
                )
              )
                fail('只可重试当前未投递的连接失败');
              enqueue(body.kind, String(id));
              return send({ queued: true });
            }
            if (body.kind === 'answer') {
              if (m.autonomous) fail('执行期由主控处理');
              const r = m.tasks[body.task];
              if (!r?.question || r.state !== 'BLOCKED' || r.question.job !== body.job)
                fail('问题已过期');
              enqueue('answer', body.task, JSON.stringify({ job: body.job, message: body.text }));
              return send({ queued: true });
            }
            if (
              body.kind === 'message' &&
              (!body.text?.trim() ||
                body.text.length > 5000 ||
                m.tasks[body.task]?.state !== 'RUNNING')
            )
              fail('请向运行中的子任务发送消息');
            if (
              body.kind === 'clarify' &&
              (m.phase !== 'CLARIFY' ||
                String(m.interview?.pending?.job) !== body.task ||
                typeof body.text !== 'string' ||
                !body.text.trim() ||
                body.text.length > 5000)
            )
              fail('问题已过期或回答无效');
            enqueue(body.kind, body.task || '', body.text || '');
            return send({ queued: true });
          } finally {
            s.db.close();
          }
        }
      }
      fail('未找到资源', 404);
    } catch (e) {
      res.statusCode = e.status || 500;
      send({ error: err(e) });
    }
  })
  .listen(port, '127.0.0.1', () => {
    resumeWebJobs();
    console.log('Personal Agent http://127.0.0.1:' + port, live ? '可执行' : '只读');
  });
