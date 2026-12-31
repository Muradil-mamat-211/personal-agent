// Native adapters with isolated homes, synthetic keys and loopback-only fixture model URLs.
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { parseJSON } from '../src/contracts.js';
import { Peer, timed } from '../src/acp.js';
import assert from 'node:assert/strict';

const tmp = fs.mkdtempSync('/tmp/pa-adapter-');
for (const d of ['codex', 'claude', 'work']) fs.mkdirSync(tmp + '/' + d, { mode: 0o700 });
let requests = 0;
const server = http.createServer(async (req, res) => {
  let text = '';
  for await (const chunk of req) text += chunk;
  const body = JSON.parse(text || '{}');
  const event = (type, fields) =>
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...fields }) + '\n\n');
  const reply = JSON.stringify({ status: 'CHECKED-LOCAL' });
  if (req.url.includes('/messages') && !req.url.includes('count_tokens')) {
    requests++;
    const msg = {
      id: 'msg_test_' + requests,
      type: 'message',
      role: 'assistant',
      content: [],
      model: body.model,
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 50, output_tokens: 3 },
    };
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          ...msg,
          content: [{ type: 'text', text: reply }],
          stop_reason: 'end_turn',
        })
      );
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    event('message_start', { message: msg });
    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: reply } });
    event('content_block_stop', { index: 0 });
    event('message_delta', {
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 3 },
    });
    event('message_stop', {});
    res.end();
  } else if (req.url.endsWith('/responses')) {
    requests++;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const response = {
      id: 'resp_test_' + requests,
      object: 'response',
      model: body.model,
      status: 'in_progress',
      output: [],
    };
    const item = {
      type: 'message',
      id: 'msg_' + requests,
      role: 'assistant',
      content: [{ type: 'output_text', text: reply, annotations: [] }],
      status: 'completed',
    };
    event('response.created', { response });
    event('response.output_item.added', {
      output_index: 0,
      item: { ...item, status: 'in_progress', content: [] },
    });
    event('response.output_text.delta', {
      item_id: item.id,
      output_index: 0,
      content_index: 0,
      delta: reply,
    });
    event('response.output_item.done', { item, output_index: 0 });
    event('response.completed', {
      response: {
        ...response,
        status: 'completed',
        output: [item],
        usage: { input_tokens: 100, output_tokens: 4, total_tokens: 104 },
      },
    });
    res.end();
  } else {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"data":[],"models":[],"input_tokens":1}');
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port;
for (const k of Object.keys(process.env))
  if (!['PATH', 'LANG', 'TERM', 'USER', 'SHELL', 'TMPDIR'].includes(k)) delete process.env[k];
Object.assign(process.env, {
  HOME: tmp,
  CLAUDE_CONFIG_DIR: tmp + '/claude',
  ANTHROPIC_BASE_URL: url,
  ANTHROPIC_API_KEY: 'local-fixture',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  CODEX_HOME: tmp + '/codex',
  OPENAI_API_KEY: 'local-fixture',
  OPENAI_BASE_URL: url + '/v1',
  LOCAL_TEST_KEY: 'local-fixture',
});
fs.writeFileSync(
  tmp + '/codex/config.toml',
  `model_provider = "localfixture"
model = "gpt-5.4"
[model_providers.localfixture]
name = "Local"
wire_api = "responses"
base_url = "${url}/v1"
env_key = "LOCAL_TEST_KEY"
`
);
for (const bin of ['codex-acp', 'claude-agent-acp']) {
  let p;
  try {
    const n = requests;
    p = new Peer([bin], tmp + '/work');
    await p.init();
    await p.open();
    const answer = await timed(
      p.run({ message: 'Return CHECKED-LOCAL without tools' }, () => {}),
      30000
    );
    assert(requests > n, 'No loopback model calls');
    assert.equal(parseJSON(answer).status, 'CHECKED-LOCAL');
    const sid = p.sid;
    p.close();
    await delay(800);
    p = new Peer([bin], tmp + '/work');
    await p.init();
    const method = await p.open(sid);
    assert.equal(p.sid, sid);
    const next = await timed(
      p.run({ message: 'Return CHECKED-LOCAL again' }, () => {}),
      30000
    );
    assert.equal(parseJSON(next).status, 'CHECKED-LOCAL');
    console.log(bin, 'new, prompt, disconnect,', method, ', follow-up PASS');
  } catch (e) {
    console.error(bin, e.message, JSON.stringify(e.data)?.slice(0, 240));
    process.exitCode = 1;
  } finally {
    p?.close();
  }
}
server.close();
server.closeAllConnections();
await delay(500);
fs.rmSync(tmp, { recursive: true, force: true });
