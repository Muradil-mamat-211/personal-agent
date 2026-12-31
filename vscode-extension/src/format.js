'use strict';

const AGENT_NAMES = {
  codex: 'Codex',
  claude: 'Claude Code',
  antigravity: 'Antigravity',
  pi: 'Pi',
  main: '主控台',
};

const STATE_LABELS = {
  DONE: '已完成',
  PASSED: '已通过',
  PLAN: '规划中',
  ASSIGN: '分配中',
  CRITIC: '审查中',
  WORK: '执行中',
  WAITING: '等待中',
  RUNNING: '执行中',
  VERIFYING: '验收中',
  BLOCKED: '需处理',
  CLARIFY: '待回答',
  UNKNOWN: '待确认',
  CANCELLED: '已取消',
  EXPIRED: '已超时',
  PAUSE: '已暂停',
  REVISE: '修订中',
  PENDING: '待派发',
};

const ENDED_PHASES = new Set(['DONE', 'CANCELLED', 'EXPIRED']);

const MEMORY_LABELS = {
  memory_saved: '已归档到经验库',
  memory_skipped: '未生成新经验',
  memory_failed: '经验归档失败',
  saving: '正在归档…',
  waiting: '任务完成后归档',
  missing: '未找到对应经验记录',
  interrupted: '归档过程已中断',
  invalid: '经验记录读取异常',
  off: '未开启自动经验库',
};

function agentName(id) {
  return AGENT_NAMES[id] || id || '主控';
}

function isEnded(phase) {
  return ENDED_PHASES.has(phase);
}

function effectiveState(item) {
  if (!item) return 'UNKNOWN';
  if (item.paused && !isEnded(item.phase)) return 'PAUSE';
  if (item.stage === 'refine' && item.phase === 'PLAN') return 'REVISE';
  const hasQuestion =
    Number(item.questionCount || 0) > 0 ||
    Boolean(item.plannerQuestion) ||
    Object.values(item.tasks || {}).some((t) => Boolean(t && t.question));
  if (hasQuestion && !isEnded(item.phase)) return 'CLARIFY';
  if (
    item.phase === 'WORK' &&
    Object.values(item.tasks || {}).some((t) => t && t.state === 'VERIFYING')
  ) {
    return 'VERIFYING';
  }
  return item.phase || item.state || 'WAITING';
}

function stateLabel(code) {
  return STATE_LABELS[code] || code || '未知';
}

function stateTone(code) {
  if (code === 'DONE' || code === 'PASSED') return 'good';
  if (code === 'CANCELLED' || code === 'EXPIRED') return 'bad';
  if (code === 'BLOCKED' || code === 'CLARIFY' || code === 'UNKNOWN') return 'warn';
  if (code === 'PAUSE' || code === 'WAITING' || code === 'PENDING') return 'dim';
  return 'blue';
}

function memoryLabel(status) {
  return MEMORY_LABELS[status] || status || '未知';
}

function shortTitle(value, max = 38) {
  const first = String(value || '未命名任务')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/[。\n！？]/)[0]
    .trim();
  const text = first || String(value || '未命名任务').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} 秒`;
  if (sec < 3600) return `${Math.floor(sec / 60)} 分 ${String(sec % 60).padStart(2, '0')} 秒`;
  return `${Math.floor(sec / 3600)} 小时 ${Math.floor((sec % 3600) / 60)} 分`;
}

function formatClock(ms, withDate = false) {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      ...(withDate ? { month: 'numeric', day: 'numeric' } : {}),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(ms);
  } catch {
    return new Date(ms).toISOString().slice(11, 16);
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function collectQuestions(mission) {
  if (!mission || isEnded(mission.phase)) return [];
  const items = [];
  if (mission.plannerQuestion && mission.plannerQuestion.job !== undefined) {
    items.push({
      kind: 'clarify',
      target: String(mission.plannerQuestion.job),
      job: mission.plannerQuestion.job,
      agent: mission.planner || 'antigravity',
      question: mission.plannerQuestion.question || '需要补充信息以继续规划。',
      label: '规划阶段待回答',
    });
  }
  for (const [taskId, task] of Object.entries(mission.tasks || {})) {
    if (task && task.question && task.question.job !== undefined) {
      items.push({
        kind: 'answer',
        target: taskId,
        job: task.question.job,
        agent: task.agent || 'main',
        question: task.question.question || '子任务等待补充说明。',
        label: `子任务 ${taskId} 提问`,
      });
    }
  }
  return items;
}

function collectArtifacts(mission) {
  if (!mission || !mission.tasks) return [];
  const finalTask = mission.plan?.final;
  const rows = [];
  for (const [taskId, task] of Object.entries(mission.tasks)) {
    if (task?.state !== 'PASSED') continue;
    const files = task.manifest?.files || task.files || [];
    files.forEach((file, index) => {
      if (!file || !file.name) return;
      rows.push({
        missionId: mission.id,
        taskId,
        index,
        name: file.name,
        sha256: file.sha256 || '',
        isFinal: taskId === finalTask,
        attempt: task.attempt || 1,
        agent: task.agent || '',
      });
    });
  }
  return rows.sort((a, b) => Number(b.isFinal) - Number(a.isFinal));
}

function missionProgress(mission) {
  if (!mission) return { completed: 0, total: 0, percent: 0 };
  const taskEntries = Object.values(mission.tasks || {});
  const total =
    Number(mission.total) ||
    Number(mission.plan?.tasks?.length) ||
    taskEntries.length ||
    0;
  const completed =
    mission.completed !== undefined && mission.tasks === undefined
      ? Number(mission.completed)
      : taskEntries.length
        ? taskEntries.filter((t) => t?.state === 'PASSED').length
        : Number(mission.completed || 0);
  if (mission.phase === 'DONE' && total === 0) {
    return { completed: 1, total: 1, percent: 100 };
  }
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  return { completed, total, percent };
}

/**
 * Compute deterministic layered DAG coordinates for a mission plan.
 * Safe against cycles and missing dependency references.
 */
function computeDagLayout(mission) {
  const planTasks = Array.isArray(mission?.plan?.tasks) ? mission.plan.tasks : [];
  if (!planTasks.length) return { nodes: [], edges: [], width: 0, height: 0 };

  const taskMap = new Map(planTasks.map((t) => [t.id, t]));
  const depthMemo = new Map();
  const visiting = new Set();

  function getDepth(id) {
    if (depthMemo.has(id)) return depthMemo.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const task = taskMap.get(id);
    const deps = Array.isArray(task?.needs) ? task.needs.filter((d) => taskMap.has(d)) : [];
    const depth = deps.length ? 1 + Math.max(...deps.map((d) => getDepth(d))) : 0;
    visiting.delete(id);
    depthMemo.set(id, depth);
    return depth;
  }

  const layers = [];
  for (const t of planTasks) {
    const d = getDepth(t.id);
    if (!layers[d]) layers[d] = [];
    layers[d].push(t);
  }

  const nodeW = 200;
  const nodeH = 74;
  const colGap = 62;
  const rowGap = 24;
  const padX = 24;
  const padY = 24;
  const maxRows = Math.max(...layers.map((l) => l.length));
  const totalH = padY * 2 + maxRows * nodeH + Math.max(0, maxRows - 1) * rowGap;
  const totalW = padX * 2 + layers.length * nodeW + Math.max(0, layers.length - 1) * colGap;

  const nodes = [];
  const nodePos = new Map();
  layers.forEach((layer, col) => {
    const layerH = layer.length * nodeH + Math.max(0, layer.length - 1) * rowGap;
    const startY = Math.round((totalH - layerH) / 2);
    const x = padX + col * (nodeW + colGap);
    layer.forEach((task, row) => {
      const y = startY + row * (nodeH + rowGap);
      const runtime = mission?.tasks?.[task.id] || {};
      const node = {
        id: task.id,
        x,
        y,
        width: nodeW,
        height: nodeH,
        layer: col,
        agent: runtime.agent || '',
        state: runtime.state || 'PENDING',
        attempt: runtime.attempt || 0,
        isFinal: task.id === mission?.plan?.final,
        requires: Array.isArray(task.requires) ? task.requires : [],
        needs: Array.isArray(task.needs) ? task.needs : [],
        outputs: Array.isArray(task.outputs) ? task.outputs : [],
        hasQuestion: Boolean(runtime.question),
      };
      nodes.push(node);
      nodePos.set(task.id, node);
    });
  });

  const edges = [];
  for (const t of planTasks) {
    const to = nodePos.get(t.id);
    if (!to) continue;
    for (const dep of Array.isArray(t.needs) ? t.needs : []) {
      const from = nodePos.get(dep);
      if (!from) continue;
      edges.push({
        from: dep,
        to: t.id,
        x1: from.x + from.width,
        y1: from.y + Math.round(from.height / 2),
        x2: to.x,
        y2: to.y + Math.round(to.height / 2),
      });
    }
  }

  return { nodes, edges, width: totalW, height: totalH };
}

function formatSelectionSnippet(info, includeContext = true) {
  if (!info || !info.text) return '';
  const body = String(info.text).trim();
  if (!body) return '';
  if (!includeContext) return body;
  const parts = [];
  if (info.relativePath || info.filePath) {
    const loc = info.relativePath || info.filePath;
    const range =
      info.startLine && info.endLine
        ? info.startLine === info.endLine
          ? `L${info.startLine}`
          : `L${info.startLine}-L${info.endLine}`
        : '';
    parts.push(`参考文件：\`${loc}${range ? `#${range}` : ''}\``);
  }
  const lang = info.languageId || '';
  parts.push(`\`\`\`${lang}\n${body}\n\`\`\``);
  return parts.join('\n');
}

function buildMissionSummaryReport(mission) {
  if (!mission) return '';
  const lines = [];
  lines.push(`# ${shortTitle(mission.title || mission.request, 60)}`);
  lines.push('');
  const st = effectiveState(mission);
  lines.push(`- **任务编号**：\`${mission.id}\``);
  lines.push(`- **当前状态**：${stateLabel(st)}${mission.paused ? '（已暂停）' : ''}`);
  lines.push(`- **规划者 / 主控**：${agentName(mission.planner)} / ${agentName(mission.controller || 'pi')}`);
  lines.push(`- **开始时间**：${formatClock(mission.started, true)}`);
  if (mission.finished) {
    lines.push(`- **结束时间**：${formatClock(mission.finished, true)}`);
    lines.push(`- **总耗时**：${formatDuration(mission.finished - mission.started)}`);
  }
  lines.push('');
  lines.push('## 原始需求');
  lines.push('');
  lines.push(mission.request || '');
  lines.push('');
  if (mission.error) {
    lines.push('## 错误与异常');
    lines.push('');
    lines.push(`> ${mission.error}`);
    lines.push('');
  }
  if (mission.plan) {
    lines.push('## 计划目标与约束');
    lines.push('');
    if (mission.plan.goal) lines.push(mission.plan.goal);
    if (Array.isArray(mission.plan.constraints) && mission.plan.constraints.length) {
      lines.push('');
      for (const c of mission.plan.constraints) lines.push(`- ${c}`);
    }
    lines.push('');
    lines.push('## 子任务与验收');
    lines.push('');
    for (const t of mission.plan.tasks || []) {
      const rt = mission.tasks?.[t.id] || {};
      const badge = t.id === mission.plan.final ? '（最终交付）' : '';
      lines.push(`### ${t.id}${badge} · ${stateLabel(rt.state || 'PENDING')} · ${agentName(rt.agent)}`);
      lines.push('');
      if (t.work) lines.push(t.work);
      if (rt.reason) lines.push(`\n- **分配理由**：${rt.reason}`);
      if (rt.blocker) lines.push(`- **阻塞原因**：${rt.blocker}`);
      if (rt.handoff?.summary) lines.push(`- **交接摘要**：${rt.handoff.summary}`);
      lines.push('');
    }
  }
  const verdictEvent = [...(mission.events || [])]
    .reverse()
    .find((e) => e.kind === 'verdict' && e.data?.report);
  if (verdictEvent?.data?.report) {
    lines.push('## 验收汇报');
    lines.push('');
    lines.push(String(verdictEvent.data.report));
    lines.push('');
  }
  const artifacts = collectArtifacts(mission);
  if (artifacts.length) {
    lines.push('## 已验收产物');
    lines.push('');
    for (const a of artifacts) {
      lines.push(
        `- \`${a.name}\`（来自 \`${a.taskId}\`${a.isFinal ? '，最终产物' : ''}${
          a.sha256 ? `，SHA-256: \`${a.sha256.slice(0, 12)}\`` : ''
        }）`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

function makeArtifactUriParts(missionId, taskId, index, fileName) {
  const safePath = String(fileName || 'artifact.txt')
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  const params = new URLSearchParams({
    mission: String(missionId || ''),
    task: String(taskId || ''),
    n: String(Number(index)),
  });
  return {
    path: `/${safePath || 'artifact.txt'}`,
    query: params.toString(),
  };
}

function parseArtifactUri(uri) {
  if (!uri) return null;
  const params = new URLSearchParams(String(uri.query || ''));
  const missionId = params.get('mission') || '';
  const taskId = params.get('task') || '';
  const index = params.get('n') || '';
  const fileName = String(uri.path || '').replace(/^\/+/, '');
  if (!/^[a-zA-Z0-9_-]{1,70}$/.test(missionId)) return null;
  if (!taskId || !/^\d+$/.test(index)) return null;
  return { missionId, taskId, index: Number(index), fileName };
}

function nonceHex(cryptoModule) {
  return cryptoModule.randomBytes(16).toString('hex');
}

module.exports = {
  AGENT_NAMES,
  STATE_LABELS,
  ENDED_PHASES,
  agentName,
  isEnded,
  effectiveState,
  stateLabel,
  stateTone,
  memoryLabel,
  shortTitle,
  formatDuration,
  formatClock,
  escapeHtml,
  collectQuestions,
  collectArtifacts,
  missionProgress,
  computeDagLayout,
  formatSelectionSnippet,
  buildMissionSummaryReport,
  makeArtifactUriParts,
  parseArtifactUri,
  nonceHex,
};
