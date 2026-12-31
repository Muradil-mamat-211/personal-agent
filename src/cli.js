import { orchestrationSkill, codexController } from './controller.js';
import { totals, usageRows } from './ledger.js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Team, validate, allocationContext, assign, assignmentRows } from './contracts.js';
import { checkBundle, usage } from './evidence.js';
import { probe } from './acp.js';
import { openStore, err, diagnostic } from './store.js';
import { create, input, supervise, report, writeReport, reverify } from './pipeline.js';
import { manage } from './manager.js';
const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = process.env.PA_CONFIG ?? path.join(root, 'config');
const read = (name) => fs.readFileSync(path.join(cfg, name), 'utf8');
const [cmd, dir, ...args] = process.argv.slice(2);
async function main() {
  if (cmd === 'preview') {
    const team = Team.parse(JSON.parse(read('team.json')));
    const plan = validate(JSON.parse(fs.readFileSync(dir, 'utf8')), team);
    const context = allocationContext(plan, team, { orchestrationSkill: orchestrationSkill() });
    if (args[0]) {
      context.checkedAssignment = assign(plan, team, JSON.parse(fs.readFileSync(args[0], 'utf8')));
      context.assignment = assignmentRows(context.checkedAssignment);
    }
    console.log(JSON.stringify(context, null, 2));
    return;
  }
  if (cmd === 'doctor') {
    const team = Team.parse(JSON.parse(read('team.json')));
    for (const [name, a] of Object.entries(team.agents)) {
      if (!a.enabled) {
        console.log(name, 'disabled');
        continue;
      }
      try {
        console.log(
          name,
          a.enabled ? 'enabled' : 'disabled',
          await probe(a.command, dir === '--profiles' ? (a.profile ?? {}) : undefined)
        );
      } catch (e) {
        console.error(name, err(e));
        if (a.enabled) process.exitCode = 1;
      }
    }
    console.log(
      dir === '--profiles'
        ? '已检查会话创建和配置回读，未发起推理。'
        : '仅 ACP initialize，未核验账号、模型额度与运行权限。'
    );
    return;
  }
  if (!dir)
    throw Error(
      'node src/cli.js init|manager|serve|status|pause|resume|cancel|message|continue|retry-assignment DIR ...'
    );
  if (cmd !== 'init' && !fs.existsSync(path.join(dir, 'state.sqlite')))
    throw Error('未找到交办，请先 init');
  const s = openStore(dir);
  if (cmd === 'init') {
    const [request, source] = args;
    const skills = (process.env.PA_SKILLS ?? '')
      .split(',')
      .filter((k) => k && !['deep-interview', 'agent-orchestration'].includes(k))
      .map((k) => {
        if (!/^[a-zA-Z0-9_-]+$/.test(k)) throw Error('invalid skill');
        return fs.readFileSync(path.join(root, 'skills', k, 'SKILL.md'), 'utf8');
      });
    create(s, {
      request,
      source,
      team: Team.parse(JSON.parse(read('team.json'))),
      skills,
      seconds: Number(process.env.PA_SECONDS ?? 28800),
    });
    writeReport(s);
    console.log('已创建 ' + s.dir);
    return;
  }
  const m = s.state();
  if (!m) throw Error('必须先 init');
  if (cmd === 'recall') {
    if (!m.scope) throw Error('旧会话请使用原记忆入口');
    const { selectCases } = await import('./library.js');
    const agent = args[0] === 'full' ? null : args[0];
    if (agent !== null && !Object.hasOwn(m.team.agents, agent))
      throw Error('请指定 full 或执行者名称');
    const hits = selectCases(m.scope, agent, args.slice(1).join(' ') || m.request);
    console.log(
      JSON.stringify(
        hits.map((x) => ({ id: x.id, record: JSON.parse(x.text) })),
        null,
        2
      )
    );
    return;
  }
  if (cmd === 'assignment') {
    console.log(JSON.stringify(assignmentRows(m.tasks, m.plan), null, 2));
    return;
  }
  if (cmd === 'checkpoint') {
    console.log(JSON.stringify((await import('./decisions.js')).checkpoint(s), null, 2));
    return;
  }
  if (cmd === 'replies') {
    for (const row of s.all("SELECT data FROM events WHERE kind='assistant_reply' ORDER BY id")) {
      const data = JSON.parse(row.data);
      console.log(data.id, data.text ?? data.error);
    }
    return;
  }
  if (cmd === 'manager') return manage(s, m.team);
  if (cmd === 'serve') {
    if (m.controller === 'codex') return supervise(s, codexController(s));
    // Open the socket and reconcile jobs immediately, even on a cold SDK start.
    let loop, loading;
    const choose = async (...args) => {
      loading ??= import('./pi.js').then(({ piLoop }) => (loop = piLoop(s)));
      return (await loading)(...args);
    };
    choose.dispose = () => loop?.dispose();
    choose.abort = (role) => loop?.abort(role);
    return supervise(s, choose);
  }
  if (cmd === 'assistant') return (await import('./client.js')).attach(s);
  if (cmd === 'ask') {
    input(s, 'chat', 'main', args.join(' '));
    console.log('已提交给本次交办的主会话');
    return;
  }
  if (cmd === 'complete-review') return (await import('./pipeline.js')).completeReview(s, args[0]);
  if (cmd === 'reverify') {
    reverify(s, args[0], JSON.parse(fs.readFileSync(args[1], 'utf8')));
    writeReport(s);
    return;
  }
  if (cmd === 'status') {
    console.log(report(m, s));
    return;
  }
  if (cmd === 'usage') {
    console.log(
      JSON.stringify(
        {
          ...usage(s),
          perTask: totals(usageRows(s.db)),
        },
        null,
        2
      )
    );
    return;
  }
  if (cmd === 'evidence') {
    const target = m.tasks[args[0]];
    if (!target?.evidence) throw Error('此任务还没有已归集的证据');
    const j =
      target.review?.method === 'self'
        ? s.get(
            'SELECT body FROM handoff_proofs WHERE job=? AND version=?',
            target.job,
            target.manifest.version
          )
        : s.get(
            "SELECT body FROM jobs WHERE role='verify' AND target=? AND json_extract(body,'$.candidate.version')=? ORDER BY id DESC LIMIT 1",
            args[0],
            target.manifest.version
          );
    if (!j) throw Error('未找到对应验收任务');
    checkBundle(target, j);
    console.log(
      JSON.stringify(
        args[1] === '--details' ? JSON.parse(j.body).executionEvidence : target.evidence,
        null,
        2
      )
    );
    return;
  }
  if (cmd === 'jobs') {
    console.table(s.all('SELECT id,agent,role,target,status,error FROM jobs ORDER BY id'));
    return;
  }
  if (cmd === 'events') {
    console.log(
      s.all('SELECT id,kind,target,time FROM events ORDER BY id DESC LIMIT 40').reverse()
    );
    return;
  }
  if (cmd === 'export') {
    writeReport(s);
    return;
  }
  input(s, cmd, args[0] ?? '', args.slice(1).join(' '));
  console.log('已入队，执行结果以 events 为准。');
}
main().catch((e) => {
  console.error(diagnostic(e));
  process.exitCode = 1;
});
