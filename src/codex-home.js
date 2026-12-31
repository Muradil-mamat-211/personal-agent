import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultCodexHome() {
  return path.join(os.homedir(), '.codex');
}

// Keep Personal Agent's Codex sessions out of the user's personal ~/.codex
// chat history unless CODEX_HOME or PA_CODEX_HOME explicitly selects a path.
export function isolatedCodexHome() {
  const override = process.env.PA_CODEX_HOME?.trim();
  if (override) {
    return override === 'default' ? defaultCodexHome() : path.resolve(override);
  }
  if (process.env.CODEX_HOME?.trim()) {
    return path.resolve(process.env.CODEX_HOME.trim());
  }
  return path.join(os.homedir(), '.local', 'state', 'personal-agent-duo', 'codex-home');
}

export function codexHomes() {
  const primary = isolatedCodexHome();
  const base = defaultCodexHome();
  if (process.env.CODEX_HOME?.trim() && !process.env.PA_CODEX_HOME?.trim()) {
    return [primary];
  }
  return primary === base ? [base] : [primary, base];
}

// Never read or copy auth.json contents; only link existing config/auth files
// into the isolated CODEX_HOME so both personal and PA sessions share login.
export function ensureIsolatedCodexHome() {
  const target = isolatedCodexHome();
  const base = defaultCodexHome();
  if (target === base) return target;
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  for (const name of ['auth.json', 'config.toml', 'skills']) {
    const src = path.join(base, name);
    const dst = path.join(target, name);
    if (!fs.existsSync(src)) continue;
    let stat;
    try {
      stat = fs.lstatSync(dst);
    } catch {
      fs.symlinkSync(src, dst);
      continue;
    }
    if (stat.isSymbolicLink() && !fs.existsSync(dst)) {
      fs.unlinkSync(dst);
      fs.symlinkSync(src, dst);
    }
  }
  return target;
}

export function isCodexAcpCommand(command) {
  return Array.isArray(command) && command.length > 0 && path.basename(String(command[0])) === 'codex-acp';
}
