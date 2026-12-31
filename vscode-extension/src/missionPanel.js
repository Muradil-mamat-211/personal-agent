'use strict';
const crypto = require('node:crypto');
const {
  agentName,
  isEnded,
  effectiveState,
  stateLabel,
  stateTone,
  memoryLabel,
  shortTitle,
  formatDuration,
  formatClock,
  collectQuestions,
  collectArtifacts,
  missionProgress,
  computeDagLayout,
  buildMissionSummaryReport,
  nonceHex,
} = require('./format');

function buildPanelHtml(webview, extensionUri, vscode, titleText) {
  const nonce = nonceHex(crypto);
  const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'panel.css'));
  const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'panel.js'));
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <link rel="stylesheet" href="${cssUri}" />
    <title>${String(titleText || 'M 工作台').replace(/</g, '&lt;')}</title>
  </head>
  <body>
    <div id="app"></div>
    <script nonce="${nonce}" src="${jsUri}"></script>
  </body>
</html>`;
}

function computeSteps(mission) {
  const phase = mission.phase;
  const hasCritique =
    Boolean(mission.findings) ||
    (mission.events || []).some((e) => e.kind === 'plan_diagnosis');
  const hasPlan = Boolean(mission.plan);
  const hasAssign =
    hasPlan &&
    Object.values(mission.tasks || {}).some((t) => Boolean(t?.agent));
  const hasVerdict = (mission.events || []).some((e) => e.kind === 'verdict');
  const done = phase === 'DONE';

  return [
    {
      key: 'plan',
      label: '制定计划',
      status: hasPlan || hasCritique || mission.stage === 'refine' || phase !== 'PLAN' ? 'done' : 'active',
    },
    {
      key: 'critic',
      label: '独立审查',
      status: hasCritique || phase === 'WORK' || done ? 'done' : phase === 'CRITIC' ? 'active' : 'pending',
    },
    {
      key: 'refine',
      label: '修订定稿',
      status: hasPlan && (phase === 'ASSIGN' || phase === 'WORK' || done) ? 'done' : mission.stage === 'refine' ? 'active' : 'pending',
    },
    {
      key: 'work',
      label: '分配执行',
      status: done ? 'done' : phase === 'ASSIGN' || phase === 'WORK' || hasAssign ? 'active' : 'pending',
    },
    {
      key: 'verify',
      label: '验收交付',
      status: done ? 'done' : hasVerdict || Object.values(mission.tasks || {}).some((t) => t?.state === 'VERIFYING') ? 'active' : 'pending',
    },
  ];
}

function classifyEvent(kind) {
  if (['user_message', 'assistant_reply', 'planner_question', 'planner_answer', 'worker_question', 'worker_answer'].includes(kind)) {
    return 'chat';
  }
  if (['verdict', 'candidate', 'verification_started', 'verifier_repair_started', 'verifier_repaired', 'verifier_coverage_retry'].includes(kind)) {
    return 'verify';
  }
  if (['control', 'state', 'assignment', 'plan_approved', 'plan_diagnosis', 'plan_refined'].includes(kind)) {
    return 'control';
  }
  if (['tool_call', 'tool_call_update', 'worker_trace'].includes(kind)) {
    return 'tool';
  }
  if (['control_rejected', 'needs_attention', 'delivery_unknown', 'exception', 'memory_failed'].includes(kind)) {
    return 'error';
  }
  return 'other';
}

function summarizeEventData(kind, d) {
  if (!d || typeof d !== 'object') return '';
  if (d.text) return String(d.text).slice(0, 260);
  if (d.report) return String(d.report).slice(0, 260);
  if (d.question) return String(d.question).slice(0, 260);
  if (d.error) return String(d.error).slice(0, 260);
  if (d.reason) return String(d.reason).slice(0, 260);
  if (d.title) return String(d.title).slice(0, 200);
  if (d.phase) return `阶段 → ${stateLabel(d.phase)}`;
  if (d.kind) return `指令：${d.kind}`;
  if (d.status) return `状态：${d.status}`;
  return JSON.stringify(d).slice(0, 220);
}

function buildTimeline(mission) {
  const interesting = new Set([
    'plan_diagnosis',
    'plan_approved',
    'plan_refined',
    'assignment',
    'user_message',
    'assistant_reply',
    'planner_question',
    'planner_answer',
    'worker_question',
    'worker_answer',
    'candidate',
    'verdict',
    'control',
    'control_rejected',
    'needs_attention',
    'diagnosed',
    'memory_saved',
    'memory_failed',
    'tool_call',
    'progress',
  ]);
  const out = [];
  for (const e of mission.events || []) {
    if (!interesting.has(e.kind)) continue;
    const d = e.data || {};
    const item = {
      id: e.id,
      kind: e.kind,
      category: classifyEvent(e.kind),
      target: e.target || '',
      timeText: formatClock(e.time, false),
      title: e.kind,
      body: '',
      tone: '',
    };
    switch (e.kind) {
      case 'plan_diagnosis': {
        const count = Array.isArray(d.findings) ? d.findings.length : 0;
        item.title = 'Codex 计划审查完成';
        item.body = count ? `提出 ${count} 项审查意见，等待规划者修订定稿。` : '未发现结构或依赖问题，进入定稿确认。';
        item.tone = count ? 'warn' : 'good';
        break;
      }
      case 'plan_approved':
      case 'plan_refined':
        item.title = e.kind === 'plan_refined' ? '计划已定稿' : '计划已确认';
        item.body = d.plan?.goal || `共 ${(d.plan?.tasks || []).length} 个子任务。`;
        item.tone = 'good';
        break;
      case 'assignment':
        item.title = '已完成任务分配';
        item.rows = Array.isArray(d) ? d : [];
        item.tone = 'reply';
        break;
      case 'user_message':
        item.title = '你';
        item.body = String(d.text || '');
        item.tone = 'user';
        break;
      case 'assistant_reply':
        item.title = '主控回复';
        item.body = String(d.text ?? d.error ?? '');
        item.tone = d.error ? 'bad' : 'reply';
        break;
      case 'planner_question':
        item.title = '规划者提问';
        item.body = String(d.question || '');
        item.tone = 'warn';
        break;
      case 'planner_answer':
        item.title = '你的澄清回答';
        item.body = String(d.text || '');
        item.tone = 'user';
        break;
      case 'worker_question':
        item.title = `执行者提问 (${e.target || ''})`;
        item.body = String(d.question || '');
        item.tone = 'warn';
        break;
      case 'worker_answer':
        item.title = `回答子任务 (${e.target || ''})`;
        item.body = String(d.text || '');
        item.tone = 'user';
        break;
      case 'candidate':
        item.title = `提交候选产物 (${e.target || ''})`;
        item.body = `第 ${d.attempt || 1} 轮 · 文件：${(d.files || []).map((f) => f.name).join(', ') || '无'}`;
        break;
      case 'verdict': {
        const res = d.result || d.goal?.status || 'UNKNOWN';
        item.title = `独立验收结果：${res}`;
        item.body = d.report || d.goal?.evidence || '';
        item.verdictItems = Array.isArray(d.items) ? d.items : [];
        item.tone = res === 'PASS' ? 'good' : res === 'FAIL' ? 'bad' : 'warn';
        break;
      }
      case 'control':
        item.title = `控制指令：${d.kind || ''}`;
        item.body = d.text ? String(d.text) : '';
        item.tone = 'user';
        break;
      case 'control_rejected':
        item.title = '指令被拒绝';
        item.body = String(d.reason || d.error || JSON.stringify(d));
        item.tone = 'bad';
        break;
      case 'needs_attention':
        item.title = '需要人工关注';
        item.body = String(d.reason || JSON.stringify(d));
        item.tone = 'warn';
        break;
      case 'diagnosed':
        item.title = '异常诊断结果';
        item.body = String(d.reason || JSON.stringify(d));
        item.tone = 'warn';
        break;
      case 'progress':
        item.title = '进度汇报';
        item.body = String(d.text || '');
        break;
      case 'memory_saved':
        item.title = '已写入经验库';
        item.body = `记录 ${d.tasks ?? 0} 个任务经验。`;
        item.tone = 'good';
        break;
      case 'memory_failed':
        item.title = '经验库归档失败';
        item.body = String(d.error || '');
        item.tone = 'bad';
        break;
      case 'tool_call':
        item.title = d.title ? String(d.title).split('\n')[0].slice(0, 100) : '工具调用';
        item.body = d.status || '';
        break;
      default:
        item.body = summarizeEventData(e.kind, d);
    }
    out.push(item);
  }
  return out;
}

function buildPanelPayload(mission, store, logoUri) {
  const st = effectiveState(mission);
  const prog = missionProgress(mission);
  const rawDag = computeDagLayout(mission);
  const dag = {
    ...rawDag,
    nodes: rawDag.nodes.map((n) => ({
      ...n,
      agentLabel: agentName(n.agent),
      stateLabel: stateLabel(n.state),
      tone: stateTone(n.state),
    })),
  };

  const planTasks = mission.plan?.tasks || [];
  const taskDetails = planTasks.length
    ? planTasks.map((t) => {
        const rt = mission.tasks?.[t.id] || {};
        const taskState = rt.state || 'PENDING';
        return {
          id: t.id,
          work: t.work || '',
          requires: Array.isArray(t.requires) ? t.requires : [],
          needs: Array.isArray(t.needs) ? t.needs : [],
          outputs: Array.isArray(t.outputs) ? t.outputs : [],
          agent: rt.agent || '',
          agentLabel: agentName(rt.agent),
          state: taskState,
          stateLabel: stateLabel(taskState),
          tone: stateTone(taskState),
          reason: rt.reason || '',
          attempt: rt.attempt || 0,
          selfChecks: rt.selfChecks || 0,
          blocker: rt.blocker || '',
          handoffSummary: rt.handoff?.summary || '',
          isFinal: t.id === mission.plan?.final,
        };
      })
    : Object.entries(mission.tasks || {}).map(([id, rt]) => ({
        id,
        work: '',
        requires: [],
        needs: [],
        outputs: [],
        agent: rt.agent || '',
        agentLabel: agentName(rt.agent),
        state: rt.state || 'PENDING',
        stateLabel: stateLabel(rt.state || 'PENDING'),
        tone: stateTone(rt.state || 'PENDING'),
        reason: rt.reason || '',
        attempt: rt.attempt || 0,
        selfChecks: rt.selfChecks || 0,
        blocker: rt.blocker || '',
        handoffSummary: rt.handoff?.summary || '',
        isFinal: false,
      }));

  const artifacts = collectArtifacts(mission).map((a) => ({
    ...a,
    agentLabel: agentName(a.agent),
  }));

  const questions = collectQuestions(mission).map((q) => ({
    ...q,
    agentLabel: agentName(q.agent),
  }));

  const rawEvents = (mission.events || []).map((e) => ({
    id: e.id,
    kind: e.kind,
    category: classifyEvent(e.kind),
    target: e.target || '',
    timeText: formatClock(e.time, false),
    summary: summarizeEventData(e.kind, e.data),
  }));

  return {
    logoUri,
    live: store.live,
    canWrite: Boolean(store.live && mission.id !== 'demo' && !isEnded(mission.phase)),
    modelCatalog: store.modelCatalog || {},
    defaultProfiles: store.effectiveProfiles || null,
    agents: store.agents || {},
    mission: {
      id: mission.id,
      title: shortTitle(mission.title || mission.request, 56),
      request: mission.request || '',
      phase: mission.phase,
      paused: Boolean(mission.paused),
      stateCode: st,
      stateLabel: stateLabel(st),
      tone: stateTone(st),
      roleProfiles: mission.roleProfiles || null,
      plannerLabel: agentName(mission.planner),
      controllerLabel: agentName(mission.controller || 'pi'),
      completed: prog.completed,
      total: prog.total,
      startedText: formatClock(mission.started, true),
      duration: formatDuration((mission.finished || Date.now()) - (mission.started || Date.now())),
      error: mission.error || '',
      diagnosis: mission.diagnosis || null,
      revision: mission.revision || 0,
      findings: Array.isArray(mission.findings) ? mission.findings : [],
      plan: mission.plan || null,
      steps: computeSteps(mission),
      questions,
      timeline: buildTimeline(mission),
      dag,
      taskDetails,
      artifacts,
      reportMarkdown: buildMissionSummaryReport(mission),
      memoryStatus: mission.memoryStatus || 'off',
      memoryLabel: memoryLabel(mission.memoryStatus || 'off'),
      experience: mission.experience || null,
      orchestrationNote: typeof mission.memory === 'string' ? mission.memory.slice(0, 6000) : '',
      rawEvents,
    },
  };
}

class MissionPanelManager {
  constructor(vscode, context, store, handlers) {
    this.vscode = vscode;
    this.context = context;
    this.store = store;
    this.handlers = handlers;
    this._panels = new Map(); // missionId -> { panel, ready, pendingFocus }
    this._onChange = () => {
      for (const id of this._panels.keys()) {
        this._push(id);
      }
    };
    store.on('change', this._onChange);
  }

  dispose() {
    this.store.removeListener?.('change', this._onChange);
    for (const entry of this._panels.values()) {
      entry.panel.dispose();
    }
    this._panels.clear();
  }

  async open(missionId, focusTab, focusTaskId) {
    if (!missionId) return;
    this.store.selectMission(missionId);
    const existing = this._panels.get(missionId);
    if (existing) {
      existing.panel.reveal(this.vscode.ViewColumn.One, false);
      if (existing.ready) {
        this._push(missionId, focusTab, focusTaskId);
      } else {
        existing.pendingFocus = { focusTab, focusTaskId };
      }
      return;
    }

    const mission =
      this.store.missions.get(missionId) ||
      (await this.store.loadMission(missionId, { forceFull: true, silent: true }).catch(() => null));
    if (!mission) {
      this.vscode.window.showErrorMessage(`无法加载任务 ${missionId}，请确认服务已连接。`);
      return;
    }

    const panel = this.vscode.window.createWebviewPanel(
      'personalAgent.missionPanel',
      `M · ${shortTitle(mission.title || mission.request, 20)}`,
      this.vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [this.vscode.Uri.joinPath(this.context.extensionUri, 'media')],
      }
    );
    panel.iconPath = this.vscode.Uri.joinPath(this.context.extensionUri, 'media', 'mark.svg');
    panel.webview.html = buildPanelHtml(
      panel.webview,
      this.context.extensionUri,
      this.vscode,
      mission.title || mission.id
    );

    const entry = { panel, ready: false, pendingFocus: { focusTab, focusTaskId } };
    this._panels.set(missionId, entry);

    panel.webview.onDidReceiveMessage(async (msg) => {
      try {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          entry.ready = true;
          const pf = entry.pendingFocus || {};
          entry.pendingFocus = null;
          this._push(missionId, pf.focusTab, pf.focusTaskId);
          return;
        }
        if (msg.type === 'action') {
          if (msg.kind === 'cancel') {
            const ok = await this.handlers.confirmCancel(missionId);
            if (!ok) return;
          }
          const payload = { kind: msg.kind };
          if (msg.task) payload.task = msg.task;
          if (msg.text) payload.text = msg.text;
          await this.handlers.sendAction(missionId, payload);
          if (msg.kind === 'chat') panel.webview.postMessage({ type: 'clearCompose' });
          if (msg.kind === 'message') {
            panel.webview.postMessage({ type: 'clearCompose' });
            panel.webview.postMessage({ type: 'clearTaskMsg' });
          }
          panel.webview.postMessage({ type: 'toast', text: '指令已提交' });
          return;
        }
        if (msg.type === 'answer') {
          const payload =
            msg.kind === 'clarify'
              ? { kind: 'clarify', task: String(msg.target), text: msg.text }
              : { kind: 'answer', task: msg.target, job: Number(msg.job), text: msg.text };
          await this.handlers.sendAction(missionId, payload);
          panel.webview.postMessage({ type: 'clearAnswer', answerKey: msg.answerKey });
          panel.webview.postMessage({ type: 'toast', text: '回答已提交' });
          return;
        }
        if (msg.type === 'previewArtifact') {
          const text = await this.store.client.getFileText(
            missionId,
            msg.taskId,
            Number(msg.index)
          );
          panel.webview.postMessage({ type: 'previewData', key: msg.key, text });
          return;
        }
        if (msg.type === 'artifactAction') {
          const cur = this.store.missions.get(missionId);
          const art = collectArtifacts(cur).find(
            (a) => `${a.taskId}:${a.index}` === msg.key
          );
          if (!art) throw new Error('未找到对应的已验收产物');
          if (msg.action === 'open') await this.handlers.openArtifact(art);
          else if (msg.action === 'diff') await this.handlers.diffArtifact(art);
          else if (msg.action === 'save') await this.handlers.saveArtifact(art);
          return;
        }
        if (msg.type === 'saveModels') {
          await this.handlers.saveModels(msg.roleProfiles, msg.planner);
          panel.webview.postMessage({ type: 'toast', text: '已保存默认模型配置' });
          return;
        }
        if (msg.type === 'probeModels') {
          await this.handlers.probeModels();
          panel.webview.postMessage({ type: 'toast', text: '已重新探测 ACP 模型' });
          return;
        }
        if (msg.type === 'command') {
          if (msg.command === 'refresh') {
            await this.store.loadMission(missionId, { forceFull: true });
            this._push(missionId);
            return;
          }
          if (msg.command === 'openWeb') {
            await this.handlers.openWeb(missionId);
            return;
          }
          if (msg.command === 'openTerminal') {
            await this.handlers.openAssistantTerminal(missionId);
            return;
          }
          if (msg.command === 'copyReport') {
            const cur = this.store.missions.get(missionId);
            await this.vscode.env.clipboard.writeText(buildMissionSummaryReport(cur));
            panel.webview.postMessage({ type: 'toast', text: '已复制 Markdown 报告' });
            return;
          }
          if (msg.command === 'openReportEditor') {
            const cur = this.store.missions.get(missionId);
            const doc = await this.vscode.workspace.openTextDocument({
              language: 'markdown',
              content: buildMissionSummaryReport(cur),
            });
            await this.vscode.window.showTextDocument(doc, { preview: true });
          }
        }
      } catch (err) {
        panel.webview.postMessage({
          type: 'toast',
          text: err?.message || '操作失败',
          isError: true,
        });
      }
    });

    panel.onDidDispose(() => {
      this._panels.delete(missionId);
    });
  }

  _push(missionId, focusTab, focusTaskId) {
    const entry = this._panels.get(missionId);
    const mission = this.store.missions.get(missionId);
    if (!entry || !entry.ready || !mission) return;
    entry.panel.title = `M · ${shortTitle(mission.title || mission.request, 20)}`;
    const logoUri = entry.panel.webview
      .asWebviewUri(this.vscode.Uri.joinPath(this.context.extensionUri, 'media', 'mark.svg'))
      .toString();
    entry.panel.webview.postMessage({
      type: 'state',
      payload: buildPanelPayload(mission, this.store, logoUri),
      focusTab,
      focusTaskId,
    });
  }
}

module.exports = {
  buildPanelHtml,
  buildPanelPayload,
  buildTimeline,
  computeSteps,
  MissionPanelManager,
};
