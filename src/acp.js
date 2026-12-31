import { permission, isLocalTest } from './permissions.js';
import { sensitive } from './evidence.js';
import { ensureIsolatedCodexHome, isCodexAcpCommand } from './codex-home.js';
import { client, ndJsonStream } from '@agentclientprotocol/sdk';
import { spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

export async function timed(work, ms, message = 'operation timeout') {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export class Peer {
  constructor(command, cwd) {
    this.cwd = cwd;
    const bin = fileURLToPath(new URL('../node_modules/.bin/', import.meta.url));
    const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH };
    if (isCodexAcpCommand(command)) {
      env.CODEX_HOME = ensureIsolatedCodexHome();
    }
    for (const k of [
      'CODEX_THREAD_ID',
      'CODEX_SESSION_ID',
      'CODEX_TOOL_CALL_ID',
      'CODEX_CI',
      'CLAUDECODE',
    ])
      delete env[k];
    this.child = spawn(command[0], command.slice(1), {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'ignore'],
      detached: true,
    });
    this.child.on('error', (e) => {
      this.error = e;
      this.conn?.close(e);
    });
    const app = client()
      .onRequest('session/request_permission', ({ params: p }) => {
        if (!this.emit || p.sessionId !== this.sid || this.interrupting)
          return { outcome: { outcome: 'cancelled' } };
        const id = p.toolCall?.toolCallId;
        const tc = { ...this.calls.get(id), ...p.toolCall };
        const { allowed, outcome, test } = permission({ ...p, toolCall: tc }, this.context);
        if (!allowed) {
          this.permissionDenied = true;
          if (id && !this.finished.has(id)) {
            this.denied.add(id);
            if (test) this.checkRequest ??= test;
          }
        }
        this.emit(allowed ? 'permission_granted' : 'permission', {
          status: allowed ? 'allowed_once' : 'declined',
          id,
          tool: sensitive(tc.title ?? '') ? '[withheld]' : tc.title?.slice(0, 300),
          decision: outcome.outcome,
        });
        return { outcome };
      })
      .onNotification('session/update', ({ params: p }) => {
        if (p.sessionId !== this.sid) return;
        if (p.update.sessionUpdate === 'config_option_update')
          this.options = p.update.configOptions;
        if (!this.emit) return;
        const u = p.update,
          k = u.sessionUpdate;
        if (k === 'usage_update')
          this.emit('context_usage', {
            used: u.used,
            size: u.size,
            cost: u.cost?.amount,
            currency: u.cost?.currency,
          });
        if (k === 'agent_message_chunk' && u.content.type === 'text') {
          this.seenOutput = true;
          this.pendingText += u.content.text;
          this.text += u.content.text;
          if (this.text.length > 1500000) this.close();
        }
        // A tool invocation ends the preceding progress message. Codex can
        // start its final JSON immediately after the tool, without a newline.
        if (k === 'tool_call' && this.text && !this.text.endsWith('\n')) this.text += '\n';
        if (['tool_call', 'tool_call_update'].includes(k)) {
          this.flushText();
          this.seenOutput = true;
          if (k === 'tool_call' && ['read', 'search', 'think'].includes(u.kind))
            this.reads.add(u.toolCallId);
          if (
            k === 'tool_call' &&
            ['execute', 'delete', 'move', 'other', undefined].includes(u.kind)
          )
            this.risky.add(u.toolCallId);
          if (k === 'tool_call')
            this.calls.set(u.toolCallId, { kind: u.kind, rawInput: u.rawInput });
          if (['completed', 'failed'].includes(u.status)) this.finished.add(u.toolCallId);
          if (u.status === 'completed') this.denied.delete(u.toolCallId);
          if (
            u.status === 'failed' &&
            !this.denied.has(u.toolCallId) &&
            this.risky.has(u.toolCallId)
          ) {
            this.unsafeTool = true;
            if (!isLocalTest(this.calls.get(u.toolCallId), this.context?.cwd))
              this.unknownRisk = true;
          }
          if (this.finished.has(u.toolCallId)) this.calls.delete(u.toolCallId);
          if (['completed', 'failed'].includes(u.status)) this.tools.delete(u.toolCallId);
          else this.tools.add(u.toolCallId);
          this.emit(
            k,
            {
              id: u.toolCallId,
              title: sensitive(u.title ?? '') ? '[withheld]' : u.title?.slice(0, 400),
              status: u.status,
              kind: u.kind,
            },
            u
          );
        }
      });
    this.conn = app.connect(
      ndJsonStream(Writable.toWeb(this.child.stdin), Readable.toWeb(this.child.stdout))
    );
  }
  get closed() {
    return this.conn.signal.aborted || this.child.exitCode !== null || this.child.killed;
  }
  async init() {
    const r = await timed(
      this.conn.agent.request('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'personal-agent', version: '1.0.0' },
      }),
      90000,
      'ACP 初始化超时'
    );
    assert.equal(r.protocolVersion, 1);
    this.supportsSteer = r._meta?.steering?.supported === true;
    this.caps = r.agentCapabilities ?? {};
    return {
      name: r.agentInfo?.name,
      version: r.agentInfo?.version,
      load: !!this.caps.loadSession,
      resume: !!this.caps.sessionCapabilities?.resume,
    };
  }
  async open(sid, mcpServers = []) {
    const p = { cwd: this.cwd, mcpServers };
    let method = 'session/new';
    if (sid) {
      if (this.caps.sessionCapabilities?.resume) method = 'session/resume';
      else if (this.caps.loadSession) method = 'session/load';
      else throw Error('适配器不支持恢复。保留交付现场，禁止重派');
      p.sessionId = sid;
    }
    const result = await timed(this.conn.agent.request(method, p), 60000);
    this.options = result.configOptions ?? [];
    this.sid = sid ?? result.sessionId;
    if (sid && result.sessionId) assert.equal(result.sessionId, sid, '恢复会话不匹配');
    assert(typeof this.sid === 'string' && this.sid.length > 0);
    return method;
  }
  // Do not submit a turn if the adapter silently ignored a requested model or budget.
  async configure(profile = {}) {
    const current = (id) => this.options.find((o) => o.id === id);
    const effortKey = current('thought_level') ? 'thought_level' : 'reasoning_effort';
    const wants = Object.entries({
      model: profile.model,
      [effortKey]: profile.effort,
      mode: profile.mode,
    }).filter(([, v]) => v);
    for (const [configId, value] of wants) {
      const opt = current(configId);
      if (opt?.currentValue === value) continue;
      assert(
        opt?.options?.some((o) => o.value === value),
        'ACP 不支持 ' + configId + '=' + value
      );
      const res = await timed(
        this.conn.agent.request('session/set_config_option', {
          sessionId: this.sid,
          configId,
          value,
        }),
        30000
      );
      this.options = res.configOptions;
    }
    for (const [key, value] of wants)
      assert.equal(current(key)?.currentValue, value, 'ACP 未确认 ' + key);
    this.profile = Object.fromEntries(
      this.options
        .filter((o) => ['model', effortKey, 'mode'].includes(o.id))
        .map((o) => [o.id, o.currentValue])
    );
    return this.profile;
  }
  async run(body, emit, context) {
    this.context = context;
    this.calls = new Map();
    this.unknownRisk = false;
    this.finished = new Set();
    this.denied = new Set();
    this.checkRequest = null;
    this.denialStopped = false;
    this.text = '';
    this.tools = new Set();
    this.risky = new Set();
    this.reads = new Set();
    this.unsafeTool = false;
    this.pendingText = '';
    this.permissionDenied = false;
    this.seenOutput = false;
    this.interrupting = false;
    this.emit = emit;
    try {
      const result = await this.conn.agent.request('session/prompt', {
        sessionId: this.sid,
        prompt: [{ type: 'text', text: JSON.stringify(body) }],
      });
      if (result.usage) {
        const u = result.usage;
        this.emit?.('token_usage', {
          input: u.inputTokens,
          output: u.outputTokens,
          cached: u.cachedReadTokens,
          total: u.totalTokens,
        });
      }
      if (result.stopReason === 'cancelled' && this.interrupting) {
        assert(!this.tools.size && !this.unsafeTool, '插话中断了结果未知的工具操作');
        return this.text;
      }
      // A terminal reply is required. A disconnect or timeout is never an ACK.
      if (
        context?.recover &&
        this.denied.size &&
        !this.unknownRisk &&
        [...this.tools].every((id) => this.denied.has(id) || this.reads.has(id)) &&
        (result.stopReason === 'cancelled' ||
          (result.stopReason === 'end_turn' && !this.text.trim()))
      ) {
        this.denialStopped = true;
        return '';
      }
      if (
        context?.recover &&
        this.permissionDenied &&
        !this.text.trim() &&
        (this.unknownRisk ||
          [...this.tools].some((id) => !this.denied.has(id) && !this.reads.has(id)))
      )
        throw Error('权限请求后仍有未确认操作');
      if (result.stopReason !== 'end_turn') throw Error('ACP stop: ' + result.stopReason);
      return this.text;
    } finally {
      this.flushText();
      this.emit = null;
    }
  }
  flushText() {
    if (this.pendingText) this.onText?.(this.pendingText);
    this.pendingText = '';
  }
  async stopped() {
    const pid = this.child.pid;
    if (!pid) return false;
    for (let n = 0; n < 24; n++) {
      try {
        process.kill(-pid, 0);
      } catch (e) {
        return e.code === 'ESRCH';
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  }
  steer(sequence, text) {
    assert(this.supportsSteer && this.emit && !this.closed);
    return this.conn.agent.request('_session/steering', {
      sessionId: this.sid,
      prompt: [
        {
          type: 'text',
          text: JSON.stringify({
            sequence,
            steering: text,
            instruction: '在原任务、权限和交付约定内落实补充要求。',
          }),
        },
      ],
      _meta: { steering: { idleBehavior: 'promptRequired' } },
    });
  }
  cancel() {
    if (this.sid && !this.closed)
      this.conn.agent.notify('session/cancel', { sessionId: this.sid }).catch(() => {});
  }
  close() {
    this.conn.close();
    if (this.child.pid && this.child.exitCode === null && this.child.signalCode === null) {
      try {
        process.kill(-this.child.pid, 'SIGTERM');
      } catch {}
      setTimeout(() => {
        if (this.child.exitCode === null && this.child.signalCode === null)
          try {
            process.kill(-this.child.pid, 'SIGKILL');
          } catch {}
      }, 2000).unref();
    }
  }
}
export async function probe(command, profile) {
  const tmp = fs.mkdtempSync('/tmp/pa-probe-');
  const p = new Peer(command, tmp);
  try {
    const info = await p.init();
    if (!profile) return info;
    await p.open();
    return {
      ...info,
      profile: await p.configure(profile),
      modes: p.options.find((x) => x.id === 'mode')?.options.map((x) => x.value),
    };
  } finally {
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
