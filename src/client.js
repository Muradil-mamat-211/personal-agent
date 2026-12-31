import readline from 'node:readline';
import { input, report } from './pipeline.js';
export function attach(s) {
  const m = s.state();
  console.log(report(m));
  if (['DONE', 'CANCELLED', 'EXPIRED'].includes(m.phase)) return;
  console.log(
    '已连接交办收件箱。由 serve 处理消息。支持 /status /pause /resume /clarify JOB_ID 回答 /message TASK 内容 /continue TASK 内容 /exit'
  );
  const cli = readline.createInterface({ input: process.stdin, output: process.stdout });
  let after = s.get('SELECT coalesce(max(id),0) id FROM events').id;
  const timer = setInterval(() => {
    for (const row of s.all(
      "SELECT id,kind,target,data FROM events WHERE id>? AND kind IN ('assistant_reply','planner_question','needs_attention','diagnosed','progress','control_rejected','state') ORDER BY id",
      after
    )) {
      after = row.id;
      const data = JSON.parse(row.data);
      if (row.kind === 'planner_question')
        console.log(
          data.summary +
            '\n' +
            data.reason +
            '\n' +
            data.question +
            '\n/clarify ' +
            data.job +
            ' 你的回答'
        );
      else if (row.kind === 'assistant_reply') console.log(data.text ?? data.error);
      else if (row.kind !== 'state') console.log(row.kind, row.target, data);
      else if (['DONE', 'CANCELLED', 'EXPIRED'].includes(data.phase)) {
        console.log(report(s.state()));
        cli.close();
        return;
      }
    }
  }, 500);
  cli.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    if (text === '/exit') return cli.close();
    if (text === '/status') return console.log(report(s.state()));
    if (['/pause', '/resume'].includes(text)) return input(s, text.slice(1));
    const match = text.match(/^\/(message|continue|clarify)\s+(\S+)\s+(.+)$/);
    if (match) return input(s, ...match.slice(1));
    if (text.startsWith('/')) return console.error('未知命令');
    input(s, 'chat', 'main', text);
  });
  cli.on('close', () => clearInterval(timer));
}
