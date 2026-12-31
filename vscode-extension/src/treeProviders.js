'use strict';
const {
  agentName,
  isEnded,
  effectiveState,
  stateLabel,
  stateTone,
  shortTitle,
  formatDuration,
  collectQuestions,
  collectArtifacts,
  missionProgress,
  parseArtifactUri,
} = require('./format');

class ArtifactContentProvider {
  /**
   * @param {import('./api').PersonalAgentClient} client
   */
  constructor(client) {
    this.client = client;
  }

  async provideTextDocumentContent(uri, token) {
    const parsed = parseArtifactUri(uri);
    if (!parsed) {
      throw new Error('无效的产物 URI');
    }
    const controller = new AbortController();
    const disp = token?.onCancellationRequested?.(() => controller.abort());
    try {
      return await this.client.getFileText(
        parsed.missionId,
        parsed.taskId,
        parsed.index,
        controller.signal
      );
    } finally {
      disp?.dispose?.();
    }
  }
}

function createMissionTreeProvider(vscode, store) {
  const emitter = new vscode.EventEmitter();

  function statusIcon(code, tone) {
    if (code === 'PAUSE') return new vscode.ThemeIcon('debug-pause', new vscode.ThemeColor('charts.yellow'));
    if (tone === 'good') return new vscode.ThemeIcon('pass', new vscode.ThemeColor('testing.iconPassed'));
    if (tone === 'bad') return new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
    if (tone === 'warn') return new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'));
    if (tone === 'blue') return new vscode.ThemeIcon('sync~spin', new vscode.ThemeColor('charts.blue'));
    return new vscode.ThemeIcon('circle-outline');
  }

  function buildMissionItem(summary, full) {
    const st = effectiveState(full || summary);
    const tone = stateTone(st);
    const prog = missionProgress(full || summary);
    const label = shortTitle(summary.title || summary.request, 34);
    const item = new vscode.TreeItem(
      label,
      vscode.TreeItemCollapsibleState.Collapsed
    );
    item.id = `mission:${summary.id}`;
    item.iconPath = statusIcon(st, tone);
    const progText = prog.total > 0 ? ` · ${prog.completed}/${prog.total}` : '';
    const qCount = Number(summary.questionCount || 0);
    item.description = `${stateLabel(st)}${progText}${qCount ? ` · ${qCount} 待答` : ''}`;
    item.tooltip = new vscode.MarkdownString(
      `**${label}**\n\n- ID: \`${summary.id}\`\n- 状态: ${stateLabel(st)}\n- 进度: ${prog.completed}/${prog.total}\n- 耗时: ${formatDuration((summary.finished || Date.now()) - (summary.started || Date.now()))}`
    );
    if (summary.id === 'demo') {
      item.contextValue = 'mission:demo';
    } else if (isEnded(summary.phase)) {
      item.contextValue = 'mission:ended';
    } else if (summary.paused) {
      item.contextValue = 'mission:paused';
    } else {
      item.contextValue = 'mission:active';
    }
    item.command = {
      command: 'personalAgent.openMission',
      title: '打开任务工坊面板',
      arguments: [summary.id],
    };
    item.missionId = summary.id;
    item.missionData = full || summary;
    return item;
  }

  function buildDemoItem() {
    const item = new vscode.TreeItem(
      '协作演练示例 (DEMO)',
      vscode.TreeItemCollapsibleState.Collapsed
    );
    item.id = 'mission:demo';
    item.iconPath = new vscode.ThemeIcon('play-circle', new vscode.ThemeColor('charts.orange'));
    item.description = '离线示例 · 可浏览产物与 DAG';
    item.contextValue = 'mission:demo';
    item.missionId = 'demo';
    item.command = {
      command: 'personalAgent.openMission',
      title: '打开协作演练示例',
      arguments: ['demo'],
    };
    return item;
  }

  const provider = {
    onDidChangeTreeData: emitter.event,
    refresh() {
      emitter.fire(undefined);
    },
    getTreeItem(element) {
      return element;
    },
    async getChildren(element) {
      if (!element) {
        if (!store.connected && !store.rows.length) {
          const offlineItem = new vscode.TreeItem(
            `未连接到 ${store.client.baseUrl}`,
            vscode.TreeItemCollapsibleState.None
          );
          offlineItem.iconPath = new vscode.ThemeIcon('plug', new vscode.ThemeColor('problemsWarningIcon.foreground'));
          offlineItem.description = '点击启动或切换地址';
          offlineItem.command = {
            command: 'personalAgent.startServer',
            title: '启动本地工作台',
          };
          const retryItem = new vscode.TreeItem(
            '点击重新连接 / 刷新',
            vscode.TreeItemCollapsibleState.None
          );
          retryItem.iconPath = new vscode.ThemeIcon('refresh');
          retryItem.command = {
            command: 'personalAgent.refresh',
            title: '刷新任务',
          };
          return [offlineItem, retryItem];
        }
        const items = store.rows.map((r) => buildMissionItem(r, store.missions.get(r.id)));
        return items;
      }

      if (element.missionId && !element.groupKind) {
        let full = store.missions.get(element.missionId);
        if (!full) {
          try {
            full = await store.loadMission(element.missionId, { forceFull: true, silent: true });
          } catch {
            return [new vscode.TreeItem('加载任务详情失败', vscode.TreeItemCollapsibleState.None)];
          }
        }
        if (!full) return [];

        const groups = [];
        const questions = collectQuestions(full);
        if (questions.length) {
          const qGroup = new vscode.TreeItem(
            `待处理问题 (${questions.length})`,
            vscode.TreeItemCollapsibleState.Expanded
          );
          qGroup.groupKind = 'questions';
          qGroup.missionId = full.id;
          qGroup.missionData = full;
          qGroup.iconPath = new vscode.ThemeIcon('question', new vscode.ThemeColor('problemsWarningIcon.foreground'));
          groups.push(qGroup);
        }

        const planTasks = full.plan?.tasks || [];
        const taskKeys = planTasks.length ? planTasks.map((t) => t.id) : Object.keys(full.tasks || {});
        if (taskKeys.length) {
          const tGroup = new vscode.TreeItem(
            `子任务 (${taskKeys.length})`,
            vscode.TreeItemCollapsibleState.Expanded
          );
          tGroup.groupKind = 'tasks';
          tGroup.missionId = full.id;
          tGroup.missionData = full;
          tGroup.iconPath = new vscode.ThemeIcon('list-tree');
          groups.push(tGroup);
        }

        const artifacts = collectArtifacts(full);
        if (artifacts.length) {
          const aGroup = new vscode.TreeItem(
            `已验收产物 (${artifacts.length})`,
            vscode.TreeItemCollapsibleState.Expanded
          );
          aGroup.groupKind = 'artifacts';
          aGroup.missionId = full.id;
          aGroup.missionData = full;
          aGroup.iconPath = new vscode.ThemeIcon('package');
          groups.push(aGroup);
        }

        if (!groups.length) {
          const empty = new vscode.TreeItem('等待规划与拆解…', vscode.TreeItemCollapsibleState.None);
          empty.iconPath = new vscode.ThemeIcon('clock');
          groups.push(empty);
        }
        return groups;
      }

      if (element.groupKind === 'questions') {
        return collectQuestions(element.missionData).map((q) => {
          const item = new vscode.TreeItem(
            shortTitle(q.question, 42),
            vscode.TreeItemCollapsibleState.None
          );
          item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'));
          item.description = `${q.label} · ${agentName(q.agent)}`;
          item.tooltip = q.question;
          item.contextValue = 'question';
          item.questionInfo = { missionId: element.missionId, ...q };
          item.command = {
            command: 'personalAgent.answerQuestion',
            title: '回复问题',
            arguments: [item],
          };
          return item;
        });
      }

      if (element.groupKind === 'tasks') {
        const m = element.missionData;
        const planTasks = m.plan?.tasks || [];
        const entries = planTasks.length
          ? planTasks.map((t) => ({ id: t.id, meta: t, rt: m.tasks?.[t.id] || {} }))
          : Object.entries(m.tasks || {}).map(([id, rt]) => ({ id, meta: {}, rt }));
        return entries.map(({ id, meta, rt }) => {
          const st = rt.state || 'PENDING';
          const item = new vscode.TreeItem(
            id === m.plan?.final ? `${id} ★` : id,
            vscode.TreeItemCollapsibleState.None
          );
          item.iconPath = statusIcon(st, stateTone(st));
          item.description = `${agentName(rt.agent)} · ${stateLabel(st)}${rt.attempt ? ` · 第${rt.attempt}轮` : ''}`;
          const deps = Array.isArray(meta.needs) && meta.needs.length ? `\n- 依赖: ${meta.needs.join(', ')}` : '';
          item.tooltip = new vscode.MarkdownString(
            `**${id}**${id === m.plan?.final ? '（最终交付）' : ''}\n\n${meta.work || ''}\n- 状态: ${stateLabel(st)}\n- 执行者: ${agentName(rt.agent)}${deps}${rt.reason ? `\n- 分配理由: ${rt.reason}` : ''}`
          );
          item.contextValue = 'subtask';
          item.missionId = m.id;
          item.taskId = id;
          item.command = {
            command: 'personalAgent.openMission',
            title: '查看子任务',
            arguments: [m.id, 'dag', id],
          };
          return item;
        });
      }

      if (element.groupKind === 'artifacts') {
        return collectArtifacts(element.missionData).map((art) => {
          const item = new vscode.TreeItem(
            art.isFinal ? `${art.name} ★` : art.name,
            vscode.TreeItemCollapsibleState.None
          );
          item.iconPath = new vscode.ThemeIcon(art.isFinal ? 'star-full' : 'file');
          item.description = `${art.taskId}${art.sha256 ? ` · ${art.sha256.slice(0, 7)}` : ''}`;
          item.tooltip = `${art.name}\n来自子任务: ${art.taskId}\nSHA-256: ${art.sha256 || '无'}\n点击在编辑器中只读打开`;
          item.contextValue = 'artifact';
          item.artifact = art;
          item.command = {
            command: 'personalAgent.openArtifact',
            title: '打开产物',
            arguments: [art],
          };
          return item;
        });
      }

      return [];
    },
  };

  store.on('change', () => emitter.fire(undefined));
  return provider;
}

function createCrewTreeProvider(vscode, store) {
  const emitter = new vscode.EventEmitter();

  const provider = {
    onDidChangeTreeData: emitter.event,
    refresh() {
      emitter.fire(undefined);
    },
    getTreeItem(element) {
      return element;
    },
    getChildren(element) {
      if (element) return [];
      const items = [];

      const entries = Object.entries(store.agents || {});
      if (entries.length) {
        for (const [id, info] of entries) {
          const enabled = Boolean(info?.enabled);
          const item = new vscode.TreeItem(
            agentName(id),
            vscode.TreeItemCollapsibleState.None
          );
          item.iconPath = new vscode.ThemeIcon(
            enabled ? 'hubot' : 'circle-slash',
            enabled ? new vscode.ThemeColor('charts.green') : undefined
          );
          const tags = [];
          if (!enabled) tags.push('已停用');
          else {
            if (id === store.planner) tags.push('规划');
            if (info.profile?.model) tags.push(info.profile.model);
            if (info.slots) tags.push(`${info.slots} 槽位`);
          }
          item.description = tags.join(' · ');
          const skills = Array.isArray(info.skills) ? info.skills.join(', ') : '';
          item.tooltip = new vscode.MarkdownString(
            `**${agentName(id)}** (\`${id}\`)\n\n- 状态: ${enabled ? '已启用' : '已停用'}\n- 槽位: ${info.slots ?? '—'}\n- 档位: ${info.profile ? `${info.profile.model || ''} (${info.profile.effort || ''})` : '默认'}\n- 能力: ${skills || '—'}`
          );
          items.push(item);
        }
      } else {
        const placeholder = new vscode.TreeItem(
          store.connected ? '未读取到阵容信息（旧版服务）' : '连接后显示智能体阵容',
          vscode.TreeItemCollapsibleState.None
        );
        placeholder.iconPath = new vscode.ThemeIcon('info');
        items.push(placeholder);
      }

      const actions = [
        ['启动本地双模型工作台 (./pa start)', 'server-process', 'personalAgent.startServer', store.connected ? '运行中' : '离线'],
        ['运行 ACP 握手检查 (./pa doctor)', 'pulse', 'personalAgent.runDoctor', '终端'],
        ['附带工作区快照新建任务', 'folder-opened', 'personalAgent.newTaskWithWorkspace', './pa run'],
        ['打开智能体配置 (team.json)', 'settings-gear', 'personalAgent.openTeamConfig', '编辑'],
        ['切换服务地址', 'link', 'personalAgent.configureServerUrl', store.client.baseUrl],
        ['在浏览器打开网页工坊', 'globe', 'personalAgent.openWeb', store.live ? '实时' : '只读'],
      ];
      for (const [label, icon, command, desc] of actions) {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon(icon);
        item.description = desc;
        item.command = { command, title: item.label };
        items.push(item);
      }
      return items;
    },
  };

  store.on('change', () => emitter.fire(undefined));
  return provider;
}

module.exports = {
  ArtifactContentProvider,
  createMissionTreeProvider,
  createCrewTreeProvider,
};
