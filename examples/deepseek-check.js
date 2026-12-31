// Run only the Personal Agent assignment step. No ACP workers or planning calls.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';
import { allocate } from '../src/pipeline.js';
import { Team, validate } from '../src/contracts.js';

const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const team = Team.parse(JSON.parse(read('config/claude/team.json')));
const plan = validate(JSON.parse(read('examples/plan.json')), team);
const memory = read('skills/agent-orchestration/SKILL.md');
const variants = [['默认偏好', memory]];
if (process.argv.includes('--compare')) {
  variants.push([
    '指定写作偏好',
    memory + '\n- 本次最终报告优先交给 Claude Code，前两项仍按能力匹配。',
  ]);
}
async function check() {
  const file =
    process.env.PA_DEEPSEEK_KEY_FILE ||
    path.join(os.homedir(), '.config/pi-perception/deepseek.key');
  const key = process.env.DEEPSEEK_API_KEY?.trim() || fs.readFileSync(file, 'utf8').trim();
  if (!key) throw Error('未找到 DeepSeek 密钥');
  const auth = {
    headers: { Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(9000),
    redirect: 'error',
  };
  const response = await fetch('https://api.deepseek.com/user/balance', auth);
  if (!response.ok) throw Error('余额接口返回 HTTP ' + response.status);
  if ((await response.json()).is_available === false) {
    throw Error('DeepSeek 余额不可用，未发起新的付费推理。');
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-assignment-'));
  try {
    // A private Pi profile ensures the built-in DeepSeek provider is used.
    Object.assign(process.env, {
      PI_CODING_AGENT_DIR: path.join(temp, 'profile'),
      PI_OFFLINE: '1',
      PA_PROVIDER: 'deepseek',
      PA_MODEL: 'deepseek-flash',
      DEEPSEEK_API_KEY: key,
    });
    const { chooseWithPi } = await import('../src/pi.js');
    for (const [i, [variant, memo]] of variants.entries()) {
      const s = openStore(path.join(temp, String(i)));
      try {
        s.save({
          request: '汇总 100 和 250 分，换算为元并提交报告',
          team,
          plan,
          memory: memo,
          phase: 'ASSIGN',
          tasks: {},
          deadline: Date.now() + 60000,
        });
        const start = Date.now();
        await allocate(s, (req) => chooseWithPi(s, req));
        const m = s.state();
        if (m.phase !== 'WORK') throw Error(m.error?.replaceAll(key, '[redacted]') || '分配失败');
        console.log(
          JSON.stringify(
            {
              variant,
              model: process.env.PA_MODEL,
              ms: Date.now() - start,
              choices: JSON.parse(s.get("SELECT data FROM events WHERE kind='assignment'").data),
            },
            null,
            2
          )
        );
      } finally {
        s.db.close();
      }
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
check().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
