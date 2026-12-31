// Scripted ACP v1 test peer. No model, login, external network or shell.
import fs from 'node:fs';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const example = JSON.parse(fs.readFileSync(new URL('../examples/plan.json', import.meta.url)));
let sid, reviewPlan, pendingPermission, brokenVerdict;
const selector = (id, values) => ({
  id,
  name: id,
  type: 'select',
  currentValue: values[0],
  options: values.map((value) => ({ value, name: value })),
});
const configOptions = [
  selector('model', ['offline', 'gpt-6-luna', 'gemini-4-hydrogen']),
  selector('reasoning_effort', ['high', 'low']),
  selector('mode', ['read-only', 'workspace-write', 'accept-edits']),
];
const emit = (data) => console.log(JSON.stringify({ jsonrpc: '2.0', ...data }));
for await (const line of readline.createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line);
  if (pendingPermission && id === 'permission-1') {
    const { reply, update, worker } = pendingPermission;
    pendingPermission = null;
    if (result?.outcome?.optionId !== 'decline')
      throw Error('unexpected grant or entire-turn cancellation');
    update({ sessionUpdate: 'tool_call_update', toolCallId: 'request', status: 'failed' });
    reply({
      stopReason: worker ? 'cancelled' : 'end_turn',
      usage: { totalTokens: 120, inputTokens: 90, cachedReadTokens: 20, outputTokens: 10 },
    });
    continue;
  }
  if (
    process.argv.includes('--record-servers') &&
    ['session/new', 'session/resume'].includes(method)
  )
    fs.writeFileSync('servers.json', JSON.stringify(params.mcpServers));
  const reply = (result) => emit({ id, result });
  if (method === 'initialize')
    reply({
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {} } },
    });
  else if (method === 'session/new') {
    sid = randomUUID();
    reply({ sessionId: sid, configOptions });
  } else if (method === 'session/resume') {
    sid = params.sessionId;
    reply({ configOptions });
  } else if (method === 'session/set_config_option') {
    if (!process.argv.includes('--ignore-profile'))
      configOptions.find((x) => x.id === params.configId).currentValue = params.value;
    reply({ configOptions });
  } else if (method === 'session/prompt') {
    const b = JSON.parse(params.prompt[0].text);
    if (params.sessionId !== sid) throw Error('session mismatch');
    const base = process.cwd();
    if (b.workDir) process.chdir(b.workDir);
    if (process.argv.includes('--record-servers')) fs.writeFileSync('hint', b.taskMemory ?? '');
    const update = (update) =>
      emit({ method: 'session/update', params: { sessionId: sid, update } });
    let value;
    if (process.argv.includes('--denial-regression')) {
      if (brokenVerdict) {
        if (!b.expectedItems || b.candidate || b.version !== brokenVerdict.version)
          throw Error('expected format-only retry');
        update({
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: JSON.stringify(brokenVerdict) },
        });
        brokenVerdict = null;
        reply({ stopReason: 'end_turn' });
        continue;
      }
      const worker = b.task?.id === 'amounts' && !b.candidate && !b.mode;
      if ((worker || b.stage === 'plan') && !b.permissionRetry && !b.feedback?.length) {
        if (worker) {
          if (process.argv.includes('--pending-write'))
            update({
              sessionUpdate: 'tool_call',
              kind: 'edit',
              title: 'save',
              toolCallId: 'write',
              status: 'in_progress',
            });
          fs.writeFileSync('local.test.js', "console.log('isolated-check')");
          update({
            sessionUpdate: 'tool_call',
            kind: 'execute',
            title: 'local test',
            rawInput: { command: "/bin/bash -lc 'node --test local.test.js'" },
            toolCallId: 'previous',
            status: 'failed',
          });
        }
        const tc = {
          toolCallId: 'request',
          title: 'check',
          kind: 'execute',
          status: 'in_progress',
          rawInput: { command: worker ? "/bin/bash -lc 'node --test local.test.js'" : 'ls -la' },
        };
        update({ sessionUpdate: 'tool_call', ...tc });
        if (b.workDir) process.chdir(base);
        pendingPermission = { reply, update, worker };
        emit({
          id: 'permission-1',
          method: 'session/request_permission',
          params: {
            sessionId: sid,
            toolCall: { toolCallId: 'request' },
            options: [
              { optionId: 'always', kind: 'allow_always', name: 'always' },
              { optionId: 'decline', kind: 'reject_once', name: 'decline' },
            ],
          },
        });
        continue;
      }
    }
    if (b.experience) {
      const { root, recent, historical, index } = b.experience;
      if (!recent.length || recent.length > 25) throw Error('bad recent window');
      const md = fs.readFileSync(base + '/' + root + '/' + recent[0].source, 'utf8');
      if (!md.includes('## 子任务')) throw Error('missing task memory');
      if (
        historical &&
        !fs.readFileSync(base + '/' + index, 'utf8').startsWith('# Historical Memory Topics')
      )
        throw Error('bad index');
      update({
        sessionUpdate: 'tool_call',
        toolCallId: 'read',
        title: 'Open history',
        status: 'completed',
      });
    }
    if (
      process.argv.includes('--fail-worker-quota') &&
      b.task?.id === 'amounts' &&
      !b.candidate &&
      !b.mode
    ) {
      for (let i = 0; i < 7; i++) {
        update({
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: ' progress'.repeat(4000) },
        });
        update({
          sessionUpdate: 'tool_call',
          toolCallId: 't' + i,
          title: 'inspect',
          kind: 'read',
          status: 'completed',
        });
      }
      emit({
        id,
        error: { code: -32000, message: 'provider limit', data: { type: 'quota_exhausted' } },
      });
      continue;
    }
    if (b.records && b.cut) value = { summary: 'Prior progress through ' + b.cut };
    else if (b.mode === 'assignment') {
      if (!b.orchestrationSkill.includes('agent-orchestration') || b.agentMemory || !b.supervisor)
        throw Error('missing skill');
      value = b.candidates.map((c) => ({
        task: c.task,
        agent: c.eligible.find((a) => a.name === 'codex')?.name ?? c.eligible[0].name,
        needs: c.needs,
        reason: '按任务要求与可用能力分配',
      }));
    } else if (b.mode === 'index') {
      if (b.experience || !b.incoming || !b.currentTopics) throw Error('unexpected index context');
      const add_sources = [b.incoming, ...b.incoming.subtasks].map((t) => ({
        path: t.source,
        label: t.description.slice(0, 60),
      }));
      value = {
        operations: [
          b.currentTopics.length
            ? {
                action: 'UPDATE_TOPIC',
                id: b.currentTopics[0].id,
                add_keywords: ['增量'],
                add_sources,
              }
            : {
                action: 'CREATE_TOPIC',
                domain: '财务',
                topic: '金额处理',
                keywords: ['金额'],
                description: '用于金额转换',
                add_sources,
              },
        ],
      };
    } else if (b.mode === 'curate') {
      value = {
        high_level_plan: '换算金额，核对单位，合并金额报告',
        reflections: ['必须核对总额和单位'],
      };
    } else if (b.mode === 'question') value = { index: 0 };
    else if (b.mode === 'diagnosis') value = { action: b.allowed[0], reason: '按可用操作处理' };
    else if (b.mode === 'chat') value = '收到';
    else if (b.schema && b.planningSkill && process.env.PA_TEST_INTERVIEW && !b.clarifications)
      value = {
        status: 'QUESTION',
        summary: '已确定要优化程序。',
        reason: '目标影响执行与验收。',
        question: '希望优先优化延迟还是费用？',
      };
    else if (b.schema) value = example;
    else if (b.reviewSchema) value = { findings: [] };
    else if (b.plan) value = { verdict: 'PASS', feedback: [] };
    else if (b.repairDir) {
      if (!b.final || b.task.id !== 'report' || b.feedback.result !== 'FAIL')
        throw Error('unexpected repair');
      const dest = b.repairDir + '/report.md';
      const original = fs.readFileSync(dest, 'utf8');
      fs.writeFileSync(dest, original.replace('4.50', '3.50'));
      value = {
        status: 'READY',
        version: b.candidate.version,
        summary: '修正总金额',
        evidence: ['复算 1.00 + 2.50 = 3.50'],
      };
    } else if (b.candidate) {
      if (b.finalPlan) {
        const plan = JSON.parse(fs.readFileSync(b.finalPlan.file, 'utf8'));
        if (!reviewPlan) reviewPlan = b.finalPlan.content;
        if (
          JSON.stringify(reviewPlan) !== JSON.stringify(plan) ||
          !plan.tasks.some((t) => t.id === b.task.id && t.work === b.task.work)
        )
          throw Error('missing plan or task');
      }
      while (process.env.PA_TEST_VERIFY_GATE && !fs.existsSync(process.env.PA_TEST_VERIFY_GATE))
        await delay(25);
      const data = fs.readFileSync(
        (b.reviewDir ? b.reviewDir + '/' : '') + 'candidate/' + b.task.outputs[0],
        'utf8'
      );
      const correct = process.argv.includes('--chain')
        ? data === b.task.checks[0]
        : b.task.id === 'amounts'
          ? data === '1.00\n2.50\n'
          : b.task.id === 'units'
            ? data.includes('100 分')
            : data.includes('3.50') && data.includes('100 分');
      value = {
        version: b.candidate.version,
        ...(b.finalReport && correct ? { report: '已核对两项金额，合计 3.50 元。' } : {}),
        ...(b.finalPlan
          ? {
              goal: {
                status: correct ? 'PASS' : 'FAIL',
                evidence: correct
                  ? '对照任务目标逐项复核了实际金额或单位'
                  : '金额换算有误，目标未达成',
              },
            }
          : {}),
        items: b.checks.map((_, index) => ({
          index,
          status: correct ? 'PASS' : 'FAIL',
          evidence: correct
            ? '实际文件包含预期金额或换算关系'
            : b.final
              ? '合计应为 3.50，发现 4.50'
              : '第二行金额应为 2.50，发现 25.00',
        })),
      };
      if (process.env.PA_TEST_MISSING_CHECK && b.final && !b.coverageRetry) value.items.pop();
    } else {
      update({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: '开始处理。' },
      });
      update({
        sessionUpdate: 'tool_call',
        toolCallId: 'run',
        title: 'generate',
        status: 'in_progress',
      });
      while (process.env.PA_TEST_GATE && !fs.existsSync(process.env.PA_TEST_GATE)) await delay(30);
      await delay(350);
      let data;
      if (process.argv.includes('--chain')) {
        if (fs.existsSync('out')) throw Error('pre-existing output');
        const inputs = b.task.needs.map((k) => fs.readFileSync('inputs/' + k + '/out', 'utf8'));
        data = inputs.join('') + b.task.id;
      }
      if (b.task.id === 'amounts')
        data = b.attempt === 1 && !b.selfVerification ? '1.00\n25.00\n' : '1.00\n2.50\n';
      if (b.task.id === 'units') data = '1 元 = 100 分';
      if (b.task.id === 'report') {
        const nums = fs.readFileSync('inputs/amounts/values.csv', 'utf8').trim().split('\n');
        data =
          '# 样例金额\n\n' +
          fs.readFileSync('inputs/units/units.md', 'utf8') +
          '。\n\n' +
          nums.join(' + ') +
          ' = ' +
          nums.reduce((a, v) => a + Number(v), 0).toFixed(2) +
          ' 元。\n';
      }
      if (process.env.PA_TEST_FINAL_FAIL && b.task.id === 'report')
        data = data.replace('3.50', '4.50');
      if (process.env.PA_TEST_STALLED && b.task.id === 'amounts' && !b.feedback) {
        value = {
          status: 'BLOCKED',
          summary: '本地金额格式需要自查',
          evidence: ['单位格式不一致'],
        };
      } else if (process.env.PA_TEST_QUESTION && b.task.id === 'units' && !b.feedback) {
        value = {
          status: 'QUESTION',
          question: '请确认换算目标单位。',
          summary: '已核对原始分值。',
          evidence: [],
        };
      } else {
        fs.writeFileSync(b.task.outputs[0], data);
        value = {
          status: 'READY',
          ...(b.selfVerification
            ? {
                selfCheck: b.checks.map((_, index) => ({
                  index,
                  status: 'PASS',
                  evidence: '已核对 ' + b.task.outputs[0],
                })),
              }
            : {}),
          summary: b.task.work,
          evidence: [b.task.outputs[0]],
          procedure: { steps: ['复算金额并检查单位'], observations: '已检查交付文件' },
        };
      }
      update({ sessionUpdate: 'tool_call_update', toolCallId: 'run', status: 'completed' });
    }
    if (b.workDir) process.chdir(base);
    if (process.argv.includes('--denial-regression') && b.candidate && !b.repairDir) {
      brokenVerdict = value;
      update({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'invalid JSON' },
      });
      reply({ stopReason: 'end_turn' });
      continue;
    }
    const text = JSON.stringify(value);
    for (const part of [text.slice(0, 7), text.slice(7)])
      update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: part } });
    reply({ stopReason: 'end_turn' });
  } else if (id !== undefined) emit({ id, error: { code: -32601, message: 'not supported' } });
}
