// Explicit paid smoke test. Only the controller receives DeepSeek credentials.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { openStore } from '../src/store.js';
import { Team } from '../src/contracts.js';
import { create, writeReport } from '../src/pipeline.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const key =
  process.env.DEEPSEEK_API_KEY?.trim() ||
  fs
    .readFileSync(
      process.env.PA_DEEPSEEK_KEY_FILE ||
        path.join(os.homedir(), '.config/pi-perception/deepseek.key'),
      'utf8'
    )
    .trim();
const team = Team.parse(JSON.parse(fs.readFileSync(root + '/config/claude/team.json')));
for (const [name, a] of Object.entries(team.agents)) a.enabled = name === 'codex';
team.parallel = 1;
team.codexEvidence = true;
team.turnSeconds = 150;
team.maxRework = 1;
const base = process.env.PA_TASKS || path.join(os.homedir(), '.local/state/personal-agent');
fs.mkdirSync(base, { recursive: true, mode: 0o700 });
const dir = fs.mkdtempSync(path.join(base, 'critic-'));
const s = openStore(dir);
console.log('STATE', dir);
const request =
  '把 100 分与 250 分换算为元并出具中文汇总报告。先交付 values.csv（无表头，原顺序每行一个元金额），再由独立的下游任务读取该文件，交付 report.md。报告写明换算关系、两条原始分值及其对应元金额，并列出合计（元）。所有元金额保留两位小数。只在各自工作目录内操作，禁止联网。';
create(s, {
  request,
  team,
  memory: fs.readFileSync(root + '/skills/agent-orchestration/SKILL.md', 'utf8'),
  planner: 'pi',
  seconds: 480,
});
writeReport(s);
const children = [];
try {
  for (const cmd of ['manager', 'serve']) {
    const env = { ...process.env };
    delete env.DEEPSEEK_API_KEY;
    delete env.PA_DEEPSEEK_KEY_FILE;
    if (cmd === 'manager') {
      env.CODEX_SQLITE_HOME ||= path.join(base, '.codex-sqlite');
      fs.mkdirSync(env.CODEX_SQLITE_HOME, { recursive: true, mode: 0o700 });
    }
    if (cmd === 'serve')
      Object.assign(env, {
        PI_CODING_AGENT_DIR: dir + '/pi',
        PI_OFFLINE: '1',
        PA_PROVIDER: 'deepseek',
        PA_MODEL: 'deepseek-flash',
        DEEPSEEK_API_KEY: key,
      });
    const c = spawn(process.execPath, [root + '/src/cli.js', cmd, dir], { env, stdio: 'inherit' });
    children.push(c);
  }
  for (;;) {
    const m = s.state();
    if (['DONE', 'CANCELLED', 'EXPIRED', 'BLOCKED'].includes(m.phase)) {
      if (m.phase === 'DONE') {
        const controller = children[1];
        if (controller.exitCode === null && !controller.signalCode)
          await new Promise((resolve) => controller.once('exit', resolve));
        if (controller.exitCode !== 0) throw Error('控制器收尾异常');
      }
      console.log('END', m.phase, m.error ?? '');
      if (m.phase !== 'DONE') process.exitCode = 1;
      break;
    }
    if (children.some((c) => c.exitCode !== null || c.signalCode))
      throw Error('服务提前退出，检查任务状态');
    await sleep(600);
  }
} finally {
  for (const c of children) if (c.exitCode === null && !c.signalCode) c.kill('SIGTERM');
  writeReport(s);
  s.db.close();
}
