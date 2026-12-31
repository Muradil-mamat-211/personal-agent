// Foreground and local web launches keep sibling services alive independently.
// systemd still runs each service directly.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { openStore } from './store.js';
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
if (!dir || !fs.existsSync(path.join(dir, 'state.sqlite'))) throw Error('请先 init');
const s = openStore(dir);
const cli = fileURLToPath(new URL('cli.js', import.meta.url));
const children = new Set();
let stopping = false;
function stop() {
  stopping = true;
  for (const c of children) c.kill('SIGTERM');
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
async function run(role) {
  let failures = [];
  while (!stopping) {
    const child = spawn(process.execPath, [cli, role, dir], { stdio: 'inherit' });
    children.add(child);
    const { code, signal } = await new Promise((resolve) => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
      child.once('error', () => resolve({ code: 1 }));
    });
    children.delete(child);
    if (stopping || code === 0) return;
    failures = failures.filter((t) => Date.now() - t < 120000);
    failures.push(Date.now());
    if (failures.length > 3) {
      s.log('needs_attention', 'main', { role, reason: '服务反复异常退出，需检查后再启动' });
      process.exitCode = 1;
      stop();
      return;
    }
    s.log('service_restart', 'main', { role, code, signal, attempt: failures.length });
    await delay(500 * 2 ** (failures.length - 1));
  }
}
await Promise.all([run('manager'), run('serve')]);
s.db.close();
