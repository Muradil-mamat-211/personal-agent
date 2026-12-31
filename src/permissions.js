import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { snapshot } from './workspace.js';
import { sensitive } from './evidence.js';

function local(cwd, name) {
  if (!/^(?:\.\/)?[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(name)) return false;
  try {
    const file = path.join(cwd, name);
    return (
      !name.split('/').includes('..') &&
      !name.includes('/.') &&
      fs.realpathSync(file) === file &&
      fs.statSync(file).isFile() &&
      fs.statSync(file).nlink === 1
    );
  } catch {
    return false;
  }
}
function readCommand(cwd, line) {
  if (/^(?:ls(?: -[lah1]{1,4})?|date(?: -u)?|node (?:--version|-v)|pwd)$/.test(line)) return true;
  const words = line.split(/ +/);
  return (
    words[0] === 'wc' &&
    ['-l', '-c', '-w'].includes(words[1]) &&
    words.length > 2 &&
    words.slice(2).every((n) => local(cwd, n))
  );
}
function testArgs(cwd, line) {
  if (/^node --test(?: |$)/.test(line)) {
    const args = line.split(/ +/).slice(2);
    if (/^--test-reporter=(spec|tap)$/.test(args[0])) args.shift();
    if (args.length <= 24 && args.every((n) => local(cwd, n) && /\.(?:js|mjs|cjs)$/.test(n)))
      return ['--test', '--test-concurrency=1', ...args];
  }
  const evalArg = line.match(/^node -e (?:'([^']+)'|"([^"$\x60\\]+)")$/);
  if (evalArg) return ['-e', evalArg[1] ?? evalArg[2]];
}
function innerCommand(input) {
  const raw = input?.command ?? input?.CommandLine ?? input?.cmd;
  if (typeof raw !== 'string' || raw.length > 4096 || /[\r\n\0]/.test(raw) || sensitive(raw))
    return;
  // Never feed shell syntax back into a shell. Only use this adapter encoding
  // to classify a completed local check or extract isolated Node arguments.
  return raw.match(/^\/bin\/(?:ba)?sh -lc '([^']+)'$/)?.[1] ?? raw;
}
export function isLocalTest(tool, cwd) {
  const line = innerCommand(tool?.rawInput);
  if (!line || !cwd || tool?.kind !== 'execute') return false;
  return line.split(/ *; */).every((x) => {
    if (x.startsWith('node --test ')) return !!testArgs(cwd, x);
    const file = x.match(/^node ([A-Za-z0-9_./-]+\.test\.[cm]?js)$/)?.[1];
    return file && local(cwd, file);
  });
}
// Only the adapter's structured arguments can authorize a native read.
// Do not trust titles, shell wrappers, permanent grants or extra permissions.
export function permission(p, context) {
  const tc = p.toolCall ?? {},
    input = tc.rawInput;
  let allow = false,
    test;
  if (
    context?.role === 'worker' &&
    tc.kind === 'execute' &&
    input &&
    typeof input === 'object' &&
    Object.keys(input).every((k) => ['command', 'cwd', 'CommandLine', 'Cwd'].includes(k)) &&
    !(input.command && input.CommandLine) &&
    !(input.cwd && input.Cwd)
  ) {
    const cwd = context.cwd,
      supplied = input.cwd ?? input.Cwd ?? context.sessionCwd;
    const line = input.command ?? input.CommandLine;
    if (
      supplied === cwd &&
      typeof line === 'string' &&
      line.length <= 4096 &&
      !/[\r\n\0]/.test(line) &&
      !sensitive(line)
    ) {
      const segments = line.split(/ *&& */);
      allow = segments.length <= 5 && segments.every((x) => readCommand(cwd, x));
      if (!allow) test = testArgs(cwd, line);
    }
  }
  if (!allow && context?.role === 'worker' && tc.kind === 'execute') {
    const line = innerCommand(input);
    if (line) test = testArgs(context.cwd, line);
  }
  const option = (kind) =>
    p.options?.find((x) => x.kind === kind && typeof x.optionId === 'string');
  const grant = allow && option('allow_once'),
    choice = grant || option('reject_once');
  return {
    allowed: !!grant,
    test,
    outcome: choice ? { outcome: 'selected', optionId: choice.optionId } : { outcome: 'cancelled' },
  };
}

// A request for host privileges is never a reason to run project code on the
// host. Run only the requested check in a disposable, offline filesystem.
export async function isolatedCheck(cwd, args) {
  const bin = ['/usr/bin/bwrap', path.join(os.homedir(), '.local/lib/personal-agent/bwrap')].find(
    (x) => fs.existsSync(x)
  );
  if (!bin) return { status: 'unavailable' };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-check-'));
  try {
    snapshot(cwd, tmp);
    const opts = [
      '--cpu=25',
      '--nofile=256',
      '--fsize=16777216',
      '--nproc=64',
      '--',
      bin,
      '--unshare-all',
      '--new-session',
      '--die-with-parent',
      '--cap-drop',
      'ALL',
      '--ro-bind',
      '/usr/bin',
      '/usr/bin',
      '--ro-bind',
      '/usr/lib',
      '/usr/lib',
      '--symlink',
      'usr/lib',
      '/lib',
      '--symlink',
      'usr/bin',
      '/bin',
      '--ro-bind',
      '/usr/lib64',
      '/usr/lib64',
      '--symlink',
      'usr/lib64',
      '/lib64',
      '--dev',
      '/dev',
      '--proc',
      '/proc',
      '--tmpfs',
      '/tmp',
      '--bind',
      tmp,
      '/work',
      '--chdir',
      '/work',
      '--clearenv',
      '--setenv',
      'HOME',
      '/tmp',
      '--setenv',
      'PATH',
      '/usr/bin',
      '--setenv',
      'NODE_OPTIONS',
      '--max-old-space-size=160',
      '--',
      '/usr/bin/node',
      ...args,
    ];
    return await new Promise((resolve) =>
      execFile(
        '/usr/bin/prlimit',
        opts,
        { cwd: tmp, env: {}, timeout: 30000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 },
        (error, out, stderr) => {
          const text = (out + '\n' + stderr).trim();
          resolve({
            status: error ? 'failed' : 'completed',
            exitCode: error ? (error.code ?? null) : 0,
            output: sensitive(text) ? '[withheld]' : text.slice(-3500),
          });
        }
      )
    );
  } catch {
    return { status: 'unavailable' };
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true });
  }
}
