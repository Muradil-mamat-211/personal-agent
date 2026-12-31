'use strict';
const crypto = require('node:crypto');
const { nonceHex } = require('./format');

function buildStudioHtml(webview, extensionUri, vscode, opts = {}) {
  const nonce = nonceHex(crypto);
  const studioDir = vscode.Uri.joinPath(extensionUri, 'media', 'studio');
  const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(studioDir, 'studio.css'));
  const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(studioDir, 'studio.js'));
  const mascotUri = webview.asWebviewUri(vscode.Uri.joinPath(studioDir, 'vendor', 'agent-mascot.js'));
  const threeUri = webview.asWebviewUri(vscode.Uri.joinPath(studioDir, 'vendor', 'three.module.min.js'));
  const fontUri = webview.asWebviewUri(vscode.Uri.joinPath(studioDir, 'geist-variable.woff2'));
  const hostLabel = String(opts.hostLabel || '127.0.0.1:3108');
  const initialTheme = opts.initialTheme === 'light' ? 'light' : 'dark';
  const openMission = typeof opts.missionId === 'string' ? opts.missionId : undefined;
  const initialAction = typeof opts.action === 'string' ? opts.action : '';

  const csp = [
    "default-src 'none'",
    `font-src ${webview.cspSource} data:`,
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
  ].join('; ');

  const bootPayload = JSON.stringify({
    hostLabel,
    initialTheme,
    openMission,
    initialAction,
    threeUrl: String(threeUri),
  }).replaceAll('<', '\\u003c');

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>工作台</title>
    <style>
      @font-face {
        font-family: 'Geist';
        src: url('${fontUri}') format('woff2');
        font-weight: 100 900;
        font-display: swap;
      }
    </style>
    <link rel="stylesheet" href="${cssUri}" />
  </head>
  <body data-theme="${initialTheme}" class="${initialTheme}">
    <canvas id="pa-snow" aria-hidden="true"></canvas>
    <div id="orca-shell">
      <div id="layout">
        <aside id="nav" aria-label="工作区"></aside>
        <div
          id="sb-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调整侧栏宽度"
          title="拖动左右调整宽度（双击还原）"
        ></div>
        <button id="scrim" data-do="menu" aria-label="关闭侧栏"></button>
        <main>
          <header id="header"></header>
          <div id="offline" role="status" hidden></div>
          <div id="body">
            <div class="column">
              <div id="tabs"></div>
              <section id="scroll" tabindex="-1"><div id="content"></div></section>
              <div id="editor">
                <form id="compose">
                  <div id="context"></div>
                  <textarea
                    rows="1"
                    id="input"
                    placeholder="描述任务、约束和希望收到的结果…"
                    aria-label="输入任务"
                    maxlength="12000"
                  ></textarea>
                  <div id="bar">
                    <div id="target"></div>
                    <div class="grow"></div>
                    <span id="count"></span>
                    <button id="send" type="submit" aria-label="发送" disabled></button>
                  </div>
                </form>
                <div id="under"></div>
              </div>
            </div>
            <aside id="inspector" aria-label="任务控制台"></aside>
          </div>
        </main>
      </div>
      <footer id="statusbar" aria-label="状态栏"></footer>
    </div>
    <dialog id="sheet" aria-labelledby="sheet-title"></dialog>
    <dialog id="palette" aria-label="快捷指令面板"></dialog>
    <div id="toast" role="status" aria-live="polite"></div>
    <script nonce="${nonce}">
      (function () {
        const vscode = acquireVsCodeApi();
        const boot = ${bootPayload};
        const pending = new Map();
        let seq = 0;

        window.__PA_INITIAL_THEME__ = boot.initialTheme;
        if (boot.openMission !== undefined) window.__PA_OPEN_MISSION__ = boot.openMission;
        if (boot.initialAction) window.__PA_INITIAL_ACTION__ = boot.initialAction;

        window.__PA_BRIDGE__ = {
          hostLabel: boot.hostLabel,
          threeUrl: boot.threeUrl,
          request(url, body) {
            return new Promise((resolve, reject) => {
              const id = ++seq;
              pending.set(id, { resolve, reject });
              vscode.postMessage({ type: 'api', id, url, body });
            });
          },
          download(name, content) {
            return new Promise((resolve, reject) => {
              const id = ++seq;
              pending.set(id, { resolve, reject });
              vscode.postMessage({ type: 'download', id, name, content });
            });
          },
        };

        window.addEventListener('message', (event) => {
          const msg = event.data;
          if (!msg) return;
          if (msg.type === 'apiResult' || msg.type === 'downloadResult') {
            const p = pending.get(msg.id);
            if (!p) return;
            pending.delete(msg.id);
            if (msg.ok) p.resolve(msg.data);
            else p.reject(new Error(msg.error || '请求失败'));
            return;
          }
          if (msg.type === 'hostOpen') {
            window.dispatchEvent(new CustomEvent('pa-host-open', { detail: msg }));
          }
        });
      })();
    </script>
    <script nonce="${nonce}" src="${mascotUri}"></script>
    <script nonce="${nonce}" src="${jsUri}"></script>
  </body>
</html>`;
}

class StudioPanelManager {
  constructor(vscode, context, store) {
    this.vscode = vscode;
    this.context = context;
    this.store = store;
    this._panel = null;
  }

  dispose() {
    if (this._panel) {
      this._panel.dispose();
      this._panel = null;
    }
  }

  async open(opts = {}) {
    const missionId = typeof opts.missionId === 'string' ? opts.missionId : undefined;
    const action = typeof opts.action === 'string' ? opts.action : '';

    if (this._panel) {
      this._panel.reveal(this.vscode.ViewColumn.One);
      this._panel.webview.postMessage({
        type: 'hostOpen',
        ...(missionId !== undefined ? { missionId } : {}),
        ...(action ? { action } : {}),
      });
      return this._panel;
    }

    const panel = this.vscode.window.createWebviewPanel(
      'personalAgent.studio',
      '工作台',
      this.vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [this.vscode.Uri.joinPath(this.context.extensionUri, 'media')],
      }
    );
    panel.iconPath = this.vscode.Uri.joinPath(this.context.extensionUri, 'media', 'mark.svg');

    const hostLabel = (() => {
      try {
        return new URL(this.store.client.baseUrl).host;
      } catch {
        return '127.0.0.1:3108';
      }
    })();

    const colorKind = this.vscode.window?.activeColorTheme?.kind;
    const initialTheme = colorKind === 1 || colorKind === 4 ? 'light' : 'dark';

    panel.webview.html = buildStudioHtml(panel.webview, this.context.extensionUri, this.vscode, {
      hostLabel,
      initialTheme,
      missionId,
      action,
    });

    panel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'api') {
        try {
          const data = await this.store.client.proxyApi(msg.url, msg.body);
          panel.webview.postMessage({ type: 'apiResult', id: msg.id, ok: true, data });
          if (msg.body && (msg.url.startsWith('/api/new') || msg.url.startsWith('/api/action'))) {
            this.store.refresh({ forceDetail: true }).catch(() => {});
          }
        } catch (err) {
          panel.webview.postMessage({
            type: 'apiResult',
            id: msg.id,
            ok: false,
            error: err?.message || '请求失败',
          });
        }
        return;
      }
      if (msg.type === 'download') {
        try {
          const folder = this.vscode.workspace.workspaceFolders?.[0]?.uri;
          const defaultUri = folder
            ? this.vscode.Uri.joinPath(folder, String(msg.name || 'artifact.txt'))
            : undefined;
          const dest = await this.vscode.window.showSaveDialog({
            defaultUri,
            saveLabel: '保存产物',
          });
          if (dest) {
            await this.vscode.workspace.fs.writeFile(
              dest,
              Buffer.from(String(msg.content ?? ''), 'utf8')
            );
            this.vscode.window.showInformationMessage(`已保存产物到 ${dest.fsPath}`);
          }
          panel.webview.postMessage({ type: 'downloadResult', id: msg.id, ok: true, data: true });
        } catch (err) {
          panel.webview.postMessage({
            type: 'downloadResult',
            id: msg.id,
            ok: false,
            error: err?.message || '保存失败',
          });
        }
      }
    });

    panel.onDidDispose(() => {
      if (this._panel === panel) this._panel = null;
    });

    this._panel = panel;
    return panel;
  }
}

module.exports = {
  buildStudioHtml,
  StudioPanelManager,
};
