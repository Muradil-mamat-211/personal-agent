'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const { PersonalAgentClient, normalizeServerUrl } = require('./api');
const { MissionStore } = require('./store');
const {
  ArtifactContentProvider,
  createMissionTreeProvider,
  createCrewTreeProvider,
} = require('./treeProviders');
const { SidebarViewProvider } = require('./sidebarView');
const { MissionPanelManager } = require('./missionPanel');
const { StudioPanelManager } = require('./studioPanel');
const {
  isEnded,
  shortTitle,
  stateLabel,
  collectQuestions,
  formatSelectionSnippet,
  makeArtifactUriParts,
} = require('./format');
const {
  detectRepoPath,
  detectTasksDir,
  detectTeamConfigPath,
  shellQuote,
  runInTerminal,
} = require('./repo');

const ARTIFACT_SCHEME = 'pa-artifact';

function getConfig() {
  const cfg = vscode.workspace.getConfiguration('personalAgent');
  return {
    serverUrl: cfg.get('serverUrl', 'http://127.0.0.1:3108'),
    pollIntervalMs: cfg.get('pollIntervalMs', 3000),
    notifications: cfg.get('notifications', true),
    repoPath: cfg.get('repoPath', ''),
    tasksDir: cfg.get('tasksDir', ''),
    includeSelectionContext: cfg.get('includeSelectionContext', true),
  };
}

function extractMissionId(arg) {
  if (typeof arg === 'string') return arg;
  if (arg && typeof arg.missionId === 'string') return arg.missionId;
  return '';
}

function buildArtifactUri(art) {
  const parts = makeArtifactUriParts(art.missionId, art.taskId, art.index, art.name);
  return vscode.Uri.from({
    scheme: ARTIFACT_SCHEME,
    path: parts.path,
    query: parts.query,
  });
}

function getActiveSelectionInfo() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.selection.isEmpty) return null;
  const doc = editor.document;
  const text = doc.getText(editor.selection);
  if (!text.trim()) return null;
  const filePath = doc.uri.fsPath || doc.fileName;
  const rel = vscode.workspace.asRelativePath(doc.uri, false);
  return {
    text,
    filePath,
    relativePath: rel !== filePath ? rel : path.basename(filePath),
    startLine: editor.selection.start.line + 1,
    endLine: editor.selection.end.line + 1,
    languageId: doc.languageId || '',
  };
}

function activate(context) {
  const initialCfg = getConfig();
  let safeUrl = 'http://127.0.0.1:3108';
  try {
    safeUrl = normalizeServerUrl(initialCfg.serverUrl);
  } catch (err) {
    vscode.window.showWarningMessage(`${err.message}，已暂时回退到 ${safeUrl}`);
  }

  const client = new PersonalAgentClient(safeUrl);
  const store = new MissionStore(client, {
    pollIntervalMs: initialCfg.pollIntervalMs,
    notifications: initialCfg.notifications,
  });

  // Status bar item
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
  statusBar.command = 'personalAgent.quickMenu';
  statusBar.show();

  function updateStatusBar() {
    const snap = store.getSnapshot();
    if (!snap.connected) {
      statusBar.text = '$(circle-slash) M · 离线';
      statusBar.tooltip = `Personal Agent 未连接到 ${snap.serverUrl}\n点击打开快捷菜单或启动服务`;
      statusBar.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      return;
    }
    if (snap.pendingQuestions > 0) {
      statusBar.text = `$(warning) M · ${snap.pendingQuestions} 待答`;
      statusBar.tooltip = `Personal Agent (${snap.serverUrl})\n有 ${snap.pendingQuestions} 个问题等待你的回复`;
      statusBar.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      return;
    }
    statusBar.backgroundColor = undefined;
    if (snap.activeCount > 0) {
      statusBar.text = `$(sync~spin) M · ${snap.activeCount} 进行中`;
      statusBar.tooltip = `Personal Agent (${snap.serverUrl})\n${snap.activeCount} 个任务正在执行`;
      return;
    }
    statusBar.text = snap.live ? '$(sparkle) M · 实时' : '$(eye) M · 只读';
    statusBar.tooltip = `Personal Agent (${snap.serverUrl}) · ${snap.live ? '实时可执行' : '只读模式'}`;
  }
  store.on('change', updateStatusBar);
  updateStatusBar();

  // Notifications
  store.on('notify', async (evt) => {
    const btn = evt.kind === 'question' ? '立即回复' : '查看详情';
    const picked =
      evt.level === 'warn'
        ? await vscode.window.showWarningMessage(evt.message, btn)
        : await vscode.window.showInformationMessage(evt.message, btn);
    if (picked === btn) {
      const tab = evt.kind === 'done' ? 'artifacts' : 'timeline';
      await panelManager.open(evt.id, tab);
    }
  });

  // Handlers shared by Sidebar, Panel, and Commands
  const handlers = {
    async openMission(missionId, _focusTab, _focusTaskId) {
      await studioPanel.open({ missionId: missionId || '' });
    },
    async openStudio(opts) {
      await studioPanel.open(opts || {});
    },
    async createMission(text, roleProfiles) {
      const res = await client.createMission(text, undefined, undefined, roleProfiles);
      await store.refresh({ forceDetail: true });
      store.selectMission(res.id);
      await panelManager.open(res.id, 'timeline');
      return res;
    },
    async probeModels() {
      return store.loadModels(true);
    },
    async saveModels(roleProfiles, planner) {
      return store.saveModels(roleProfiles, planner);
    },
    async sendAction(missionId, payload) {
      const res = await client.action(missionId, payload);
      await store.loadMission(missionId, { forceFull: true });
      await store.refresh({ forceDetail: false });
      return res;
    },
    async confirmCancel(missionId) {
      const choice = await vscode.window.showWarningMessage(
        `确认取消任务「${missionId}」？取消会撤销未派发队列，但无法回滚已发生的外部副作用。`,
        { modal: true },
        '确认取消'
      );
      return choice === '确认取消';
    },
    async openArtifact(art) {
      const uri = buildArtifactUri(art);
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: true });
    },
    async diffArtifact(art) {
      const artUri = buildArtifactUri(art);
      const baseName = path.basename(art.name);
      const found = await vscode.workspace.findFiles(`**/${baseName}`, '**/node_modules/**', 10);
      let leftUri = null;
      if (found.length === 1) {
        leftUri = found[0];
      } else if (found.length > 1) {
        const picked = await vscode.window.showQuickPick(
          found.map((u) => ({
            label: vscode.workspace.asRelativePath(u, false),
            description: u.fsPath,
            uri: u,
          })),
          { placeHolder: `选择要与产物 ${art.name} 对比的工作区文件` }
        );
        if (!picked) return;
        leftUri = picked.uri;
      } else {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: true,
          canSelectMany: false,
          openLabel: '选择对比文件',
        });
        if (!picked || !picked.length) return;
        leftUri = picked[0];
      }
      await vscode.commands.executeCommand(
        'vscode.diff',
        leftUri,
        artUri,
        `${path.basename(leftUri.fsPath)} ↔ ${art.name} (已验收)`
      );
    },
    async saveArtifact(art) {
      const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
      const defaultUri = folder
        ? vscode.Uri.joinPath(folder, path.basename(art.name))
        : undefined;
      const dest = await vscode.window.showSaveDialog({
        defaultUri,
        saveLabel: '保存已验收产物',
      });
      if (!dest) return;
      const buf = await client.downloadFile(art.missionId, art.taskId, art.index);
      await vscode.workspace.fs.writeFile(dest, buf);
      vscode.window.showInformationMessage(`已保存产物到 ${dest.fsPath}`);
    },
    async openWeb(missionId) {
      await vscode.env.openExternal(vscode.Uri.parse(client.missionUrl(missionId)));
    },
    async openAssistantTerminal(missionId) {
      const cfg = getConfig();
      const repo = detectRepoPath(vscode, cfg.repoPath);
      const tasksDir = detectTasksDir(cfg.tasksDir, client.baseUrl);
      if (!repo) {
        vscode.window.showWarningMessage(
          '未检测到 Personal Agent 仓库路径，请在设置中配置 personalAgent.repoPath。'
        );
        return;
      }
      const stateDir = path.join(tasksDir, missionId);
      if (!fs.existsSync(path.join(stateDir, 'state.sqlite'))) {
        vscode.window.showWarningMessage(`未在本地找到任务状态目录：${stateDir}`);
        return;
      }
      runInTerminal(vscode, {
        name: `M 主控 · ${missionId}`,
        cwd: repo,
        command: `./pa assistant ${shellQuote(stateDir)}`,
      });
    },
    getSelectionSnippet() {
      const info = getActiveSelectionInfo();
      if (!info) return '';
      return formatSelectionSnippet(info, getConfig().includeSelectionContext);
    },
    async runSidebarCommand(cmd) {
      const map = {
        openWeb: 'personalAgent.openWeb',
        openStudio: 'personalAgent.openStudio',
        openSkills: 'personalAgent.openSkills',
        configureServerUrl: 'personalAgent.configureServerUrl',
        startServer: 'personalAgent.startServer',
        refresh: 'personalAgent.refresh',
        runDoctor: 'personalAgent.runDoctor',
        newTaskWithWorkspace: 'personalAgent.newTaskWithWorkspace',
      };
      if (map[cmd]) await vscode.commands.executeCommand(map[cmd]);
    },
  };

  // Providers
  const artifactProvider = new ArtifactContentProvider(client);
  const missionsTree = createMissionTreeProvider(vscode, store);
  const crewTree = createCrewTreeProvider(vscode, store);
  const sidebarProvider = new SidebarViewProvider(vscode, context, store, handlers);
  const panelManager = new MissionPanelManager(vscode, context, store, handlers);
  const studioPanel = new StudioPanelManager(vscode, context, store);

  async function pickActiveMissionId() {
    if (store.selectedId && store.selectedId !== 'demo') {
      const cur = store.rows.find((r) => r.id === store.selectedId);
      if (cur && !isEnded(cur.phase)) return cur.id;
    }
    const active = store.getActiveMissions();
    if (active.length === 1) return active[0].id;
    if (active.length > 1) {
      const picked = await vscode.window.showQuickPick(
        active.map((r) => ({
          label: shortTitle(r.title || r.request, 42),
          description: `${r.id} · ${stateLabel(r.phase)}`,
          id: r.id,
        })),
        { placeHolder: '选择目标任务' }
      );
      return picked?.id || '';
    }
    return '';
  }

  // Register disposables
  context.subscriptions.push(
    statusBar,
    { dispose: () => store.dispose() },
    { dispose: () => sidebarProvider.dispose() },
    { dispose: () => panelManager.dispose() },
    { dispose: () => studioPanel.dispose() },
    vscode.workspace.registerTextDocumentContentProvider(ARTIFACT_SCHEME, artifactProvider),
    vscode.window.registerTreeDataProvider('personalAgent.missions', missionsTree),
    vscode.window.registerTreeDataProvider('personalAgent.crew', crewTree),
    vscode.window.registerWebviewViewProvider('personalAgent.sidebar', sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),

    vscode.commands.registerCommand('personalAgent.refresh', async () => {
      await store.refresh({ forceDetail: true });
    }),

    vscode.commands.registerCommand('personalAgent.quickMenu', async () => {
      const snap = store.getSnapshot();
      const picks = [
        { label: '$(layout-panel) 打开完整工作台（同 Web 版）', action: 'openStudio' },
        { label: '$(settings) Skills 管理（Agent 偏好与能力标签）', action: 'openSkills' },
        { label: '$(add) 新建交办任务', action: 'newTask' },
        { label: '$(folder-opened) 附带当前工作区快照新建任务（终端）', action: 'newWithWs' },
        { label: '$(globe) 在浏览器打开网页工坊', description: snap.serverUrl, action: 'openWeb' },
        {
          label: snap.connected ? '$(refresh) 立即刷新状态' : '$(server-process) 启动本地双模型工作台 (./pa start)',
          action: snap.connected ? 'refresh' : 'startServer',
        },
        { label: '$(link) 切换服务地址', description: snap.serverUrl, action: 'configUrl' },
        { label: '$(pulse) 运行 ACP 握手检查 (./pa doctor)', action: 'doctor' },
      ];
      for (const r of snap.rows.slice(0, 5)) {
        picks.push({
          label: `$(layout-panel) ${shortTitle(r.title || r.request, 34)}`,
          description: `${r.id} · ${stateLabel(r.phase)}`,
          missionId: r.id,
        });
      }
      const chosen = await vscode.window.showQuickPick(picks, {
        placeHolder: snap.connected
          ? `Personal Agent · ${snap.live ? '实时模式' : '只读模式'} (${snap.activeCount} 进行中)`
          : `Personal Agent · 未连接到 ${snap.serverUrl}`,
      });
      if (!chosen) return;
      if (chosen.missionId) return handlers.openMission(chosen.missionId);
      const actionMap = {
        openStudio: 'personalAgent.openStudio',
        openSkills: 'personalAgent.openSkills',
        newTask: 'personalAgent.newTask',
        newWithWs: 'personalAgent.newTaskWithWorkspace',
        openWeb: 'personalAgent.openWeb',
        refresh: 'personalAgent.refresh',
        startServer: 'personalAgent.startServer',
        configUrl: 'personalAgent.configureServerUrl',
        doctor: 'personalAgent.runDoctor',
      };
      if (actionMap[chosen.action]) {
        await vscode.commands.executeCommand(actionMap[chosen.action]);
      }
    }),

    vscode.commands.registerCommand('personalAgent.newTask', async () => {
      if (!store.live) {
        vscode.window.showWarningMessage(
          '当前服务为只读模式或未连接，请先运行 ./pa start 或切换到实时端口 3108。'
        );
        return;
      }
      const text = await vscode.window.showInputBox({
        prompt: '描述任务目标、约束和期望交付物',
        placeHolder: '例如：审查 src/api.js 的错误处理并补充单元测试…',
        ignoreFocusOut: true,
      });
      if (!text || !text.trim()) return;
      try {
        await handlers.createMission(text);
      } catch (err) {
        vscode.window.showErrorMessage(`创建任务失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.newTaskFromSelection', async () => {
      const snippet = handlers.getSelectionSnippet();
      if (!snippet) {
        vscode.window.showInformationMessage('请先在编辑器中选中代码或文本。');
        return;
      }
      const instruction = await vscode.window.showInputBox({
        prompt: '希望 Personal Agent 对选中内容做什么？',
        placeHolder: '例如：分析这段代码的边界条件并给出最小修复方案',
        ignoreFocusOut: true,
      });
      if (!instruction || !instruction.trim()) return;
      const combined = `${instruction.trim()}\n\n${snippet}`;
      if (!store.connected || !store.live) {
        sidebarProvider.appendDraft('new', combined);
        vscode.window.showWarningMessage('当前服务未处于实时模式，内容已放入侧栏草稿。');
        return;
      }
      try {
        await handlers.createMission(combined);
      } catch (err) {
        vscode.window.showErrorMessage(`创建任务失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.newTaskWithWorkspace', async () => {
      const cfg = getConfig();
      const repo = detectRepoPath(vscode, cfg.repoPath);
      if (!repo) {
        vscode.window.showWarningMessage('未检测到 Personal Agent 仓库，请先配置 personalAgent.repoPath。');
        return;
      }
      const folder = vscode.workspace.workspaceFolders?.[0];
      const sourceDefault = folder ? folder.uri.fsPath : '';
      const taskText = await vscode.window.showInputBox({
        prompt: '输入要交办的任务描述（将通过 ./pa run 附带源码快照）',
        ignoreFocusOut: true,
      });
      if (!taskText || !taskText.trim()) return;
      const sourceDir = await vscode.window.showInputBox({
        prompt: '要作为输入快照提供的源码目录（留空则不附带）',
        value: sourceDefault,
        ignoreFocusOut: true,
      });
      if (sourceDir === undefined) return;
      const tasksDir = detectTasksDir(cfg.tasksDir, client.baseUrl);
      const id = `vs-${Date.now().toString(36)}`;
      const stateDir = path.join(tasksDir, id);
      const port = (() => {
        try {
          return new URL(client.baseUrl).port;
        } catch {
          return '3108';
        }
      })();
      const runner = port === '3108' ? './pa duo run' : './pa run';
      const cmd = sourceDir.trim()
        ? `${runner} ${shellQuote(stateDir)} ${shellQuote(taskText.trim())} ${shellQuote(sourceDir.trim())}`
        : `${runner} ${shellQuote(stateDir)} ${shellQuote(taskText.trim())}`;
      runInTerminal(vscode, { name: `M · ${id}`, cwd: repo, command: cmd });
    }),

    vscode.commands.registerCommand('personalAgent.askAboutSelection', async () => {
      const snippet = handlers.getSelectionSnippet();
      if (!snippet) {
        vscode.window.showInformationMessage('请先在编辑器中选中代码或文本。');
        return;
      }
      const missionId = await pickActiveMissionId();
      if (!missionId) {
        vscode.window.showWarningMessage('当前没有运行中的任务可供追问，请先新建任务。');
        return;
      }
      const q = await vscode.window.showInputBox({
        prompt: `就选中内容向任务 ${missionId} 主控提问`,
        placeHolder: '例如：这部分是否符合当前计划约束？',
        ignoreFocusOut: true,
      });
      if (!q || !q.trim()) return;
      try {
        await handlers.sendAction(missionId, { kind: 'chat', text: `${q.trim()}\n\n${snippet}` });
        await panelManager.open(missionId, 'timeline');
        vscode.window.showInformationMessage('追问已发送到主控会话。');
      } catch (err) {
        vscode.window.showErrorMessage(`追问失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.openStudio', async (arg) => {
      const id = extractMissionId(arg);
      await studioPanel.open(id ? { missionId: id } : {});
    }),

    vscode.commands.registerCommand('personalAgent.openSkills', async () => {
      await studioPanel.open({ action: 'skills' });
    }),

    vscode.commands.registerCommand('personalAgent.openMission', async (arg, tab, taskId) => {
      const id = extractMissionId(arg) || store.selectedId || '';
      await handlers.openMission(id, tab, taskId);
    }),

    vscode.commands.registerCommand('personalAgent.openDemo', async () => {
      await studioPanel.open({ missionId: 'demo' });
    }),

    vscode.commands.registerCommand('personalAgent.pauseMission', async (arg) => {
      const id = extractMissionId(arg) || (await pickActiveMissionId());
      if (!id) return;
      try {
        await handlers.sendAction(id, { kind: 'pause' });
        vscode.window.showInformationMessage(`已请求暂停任务 ${id}`);
      } catch (err) {
        vscode.window.showErrorMessage(`暂停失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.resumeMission', async (arg) => {
      const id = extractMissionId(arg) || (await pickActiveMissionId());
      if (!id) return;
      try {
        await handlers.sendAction(id, { kind: 'resume' });
        vscode.window.showInformationMessage(`已请求恢复任务 ${id}`);
      } catch (err) {
        vscode.window.showErrorMessage(`恢复失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.cancelMission', async (arg) => {
      const id = extractMissionId(arg) || (await pickActiveMissionId());
      if (!id) return;
      if (!(await handlers.confirmCancel(id))) return;
      try {
        await handlers.sendAction(id, { kind: 'cancel' });
        vscode.window.showInformationMessage(`已请求取消任务 ${id}`);
      } catch (err) {
        vscode.window.showErrorMessage(`取消失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.askMission', async (arg) => {
      const id = extractMissionId(arg) || (await pickActiveMissionId());
      if (!id) {
        vscode.window.showInformationMessage('当前没有运行中的任务。');
        return;
      }
      const text = await vscode.window.showInputBox({
        prompt: `追问任务 ${id} 的主控会话`,
        ignoreFocusOut: true,
      });
      if (!text || !text.trim()) return;
      try {
        await handlers.sendAction(id, { kind: 'chat', text: text.trim() });
        await panelManager.open(id, 'timeline');
      } catch (err) {
        vscode.window.showErrorMessage(`发送追问失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.answerQuestion', async (arg) => {
      let info = arg?.questionInfo;
      if (!info) {
        const id = extractMissionId(arg) || store.selectedId;
        const m = id ? store.missions.get(id) : null;
        const qs = collectQuestions(m);
        if (!qs.length) {
          vscode.window.showInformationMessage('当前没有待回答的问题。');
          return;
        }
        info = { missionId: id, ...qs[0] };
      }
      const text = await vscode.window.showInputBox({
        prompt: `${info.label}：${shortTitle(info.question, 60)}`,
        placeHolder: '输入你的回答…',
        ignoreFocusOut: true,
      });
      if (!text || !text.trim()) return;
      const payload =
        info.kind === 'clarify'
          ? { kind: 'clarify', task: String(info.target), text: text.trim() }
          : { kind: 'answer', task: info.target, job: Number(info.job), text: text.trim() };
      try {
        await handlers.sendAction(info.missionId, payload);
        vscode.window.showInformationMessage('回答已提交。');
      } catch (err) {
        vscode.window.showErrorMessage(`提交回答失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.openArtifact', async (arg) => {
      const art = arg?.artifact || arg;
      if (!art?.missionId) return;
      try {
        await handlers.openArtifact(art);
      } catch (err) {
        vscode.window.showErrorMessage(`打开产物失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.diffArtifact', async (arg) => {
      const art = arg?.artifact || arg;
      if (!art?.missionId) return;
      try {
        await handlers.diffArtifact(art);
      } catch (err) {
        vscode.window.showErrorMessage(`对比产物失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.saveArtifact', async (arg) => {
      const art = arg?.artifact || arg;
      if (!art?.missionId) return;
      try {
        await handlers.saveArtifact(art);
      } catch (err) {
        vscode.window.showErrorMessage(`保存产物失败：${err.message}`);
      }
    }),

    vscode.commands.registerCommand('personalAgent.copyMissionId', async (arg) => {
      const id = extractMissionId(arg) || store.selectedId;
      if (!id) return;
      await vscode.env.clipboard.writeText(id);
      vscode.window.showInformationMessage(`已复制任务 ID：${id}`);
    }),

    vscode.commands.registerCommand('personalAgent.openWeb', async (arg) => {
      await handlers.openWeb(extractMissionId(arg) || store.selectedId || '');
    }),

    vscode.commands.registerCommand('personalAgent.startServer', async () => {
      const cfg = getConfig();
      const repo = detectRepoPath(vscode, cfg.repoPath);
      if (!repo) {
        vscode.window.showWarningMessage(
          '未检测到 Personal Agent 仓库路径，请在设置中配置 personalAgent.repoPath。'
        );
        return;
      }
      runInTerminal(vscode, { name: 'Personal Agent 工作台', cwd: repo, command: './pa start' });
      setTimeout(() => store.refresh({ forceDetail: true }), 2500);
    }),

    vscode.commands.registerCommand('personalAgent.runDoctor', async () => {
      const cfg = getConfig();
      const repo = detectRepoPath(vscode, cfg.repoPath);
      if (!repo) {
        vscode.window.showWarningMessage(
          '未检测到 Personal Agent 仓库路径，请在设置中配置 personalAgent.repoPath。'
        );
        return;
      }
      runInTerminal(vscode, { name: 'M ACP Doctor', cwd: repo, command: './pa doctor' });
    }),

    vscode.commands.registerCommand('personalAgent.openTeamConfig', async () => {
      const cfg = getConfig();
      const repo = detectRepoPath(vscode, cfg.repoPath);
      const target = detectTeamConfigPath(repo, client.baseUrl);
      if (!target) {
        vscode.window.showWarningMessage(
          '未找到 team.json，请确认 personalAgent.repoPath 配置正确。'
        );
        return;
      }
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
      await vscode.window.showTextDocument(doc);
    }),

    vscode.commands.registerCommand('personalAgent.openAssistantTerminal', async (arg) => {
      const id = extractMissionId(arg) || store.selectedId;
      if (!id || id === 'demo') return;
      await handlers.openAssistantTerminal(id);
    }),

    vscode.commands.registerCommand('personalAgent.configureServerUrl', async () => {
      const picks = [
        { label: 'http://127.0.0.1:3108', description: '双模型实时工作台（./pa start 默认）' },
        { label: 'http://127.0.0.1:3000', description: '经典网页控制台（./pa web 默认）' },
        { label: '自定义本机地址…', custom: true },
      ];
      const picked = await vscode.window.showQuickPick(picks, {
        placeHolder: `当前地址：${client.baseUrl}`,
      });
      if (!picked) return;
      let next = picked.label;
      if (picked.custom) {
        const entered = await vscode.window.showInputBox({
          prompt: '输入本机服务地址（仅限 127.0.0.1 或 localhost）',
          value: client.baseUrl,
        });
        if (!entered) return;
        next = entered;
      }
      try {
        const normalized = normalizeServerUrl(next);
        await vscode.workspace
          .getConfiguration('personalAgent')
          .update('serverUrl', normalized, vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage(`已切换到 ${normalized}`);
      } catch (err) {
        vscode.window.showErrorMessage(err.message);
      }
    }),

    vscode.commands.registerCommand('personalAgent.openSettings', async () => {
      await vscode.commands.executeCommand('workbench.action.openSettings', 'personalAgent');
    }),

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('personalAgent')) return;
      const next = getConfig();
      try {
        store.updateConfig(next);
      } catch (err) {
        vscode.window.showErrorMessage(err.message);
      }
    })
  );

  store.start();
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  ARTIFACT_SCHEME,
};
