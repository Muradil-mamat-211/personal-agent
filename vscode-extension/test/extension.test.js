'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const {
  normalizeServerUrl,
  createRequestId,
  PersonalAgentClient,
} = require('../src/api');
const {
  effectiveState,
  missionProgress,
  collectQuestions,
  collectArtifacts,
  computeDagLayout,
  formatSelectionSnippet,
  buildMissionSummaryReport,
  makeArtifactUriParts,
  parseArtifactUri,
} = require('../src/format');
const { MissionStore } = require('../src/store');
const {
  ArtifactContentProvider,
  createMissionTreeProvider,
  createCrewTreeProvider,
} = require('../src/treeProviders');
const { buildSidebarHtml, buildSidebarPayload } = require('../src/sidebarView');
const { buildPanelHtml, buildPanelPayload, computeSteps } = require('../src/missionPanel');
const { buildStudioHtml } = require('../src/studioPanel');
const { packageVsix } = require('../scripts/package-vsix');

function createMockVscode() {
  class EventEmitter {
    constructor() {
      this._listeners = [];
      this.event = (fn) => {
        this._listeners.push(fn);
        return { dispose: () => {} };
      };
    }
    fire(v) {
      for (const fn of this._listeners) fn(v);
    }
    dispose() {}
  }
  class TreeItem {
    constructor(label, collapsibleState) {
      this.label = label;
      this.collapsibleState = collapsibleState;
    }
  }
  class ThemeIcon {
    constructor(id, color) {
      this.id = id;
      this.color = color;
    }
  }
  class ThemeColor {
    constructor(id) {
      this.id = id;
    }
  }
  class MarkdownString {
    constructor(value) {
      this.value = value;
    }
  }
  const Uri = {
    joinPath(base, ...parts) {
      return {
        fsPath: path.join(base.fsPath || String(base), ...parts),
        toString: () => `vscode-webview://mock/${parts.join('/')}`,
      };
    },
    from({ scheme, path: p, query }) {
      return { scheme, path: p, query: query || '', toString: () => `${scheme}:${p}?${query || ''}` };
    },
    file(p) {
      return { scheme: 'file', fsPath: p, path: p, toString: () => `file://${p}` };
    },
    parse(s) {
      return { toString: () => s };
    },
  };
  const registered = { commands: new Map(), providers: new Map(), views: new Map() };
  return {
    EventEmitter,
    TreeItem,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon,
    ThemeColor,
    MarkdownString,
    StatusBarAlignment: { Left: 1, Right: 2 },
    ConfigurationTarget: { Global: 1 },
    ViewColumn: { One: 1 },
    Uri,
    registered,
    window: {
      activeTextEditor: undefined,
      createStatusBarItem: () => ({ show() {}, dispose() {}, text: '', tooltip: '' }),
      registerTreeDataProvider: (id, p) => {
        registered.providers.set(id, p);
        return { dispose() {} };
      },
      registerWebviewViewProvider: (id, p) => {
        registered.views.set(id, p);
        return { dispose() {} };
      },
      showInformationMessage: async () => undefined,
      showWarningMessage: async () => undefined,
      showErrorMessage: async () => undefined,
      showQuickPick: async () => undefined,
      showInputBox: async () => undefined,
      showTextDocument: async () => ({}),
      createTerminal: () => ({ show() {}, sendText() {} }),
    },
    workspace: {
      workspaceFolders: [],
      getConfiguration: () => ({ get: (_k, def) => def, update: async () => {} }),
      registerTextDocumentContentProvider: (s, p) => {
        registered.providers.set(s, p);
        return { dispose() {} };
      },
      onDidChangeConfiguration: () => ({ dispose() {} }),
      asRelativePath: (u) => path.basename(u.fsPath || ''),
    },
    commands: {
      registerCommand: (id, fn) => {
        registered.commands.set(id, fn);
        return { dispose() {} };
      },
      executeCommand: async () => undefined,
    },
    env: {
      clipboard: { writeText: async () => {} },
      openExternal: async () => true,
    },
  };
}

test('manifest integrity: all declared commands, icons, and entry point exist', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
  assert.ok(fs.existsSync(path.join(extRoot, pkg.main)));
  assert.ok(fs.existsSync(path.join(extRoot, pkg.icon)));
  const iconHeader = fs.readFileSync(path.join(extRoot, pkg.icon)).subarray(0, 8);
  assert.deepEqual([...iconHeader], [137, 80, 78, 71, 13, 10, 26, 10]);

  const commandSet = new Set(pkg.contributes.commands.map((c) => c.command));
  for (const menuEntries of Object.values(pkg.contributes.menus)) {
    for (const entry of menuEntries) {
      assert.ok(commandSet.has(entry.command), `menu command missing: ${entry.command}`);
    }
  }
  const viewIcon = pkg.contributes.viewsContainers.activitybar[0].icon;
  assert.ok(fs.existsSync(path.join(extRoot, viewIcon)));
});

test('api url validation and loopback request headers match src/web.js contract', async (t) => {
  assert.equal(normalizeServerUrl('http://127.0.0.1:3108/'), 'http://127.0.0.1:3108');
  assert.equal(normalizeServerUrl('http://localhost:3000'), 'http://localhost:3000');
  assert.throws(() => normalizeServerUrl('http://example.com:3108'), /仅允许连接本机/);
  assert.throws(() => normalizeServerUrl('file:///etc/passwd'), /仅支持 http/);
  assert.match(createRequestId(), /^[a-f0-9]{32}$/);

  const seen = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw });
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/list') {
      return res.end(JSON.stringify({ rows: [], live: true, agents: {}, planner: 'antigravity', parallel: 2 }));
    }
    if (req.url === '/api/new') {
      return res.end(JSON.stringify({ id: 'run-test' }));
    }
    if (req.url.startsWith('/api/action')) {
      return res.end(JSON.stringify({ queued: true }));
    }
    res.statusCode = 403;
    res.end(JSON.stringify({ error: '只读模式' }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const url = `http://127.0.0.1:${server.address().port}`;
  const client = new PersonalAgentClient(url);
  await client.list();
  const created = await client.createMission('测试任务');
  assert.equal(created.id, 'run-test');
  await client.action('run-test', { kind: 'pause' });

  const postNew = seen.find((x) => x.url === '/api/new');
  assert.equal(postNew.headers.origin, url);
  assert.equal(postNew.headers['x-pa-ui'], '1');
  assert.equal(postNew.headers['content-type'], 'application/json');
  assert.match(JSON.parse(postNew.body).requestId, /^[a-f0-9]{32}$/);

  const postAct = seen.find((x) => x.url.startsWith('/api/action'));
  assert.equal(postAct.headers.origin, url);
  assert.match(JSON.parse(postAct.body).requestId, /^[a-f0-9]{32}$/);
  assert.equal(JSON.parse(postAct.body).kind, 'pause');

  await assert.rejects(() => client.getTask('bad'), /只读模式/);
});

test('format helpers handle state, DAG layout, cycles, Chinese artifact URIs, and markdown summary', () => {
  assert.equal(effectiveState({ phase: 'WORK', paused: true }), 'PAUSE');
  assert.equal(effectiveState({ phase: 'PLAN', stage: 'refine' }), 'REVISE');
  assert.equal(effectiveState({ phase: 'WORK', questionCount: 1 }), 'CLARIFY');
  assert.equal(effectiveState({ phase: 'WORK', tasks: { a: { state: 'VERIFYING' } } }), 'VERIFYING');
  assert.deepEqual(missionProgress({ phase: 'DONE', completed: 0, total: 0 }), {
    completed: 1,
    total: 1,
    percent: 100,
  });

  const mission = {
    id: 'demo-1',
    title: '测试 DAG',
    request: '构建汇总报告',
    phase: 'WORK',
    planner: 'antigravity',
    controller: 'codex',
    started: 1000,
    plan: {
      goal: '汇总金额与说明',
      constraints: ['保留两位小数'],
      final: 'report',
      tasks: [
        { id: 'units', work: '单位说明', requires: ['research'], needs: [], outputs: ['units.md'] },
        { id: 'amounts', work: '换算金额', requires: ['testing'], needs: [], outputs: ['values.csv'] },
        { id: 'report', work: '写报告', requires: ['writing'], needs: ['units', 'amounts'], outputs: ['report.md'] },
      ],
    },
    tasks: {
      units: { agent: 'antigravity', state: 'PASSED', attempt: 1, manifest: { files: [{ name: 'sub/单位说明.md', sha256: 'abc123' }] } },
      amounts: { agent: 'codex', state: 'BLOCKED', attempt: 1, question: { job: 7, question: '请确认币种' } },
      report: { agent: 'codex', state: 'WAITING', attempt: 0 },
    },
    events: [
      { id: 1, kind: 'verdict', time: 2000, data: { result: 'PASS', report: '核对无误' } },
    ],
  };

  const dag = computeDagLayout(mission);
  assert.equal(dag.nodes.length, 3);
  assert.equal(dag.edges.length, 2);
  const reportNode = dag.nodes.find((n) => n.id === 'report');
  assert.equal(reportNode.layer, 1);
  assert.equal(reportNode.isFinal, true);

  // Cycle safety
  const cyclic = computeDagLayout({
    plan: { tasks: [{ id: 'a', needs: ['b'] }, { id: 'b', needs: ['a'] }] },
    tasks: {},
  });
  assert.equal(cyclic.nodes.length, 2);

  // Artifact URI preserves Chinese & strips traversal segments
  const parts = makeArtifactUriParts('demo-1', 'units', 0, '../sub/报告.md');
  assert.equal(parts.path, '/sub/报告.md');
  assert.deepEqual(parseArtifactUri(parts), {
    missionId: 'demo-1',
    taskId: 'units',
    index: 0,
    fileName: 'sub/报告.md',
  });
  assert.equal(parseArtifactUri({ path: '/x.txt', query: 'mission=../../bad&task=a&n=0' }), null);

  const qs = collectQuestions(mission);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].kind, 'answer');
  assert.equal(qs[0].job, 7);

  const arts = collectArtifacts(mission);
  assert.equal(arts.length, 1);
  assert.equal(arts[0].name, 'sub/单位说明.md');

  const snippet = formatSelectionSnippet(
    { text: 'const x = 1;', relativePath: 'src/a.js', startLine: 10, endLine: 12, languageId: 'javascript' },
    true
  );
  assert.match(snippet, /src\/a\.js#L10-L12/);
  assert.match(snippet, /```javascript\nconst x = 1;\n```/);

  const md = buildMissionSummaryReport(mission);
  assert.match(md, /汇总金额与说明/);
  assert.match(md, /核对无误/);
});

test('store seeds silently, notifies on new transitions/questions, and falls back from /api/thread 404', async () => {
  let step = 0;
  let threadHits = 0;
  const fakeClient = {
    baseUrl: 'http://127.0.0.1:3108',
    setServerUrl(u) {
      this.baseUrl = u;
    },
    async list() {
      if (step === 0) {
        return {
          live: true,
          planner: 'antigravity',
          parallel: 2,
          agents: {},
          rows: [{ id: 'm1', title: '任务一', phase: 'WORK', questionCount: 1, completed: 0, total: 1, started: 100 }],
        };
      }
      return {
        live: true,
        planner: 'antigravity',
        parallel: 2,
        agents: {},
        rows: [{ id: 'm1', title: '任务一', phase: 'DONE', questionCount: 0, completed: 1, total: 1, started: 100, finished: 200 }],
      };
    },
    async getThread() {
      threadHits += 1;
      const err = new Error('not found');
      err.status = 404;
      throw err;
    },
    async getTask(id) {
      if (step === 0) {
        return {
          id,
          title: '任务一',
          request: '测试',
          phase: 'WORK',
          tasks: { t1: { agent: 'codex', state: 'BLOCKED', question: { job: 1, question: '初始问题' } } },
          events: [{ id: 1, kind: 'worker_question', target: 't1', time: 100, data: { question: '初始问题' } }],
        };
      }
      return {
        id,
        title: '任务一',
        request: '测试',
        phase: 'DONE',
        tasks: { t1: { agent: 'codex', state: 'PASSED' } },
        events: [{ id: 2, kind: 'verdict', target: 't1', time: 200, data: { result: 'PASS' } }],
      };
    },
  };

  const notifications = [];
  const store = new MissionStore(fakeClient, { pollIntervalMs: 60000, notifications: true });
  store.on('notify', (n) => notifications.push(n));

  await store.refresh({ forceDetail: true });
  // Initial seed MUST NOT notify about pre-existing question
  assert.equal(notifications.length, 0);

  step = 1;
  await store.refresh({ forceDetail: false });
  assert.equal(threadHits, 1);
  assert.equal(store.legacyThreadUnsupported, true);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].kind, 'done');

  store.dispose();
});

test('webview HTML uses nonce CSP, and payloads/trees/activation work cleanly with mocked vscode', async () => {
  const vscode = createMockVscode();
  const extUri = { fsPath: extRoot };
  const fakeWebview = {
    cspSource: 'vscode-webview://mock',
    asWebviewUri: (u) => u,
  };
  const sidebarHtml = buildSidebarHtml(fakeWebview, extUri, vscode);
  const panelHtml = buildPanelHtml(fakeWebview, extUri, vscode, '<script>alert(1)</script>');
  const studioHtml = buildStudioHtml(fakeWebview, extUri, vscode, { hostLabel: '127.0.0.1:3108', initialTheme: 'dark' });
  assert.match(sidebarHtml, /script-src 'nonce-[a-f0-9]{32}'/);
  assert.match(panelHtml, /script-src 'nonce-[a-f0-9]{32}'/);
  assert.match(studioHtml, /script-src 'nonce-[a-f0-9]{32}'/);
  assert.match(studioHtml, /__PA_BRIDGE__/);
  assert.doesNotMatch(panelHtml, /<script>alert\(1\)<\/script>/);

  // Also syntax-check panel.js and sidebar.js client scripts
  for (const scriptFile of ['media/sidebar.js', 'media/panel.js']) {
    const code = fs.readFileSync(path.join(extRoot, scriptFile), 'utf8');
    assert.doesNotThrow(() => new vm.Script(code, { filename: scriptFile }));
  }

  const fakeClient = {
    baseUrl: 'http://127.0.0.1:3108',
    async getFileText(_id, _t, _n) {
      return '812\n';
    },
  };
  const provider = new ArtifactContentProvider(fakeClient);
  const uri = { ...makeArtifactUriParts('phone-check', 'verify_delivery', 0, 'check.txt') };
  assert.equal(await provider.provideTextDocumentContent(uri), '812\n');

  const store = new MissionStore(fakeClient, { pollIntervalMs: 60000 });
  store.connected = true;
  store.live = true;
  store.agents = {
    antigravity: { enabled: true, slots: 1, skills: ['research'], profile: { model: 'gemini-4-hydrogen', effort: 'low' } },
    codex: { enabled: true, slots: 2, skills: ['testing'], profile: { model: 'gpt-6-luna', effort: 'low' } },
  };
  store.rows = [{ id: 'm1', title: '<b>XSS</b>', phase: 'DONE', completed: 1, total: 1, started: 100, finished: 200 }];
  store.selectedId = 'm1';
  store.missions.set('m1', {
    id: 'm1',
    title: '<b>XSS</b>',
    request: '验证',
    phase: 'DONE',
    planner: 'antigravity',
    controller: 'codex',
    started: 100,
    finished: 200,
    plan: { tasks: [{ id: 't1', work: '做', needs: [], requires: ['testing'], outputs: ['check.txt'] }], final: 't1' },
    tasks: { t1: { agent: 'codex', state: 'PASSED', attempt: 1, manifest: { files: [{ name: 'check.txt', sha256: 'deadbeef' }] } } },
    events: [{ id: 1, kind: 'plan_diagnosis', time: 110, data: { findings: [] } }],
  });

  const sbPayload = buildSidebarPayload(store, 'logo.svg');
  assert.equal(sbPayload.crew.length, 2);
  assert.equal(sbPayload.selected.percent, 100);

  const pPayload = buildPanelPayload(store.missions.get('m1'), store, 'logo.svg');
  assert.equal(pPayload.mission.dag.nodes.length, 1);
  assert.equal(computeSteps(store.missions.get('m1')).every((s) => s.status === 'done'), true);

  const mTree = createMissionTreeProvider(vscode, store);
  const rootItems = await mTree.getChildren();
  assert.equal(rootItems.length, 1); // m1 only (DEMO removed)
  const mGroups = await mTree.getChildren(rootItems[0]);
  assert.equal(mGroups.length, 2); // tasks + artifacts

  const cTree = createCrewTreeProvider(vscode, store);
  const crewItems = cTree.getChildren();
  assert.ok(crewItems.length >= 8);
  assert.ok(!crewItems.some((item) => /手机|phone/i.test(String(item.label || ''))));

  // Full extension.js activation test using Module._load intercept
  const Module = require('node:module');
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'vscode') return vscode;
    return origLoad.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[require.resolve('../src/extension')];
    const ext = require('../src/extension');
    const context = { extensionUri: extUri, subscriptions: [] };
    ext.activate(context);
    const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));
    for (const c of pkg.contributes.commands) {
      assert.ok(vscode.registered.commands.has(c.command), `unregistered command: ${c.command}`);
    }
    for (const d of context.subscriptions) d.dispose?.();
  } finally {
    Module._load = origLoad;
  }
  store.dispose();
});

test('vsix packager produces valid archive containing manifest and extension files', () => {
  const tmpOut = path.join('/tmp', `pa-test-${Date.now()}.vsix`);
  try {
    const res = packageVsix(tmpOut);
    assert.ok(res.bytes > 1024);
    assert.ok(res.entries.includes('[Content_Types].xml'));
    assert.ok(res.entries.includes('extension.vsixmanifest'));
    assert.ok(res.entries.includes('extension/package.json'));
    assert.ok(res.entries.includes('extension/src/extension.js'));
    assert.ok(res.entries.includes('extension/media/icon.png'));
    assert.ok(res.entries.includes('extension/media/studio/studio.js'));
    assert.ok(res.entries.includes('extension/media/studio/studio.css'));
    assert.ok(res.entries.includes('extension/media/studio/geist-variable.woff2'));
    assert.ok(res.entries.includes('extension/media/studio/vendor/agent-mascot.js'));
    assert.ok(res.entries.includes('extension/media/studio/vendor/three.module.min.js'));
    assert.ok(!res.entries.some((e) => e.includes('test/') || e.includes('scripts/')));
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }
});

test('live server compatibility check (read-only against 3108 / 3000 if running)', async () => {
  for (const port of [3108, 3000]) {
    const url = `http://127.0.0.1:${port}`;
    const client = new PersonalAgentClient(url, { timeoutMs: 2500 });
    let list;
    try {
      list = await client.list();
    } catch {
      continue;
    }
    assert.ok(Array.isArray(list.rows));
    const demo = await client.getTask('demo');
    assert.equal(demo.id, 'demo');
    const txt = await client.getFileText('demo', 'report', 0);
    assert.match(txt, /3\.50/);
    if (port === 3108 && list.rows.some((r) => r.id === 'phone-check')) {
      const m = await client.getTask('phone-check');
      const arts = collectArtifacts(m);
      assert.ok(arts.length >= 1);
      const checkTxt = await client.getFileText('phone-check', arts[0].taskId, arts[0].index);
      assert.equal(checkTxt.trim(), '812');
    }
  }
});
