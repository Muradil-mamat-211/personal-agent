// Concurrent ACP fixture. It never contacts a provider.
import readline from 'node:readline';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
const [mode, file] = process.argv.slice(2);
let turn, sid;
function out(v) {
  console.log(JSON.stringify({ jsonrpc: '2.0', ...v }));
}
function record(type, extra = {}) {
  fs.appendFileSync(file, JSON.stringify({ type, sid, ...extra }) + '\n');
}
function update(update) {
  out({ method: 'session/update', params: { sessionId: sid, update } });
}
function message(text) {
  update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
}
function finish(stopReason = 'end_turn') {
  out({ id: turn, result: { stopReason } });
  turn = null;
}
const configOptions = [
  {
    id: 'mode',
    type: 'select',
    name: 'Mode',
    currentValue: 'read-only',
    options: ['workspace-write', 'accept-edits', 'read-only'].map((value) => ({
      name: value,
      value,
    })),
  },
];
for await (const line of readline.createInterface({ input: process.stdin })) {
  const { id, method, params: p } = JSON.parse(line);
  const reply = (result) => out({ id, result });
  if (method === 'initialize')
    reply({
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {} } },
      _meta: { steering: { supported: mode === 'steer' } },
    });
  else if (['session/new', 'session/resume'].includes(method)) {
    sid = p.sessionId ?? randomUUID();
    reply({ sessionId: sid, configOptions });
  } else if (method === 'session/set_config_option') {
    configOptions[0].currentValue = p.value;
    reply({ configOptions });
  } else if (method === 'session/prompt') {
    if (turn) throw Error('concurrent prompt');
    turn = id;
    const b = JSON.parse(p.prompt[0].text);
    if (b.records) {
      record('compact', { cwd: process.cwd(), cut: b.cut, hasPrevious: !!b.previousSummary });
      message('Checkpoint evidence ' + b.cut);
      finish();
      continue;
    }
    record('prompt', { recovery: b.recovery, feedback: b.feedback, steering: b.steering });
    if (mode === 'exhaust' || (mode === 'verify' && !fs.existsSync(file + '.reset'))) {
      if (mode === 'exhaust') {
        message('progress');
        update({
          sessionUpdate: 'agent_thought_chunk',
          content: { type: 'text', text: 'private-chain' },
        });
        for (let i = 0; i < 8; i++) {
          message(' old'.repeat(4300));
          update({
            sessionUpdate: 'tool_call',
            toolCallId: 'tool-' + i,
            title: 'read project',
            status: 'completed',
            kind: 'read',
            content: [{ type: 'content', content: { type: 'text', text: 'observation-' + i } }],
          });
        }
        message('last visible sentence');
      }
      out({ id, error: { code: -32000, message: 'usage limit reached' } });
      turn = null;
    } else if (mode === 'steer' || (mode === 'boundary' && !b.feedback)) {
      message('working');
    } else {
      message('{"status":"READY"}');
      finish();
    }
  } else if (method === '_session/steering') {
    if (!turn || p.sessionId !== sid || p._meta?.steering?.idleBehavior !== 'promptRequired')
      throw Error('wrong turn');
    record('injected', { text: p.prompt[0].text });
    reply({ outcome: 'injected' });
    message('\n{"status":"READY"}');
    finish();
  } else if (method === 'session/cancel' && turn) {
    record('cancelled');
    finish('cancelled');
  }
}
