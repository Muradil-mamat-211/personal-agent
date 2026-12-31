'use strict';
const crypto = require('node:crypto');
const {
  agentName,
  isEnded,
  effectiveState,
  stateLabel,
  stateTone,
  shortTitle,
  formatDuration,
  collectQuestions,
  missionProgress,
  nonceHex,
} = require('./format');

function buildSidebarHtml(webview, extensionUri, vscode) {
  const nonce = nonceHex(crypto);
  const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'sidebar.css'));
  const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'sidebar.js'));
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
    <title>M 快捷控制台</title>
  </head>
  <body>
    <div id="app"></div>
    <script nonce="${nonce}" src="${jsUri}"></script>
  </body>
</html>`;
}

function buildSidebarPayload(store, logoUri) {
  const snap = store.getSnapshot();
  const selFull = store.getSelectedMission();
  let selected = null;
  if (selFull) {
    const st = effectiveState(selFull);
    const prog = missionProgress(selFull);
    const qs = collectQuestions(selFull).map((q) => ({
      ...q,
      agentLabel: agentName(q.agent),
    }));
    selected = {
      id: selFull.id,
      title: shortTitle(selFull.title || selFull.request, 44),
      phase: selFull.phase,
      paused: Boolean(selFull.paused),
      ended: selFull.id === 'demo' ? true : isEnded(selFull.phase),
      stateCode: st,
      stateLabel: stateLabel(st),
      tone: stateTone(st),
      completed: prog.completed,
      total: prog.total,
      percent: prog.percent,
      duration: formatDuration((selFull.finished || Date.now()) - (selFull.started || Date.now())),
      questions: qs,
    };
  }

  const crew = Object.entries(snap.agents || {}).map(([id, info]) => ({
    id,
    label: agentName(id),
    enabled: Boolean(info?.enabled),
    isPlanner: id === snap.planner,
    tooltip: `${agentName(id)} · ${info?.enabled ? '已启用' : '已停用'}${info?.profile?.model ? ` · ${info.profile.model}` : ''}`,
  }));

  const recent = snap.rows.slice(0, 6).map((r) => {
    const st = effectiveState(r);
    return {
      id: r.id,
      title: shortTitle(r.title || r.request, 28),
      stateLabel: stateLabel(st),
      tone: stateTone(st),
    };
  });

  return {
    logoUri,
    connected: snap.connected,
    lastError: snap.lastError,
    serverUrl: snap.serverUrl,
    live: snap.live,
    parallel: snap.parallel,
    planner: snap.planner,
    agents: snap.agents,
    modelCatalog: snap.modelCatalog || {},
    effectiveProfiles: snap.effectiveProfiles || null,
    selectedId: snap.selectedId,
    activeCount: snap.activeCount,
    selected,
    crew,
    recent,
  };
}

class SidebarViewProvider {
  constructor(vscode, context, store, handlers) {
    this.vscode = vscode;
    this.context = context;
    this.store = store;
    this.handlers = handlers;
    this._view = null;
    this._pendingDraft = null;
    this._onChange = () => this.pushState();
    store.on('change', this._onChange);
  }

  dispose() {
    this.store.removeListener?.('change', this._onChange);
  }

  resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = buildSidebarHtml(
      webviewView.webview,
      this.context.extensionUri,
      this.vscode
    );

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      try {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          this.pushState();
          if (this._pendingDraft) {
            webviewView.webview.postMessage({ type: 'appendDraft', ...this._pendingDraft });
            this._pendingDraft = null;
          }
          return;
        }
        if (msg.type === 'select') {
          this.store.selectMission(msg.missionId);
          return;
        }
        if (msg.type === 'openMission') {
          await this.handlers.openMission(msg.missionId);
          return;
        }
        if (msg.type === 'createMission') {
          await this.handlers.createMission(msg.text, msg.roleProfiles);
          webviewView.webview.postMessage({ type: 'clearDraft', mode: 'new' });
          webviewView.webview.postMessage({ type: 'toast', text: '已创建新任务并打开详情' });
          return;
        }
        if (msg.type === 'saveModels') {
          await this.handlers.saveModels(msg.roleProfiles, msg.planner);
          webviewView.webview.postMessage({ type: 'toast', text: '已保存默认模型配置' });
          return;
        }
        if (msg.type === 'probeModels') {
          await this.handlers.probeModels();
          webviewView.webview.postMessage({ type: 'toast', text: '已重新探测 ACP 模型' });
          return;
        }
        if (msg.type === 'chat') {
          await this.handlers.sendAction(msg.missionId, { kind: 'chat', text: msg.text });
          webviewView.webview.postMessage({ type: 'clearDraft', mode: 'chat' });
          webviewView.webview.postMessage({ type: 'toast', text: '已发送给主控会话' });
          return;
        }
        if (msg.type === 'action') {
          if (msg.kind === 'cancel') {
            const ok = await this.handlers.confirmCancel(msg.missionId);
            if (!ok) return;
          }
          await this.handlers.sendAction(msg.missionId, { kind: msg.kind });
          webviewView.webview.postMessage({ type: 'toast', text: '指令已写入收件箱' });
          return;
        }
        if (msg.type === 'answer') {
          const payload =
            msg.kind === 'clarify'
              ? { kind: 'clarify', task: String(msg.target), text: msg.text }
              : { kind: 'answer', task: msg.target, job: Number(msg.job), text: msg.text };
          await this.handlers.sendAction(msg.missionId, payload);
          webviewView.webview.postMessage({ type: 'clearAnswer', answerKey: msg.answerKey });
          webviewView.webview.postMessage({ type: 'toast', text: '回答已提交' });
          return;
        }
        if (msg.type === 'command') {
          if (msg.command === 'insertSelection') {
            const snippet = this.handlers.getSelectionSnippet();
            if (!snippet) {
              webviewView.webview.postMessage({
                type: 'toast',
                text: '请先在编辑器中选中代码或文本',
                isError: true,
              });
              return;
            }
            webviewView.webview.postMessage({ type: 'appendDraft', mode: 'new', text: snippet });
            return;
          }
          await this.handlers.runSidebarCommand(msg.command);
        }
      } catch (err) {
        webviewView.webview.postMessage({
          type: 'toast',
          text: err?.message || '操作失败',
          isError: true,
        });
      }
    });

    webviewView.onDidDispose(() => {
      if (this._view === webviewView) this._view = null;
    });
  }

  pushState() {
    if (!this._view) return;
    const logoUri = this._view.webview
      .asWebviewUri(this.vscode.Uri.joinPath(this.context.extensionUri, 'media', 'mark.svg'))
      .toString();
    this._view.webview.postMessage({
      type: 'state',
      payload: buildSidebarPayload(this.store, logoUri),
    });
  }

  appendDraft(mode, text) {
    if (this._view) {
      this._view.show?.(true);
      this._view.webview.postMessage({ type: 'appendDraft', mode, text });
    } else {
      this._pendingDraft = { mode, text };
    }
  }
}

module.exports = {
  buildSidebarHtml,
  buildSidebarPayload,
  SidebarViewProvider,
};
