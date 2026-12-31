// Real Pi SDK + test-only local OpenAI streaming endpoint + independent ACP peers.
import { openStore } from '../src/store.js';
import { create, input } from '../src/pipeline.js';
import { Team } from '../src/contracts.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
const root = fileURLToPath(new URL('..', import.meta.url));
const team = Team.parse(JSON.parse(fs.readFileSync(path.join(root, 'config/claude/team.json'))));
for (const a of Object.values(team.agents))
  a.command = [process.execPath, path.join(root, 'tests/fake-acp.js')];
const dir = fs.mkdtempSync('/tmp/personal-demo-');
const s = openStore(dir);
const config = path.join(dir, 'pi');
fs.mkdirSync(config);
let calls = 0;
const observations = [];
const mock = http.createServer(async (req, res) => {
  let data = '';
  for await (const chunk of req) data += chunk;
  if (!req.url.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  const choices = [
    { task: 'units', agent: 'claude', needs: [], reason: '调研和单位说明符合 claude 的偏好' },
    { task: 'amounts', agent: 'codex', needs: [], reason: '需要测试能力，可与单位调研并行' },
    {
      task: 'report',
      agent: 'codex',
      needs: ['amounts', 'units'],
      reason: '复用金额计算的专长完成集成，任务材料通过版本传递',
    },
  ];
  const { messages, tools } = JSON.parse(data);
  const last = messages.filter((m) => m.role === 'user').at(-1);
  const current = JSON.parse(
    typeof last.content === 'string' ? last.content : last.content[0].text
  );
  const chat = current.mode === 'chat';
  const answering = current.mode === 'question';
  const diagnosis = current.mode === 'diagnosis';
  observations.push({
    tools: tools?.map((t) => t.function.name) ?? [],
    assignment: data.includes('agentMemory') && data.includes('candidates'),
    chat: data.includes('两个任务正在运行'),
  });
  calls++;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const [delta, finish_reason] of [
    [
      {
        role: 'assistant',
        content: chat
          ? '两个任务正在运行'
          : JSON.stringify(
              diagnosis
                ? { action: 'SELF_CHECK', reason: '检查本地格式' }
                : answering
                  ? { index: 0 }
                  : choices
            ),
      },
      null,
    ],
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
fs.writeFileSync(
  config + '/models.json',
  JSON.stringify({
    providers: {
      localtest: {
        api: 'openai-completions',
        baseUrl: 'http://127.0.0.1:' + mock.address().port + '/v1',
        apiKey: 'offline',
        models: [{ id: 'fixture', contextWindow: 32768, maxTokens: 1024 }],
      },
    },
  })
);
const env = {
  ...process.env,
  PI_OFFLINE: '1',
  PI_CODING_AGENT_DIR: config,
  PA_TEST_QUESTION: '1',
  PA_TEST_STALLED: '1',
  PA_TEST_FINAL_FAIL: '1',
  PA_TEST_GATE: path.join(dir, 'continue-workers'),
  PA_PROVIDER: 'localtest',
  PA_MODEL: 'fixture',
};
create(s, {
  request: '汇总 100 和 250 分，换算为元并提交报告',
  team,
  controller: 'pi',
  memory: fs.readFileSync(root + '/skills/agent-orchestration/SKILL.md', 'utf8'),
  mode: 'demo',
  seconds: 100,
});
const host = spawn(process.execPath, [root + '/src/host.js', dir], { env, stdio: 'inherit' });
async function wait(condition) {
  for (let count = 0; count < 600; count++) {
    if (condition()) return;
    if (host.exitCode !== null) throw Error('演练进程已停止 ' + host.exitCode);
    await delay(60);
  }
  throw Error('timeout ' + s.state().phase);
}
console.log('Demo directory', dir);
try {
  await wait(() => s.get("SELECT count(*) n FROM events WHERE kind='tool_call'").n >= 2);
  input(s, 'chat', 'main', '当前进度如何？');
  await wait(() => s.get("SELECT id FROM events WHERE kind='assistant_reply'"));
  assert.equal(
    JSON.parse(s.get("SELECT data FROM events WHERE kind='assistant_reply'").data).text,
    '两个任务正在运行'
  );
  const pid = JSON.parse(s.get("SELECT data FROM events WHERE kind='controller_started'").data).pid;
  assert(fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').includes(dir));
  process.kill(pid, 'SIGKILL');
  await wait(() => s.get("SELECT id FROM events WHERE kind='service_restart'"));
  fs.writeFileSync(env.PA_TEST_GATE, 'ok');
  await wait(
    () => s.get("SELECT count(*) n FROM jobs WHERE role='worker' AND status='DONE'").n === 2
  );
  await wait(() => s.get("SELECT id FROM events WHERE kind='controller_recovered'"));
  assert.equal(s.get("SELECT count(*) n FROM events WHERE kind='service_restart'").n, 1);
  console.log('Controller automatically recovered. Original workers finished.');
  await wait(() => s.state().phase === 'DONE');
  const m = s.state(),
    r = m.tasks.report;
  const planning = s.all(
    "SELECT role,sid FROM jobs WHERE role IN ('planner','critic') ORDER BY id"
  );
  assert.deepEqual(
    planning.map((j) => j.role),
    ['planner', 'critic', 'planner']
  );
  assert.equal(planning[0].sid, planning[2].sid);
  assert.notEqual(planning[0].sid, planning[1].sid);
  const jobs = s.all("SELECT * FROM jobs WHERE role='worker' AND target='amounts' ORDER BY id");
  assert.equal(jobs.length, 3);
  assert.equal(new Set(jobs.map((j) => j.sid)).size, 1);
  assert.match(JSON.parse(jobs[1].body).feedback, /自诊/);
  assert.equal(JSON.parse(jobs[2].body).feedback.result, 'FAIL');
  assert.equal(calls, 4);
  assert(observations.every((o) => o.assignment));
  assert(observations[2].chat && observations[3].chat);
  assert(observations[1].tools.includes('get_task_status'));
  assert(
    !observations[0].tools.length && !observations[2].tools.length && !observations[3].tools.length
  );
  assert.equal(
    s.get("SELECT count(*) n FROM pi_entries WHERE json_extract(entry,'$.type')='session'").n,
    1
  );
  assert.equal(s.get("SELECT count(*) n FROM decisions WHERE status='APPLIED'").n, 4);
  const unitJobs = s.all("SELECT * FROM jobs WHERE role='worker' AND target='units' ORDER BY id");
  assert.equal(unitJobs.length, 2);
  assert.equal(unitJobs[0].sid, unitJobs[1].sid);
  assert.match(JSON.parse(unitJobs[1].body).feedback, /换算为元/);
  for (const kind of ['worker_question', 'worker_answer', 'question_lookup'])
    assert.equal(s.get('SELECT count(*) n FROM events WHERE kind=?', kind).n, 1);
  assert.equal(m.tasks.amounts.attempt, 2);
  assert.equal(s.get("SELECT COUNT(*) n FROM jobs WHERE role='verify'").n, 6);
  assert.equal(r.repairs.length, 1);
  assert.equal(r.review.result, 'PASS');
  assert.equal(r.review.version, r.repairs[0].version);
  assert.equal(s.get("SELECT COUNT(*) n FROM events WHERE kind='verifier_repaired'").n, 1);
  assert(fs.readFileSync(dir + '/reviews/report-1/candidate/report.md', 'utf8').includes('4.50'));
  const reportJob = s.get("SELECT * FROM jobs WHERE role='worker' AND target='report'");
  assert.equal(reportJob.sid, jobs[0].sid);
  assert.notEqual(reportJob.cwd, jobs[0].cwd);
  assert(fs.readFileSync(reportJob.cwd + '/report.md', 'utf8').includes('4.50'));
  assert(fs.readFileSync(dir + '/reviews/report-2/candidate/report.md', 'utf8').includes('3.50'));
  assert(fs.readFileSync(dir + '/REPORT.md', 'utf8').includes('同一验收会话'));
  assert.equal(s.get("SELECT COUNT(*) n FROM events WHERE kind='memory_saved'").n, 0);
  assert.equal(s.get("SELECT COUNT(DISTINCT sid) n FROM jobs WHERE role='verify'").n, 1);
  assert.equal(s.get("SELECT COUNT(DISTINCT cwd) n FROM jobs WHERE role='verify'").n, 1);
  assert.equal(r.manifest.upstreams[0], m.tasks.amounts.manifest.version);
  assert.equal(s.get("SELECT COUNT(*) n FROM jobs WHERE role='worker' AND target='report'").n, 1);
  const out = fs.readFileSync(
    dir + '/artifacts/report/' + r.manifest.version + '/report.md',
    'utf8'
  );
  assert(out.includes('3.50'));
  console.log('One Pi session, four turns. Assignment, chat, question and diagnosis verified.');
  console.log(out, dir + '/REPORT.md');
  if (host.exitCode === null) await once(host, 'exit');
  assert.equal(host.exitCode, 0);
} finally {
  if (host.exitCode === null && !host.signalCode) host.kill('SIGTERM');
  mock.close();
  s.db.close();
}
