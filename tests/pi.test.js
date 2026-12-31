import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { once } from 'node:events';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { openStore } from '../src/store.js';
import { fileURLToPath } from 'node:url';
test('Pi loads personal tools from the extension path and accepts an idle wake-up', async (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-pi-test-');
  const profile = dir + '/profile';
  fs.mkdirSync(profile);
  const env = {
    PI_CODING_AGENT_DIR: profile,
    PI_OFFLINE: '1',
    PA_STATE: dir,
    PA_MEMORY: dir + '/memory',
  };
  Object.assign(process.env, env);
  let prompts = [];
  const mock = http.createServer(async (req, res) => {
    let str = '';
    for await (const chunk of req) str += chunk;
    if (!req.url.endsWith('/chat/completions')) {
      res.writeHead(404).end();
      return;
    }
    prompts.push(str);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const [delta, finish_reason] of [
      [{ role: 'assistant', content: '收到' }, null],
      [{}, 'stop'],
    ])
      res.write(
        'data: ' +
          JSON.stringify({
            id: 'mock',
            object: 'chat.completion.chunk',
            created: 1,
            model: 'fixture',
            choices: [{ index: 0, delta, finish_reason }],
          }) +
          '\n\n'
      );
    res.end('data: [DONE]\n\n');
  });
  mock.listen(0, '127.0.0.1');
  await once(mock, 'listening');
  t.after(() => mock.close());
  fs.writeFileSync(
    profile + '/models.json',
    JSON.stringify({
      providers: {
        fixture: {
          api: 'openai-completions',
          baseUrl: 'http://127.0.0.1:' + mock.address().port + '/v1',
          apiKey: 'mock',
          models: [{ id: 'fixture', contextWindow: 65536, maxTokens: 1000 }],
        },
      },
    })
  );
  const s = openStore(dir);
  s.save({ request: '验证', tasks: {}, notices: [], phase: 'BLOCKED', memory: '偏好一' });
  const sdk = await import('@earendil-works/pi-coding-agent');
  const loader = new sdk.DefaultResourceLoader({
    cwd: dir,
    agentDir: profile,
    noSkills: true,
    noContextFiles: true,
    additionalExtensionPaths: [fileURLToPath(new URL('../src/extension.js', import.meta.url))],
  });
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  const runtime = await sdk.ModelRuntime.create({
    modelsPath: profile + '/models.json',
    authPath: profile + '/auth.json',
  });
  const model = runtime.getModel('fixture', 'fixture');
  assert(model);
  const { session } = await sdk.createAgentSession({
    model,
    modelRuntime: runtime,
    cwd: dir,
    resourceLoader: loader,
    sessionManager: sdk.SessionManager.inMemory(dir),
  });
  t.after(() => {
    session.dispose();
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  await session.bindExtensions({});
  const active = session.getActiveToolNames();
  for (const x of [
    'get_task_status',
    'read_transcript',
    'load_skill',
    'send_message',
    'followup_task',
    'answer_worker',
    'cancel_worker',
    'search_task_memory',
    'read_task_memory',
    'write_task_memory',
    'request_user_input',
  ])
    assert(active.includes(x), x + ' not registered');
  const tool = session.agent.state.tools.find((t) => t.name === 'get_task_status');
  const out = await tool.execute('a', {}, new AbortController().signal);
  assert.match(out.content[0].text, /BLOCKED/);
  assert.equal(prompts.length, 0);
  s.log('worker_question', 'x', { job: 9, question: '单位？' });
  for (let i = 0; i < 150 && session.getLastAssistantText() !== '收到'; i++) await delay(50);
  assert.equal(session.getLastAssistantText(), '收到');
  assert.equal(s.get('SELECT through FROM pi_ack').through, 1);
  assert(prompts[0].includes('偏好一'));
  assert(prompts[0].includes('worker_question'));
  await delay(2050);
  assert.equal(prompts.length, 1);
});

test('SQLite restores the Pi session using its latest compaction, retained tail and later messages', async (t) => {
  const dir = fs.mkdtempSync('/tmp/pa-compact-'),
    s = openStore(dir);
  t.after(() => {
    s.db.close();
    fs.rmSync(dir, { recursive: true });
  });
  const { restoreSession } = await import('../src/pi.js');
  const manager = restoreSession(s, dir);
  const user = (content) => manager.appendMessage({ role: 'user', content, timestamp: Date.now() });
  user('unneeded-old');
  const a = user('unneeded-middle');
  manager.appendCompaction('summary-old', a, 40000);
  const kept = user('retain-this');
  manager.appendCompaction('summary-new', kept, 45000);
  user('later-message');
  for (const entry of [manager.getHeader(), ...manager.getEntries()])
    s.run('INSERT INTO pi_entries(entry) VALUES(?)', JSON.stringify(entry));
  const restored = restoreSession(s, dir);
  assert.equal(restored.getSessionId(), manager.getSessionId());
  const text = JSON.stringify(restored.buildSessionContext().messages);
  assert(!/unneeded|summary-old/.test(text));
  for (const part of ['summary-new', 'retain-this', 'later-message']) assert(text.includes(part));
});
