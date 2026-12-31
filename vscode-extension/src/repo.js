'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function isPersonalAgentRepo(dir) {
  if (!dir) return false;
  try {
    return (
      fs.existsSync(path.join(dir, 'pa')) &&
      fs.existsSync(path.join(dir, 'src', 'web.js')) &&
      fs.existsSync(path.join(dir, 'config', 'team.json'))
    );
  } catch {
    return false;
  }
}

function detectRepoPath(vscode, configuredPath) {
  if (configuredPath && isPersonalAgentRepo(configuredPath)) {
    return path.resolve(configuredPath);
  }
  const folders = vscode.workspace.workspaceFolders || [];
  for (const folder of folders) {
    const fsPath = folder.uri?.fsPath;
    if (isPersonalAgentRepo(fsPath)) return fsPath;
  }
  return '';
}

function detectTasksDir(configuredTasksDir, serverUrl) {
  if (configuredTasksDir && String(configuredTasksDir).trim()) {
    return path.resolve(String(configuredTasksDir).trim());
  }
  let port = '3108';
  try {
    port = new URL(serverUrl).port || port;
  } catch {
    // Keep default port.
  }
  const home = os.homedir();
  const candidate =
    port === '3108'
      ? path.join(home, '.local', 'state', 'personal-agent-duo')
      : path.join(home, '.local', 'state', 'personal-agent');
  return candidate;
}

function detectTeamConfigPath(repoPath, serverUrl) {
  if (!repoPath) return '';
  let port = '3108';
  try {
    port = new URL(serverUrl).port || port;
  } catch {
    // Keep default port.
  }
  const duoCfg = path.join(repoPath, 'config', 'duo', 'team.json');
  const baseCfg = path.join(repoPath, 'config', 'team.json');
  if (port === '3108' && fs.existsSync(duoCfg)) return duoCfg;
  return fs.existsSync(baseCfg) ? baseCfg : '';
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function runInTerminal(vscode, { name, cwd, command }) {
  const terminal = vscode.window.createTerminal({ name, cwd: cwd || undefined });
  terminal.show(true);
  terminal.sendText(command, true);
  return terminal;
}

module.exports = {
  isPersonalAgentRepo,
  detectRepoPath,
  detectTasksDir,
  detectTeamConfigPath,
  shellQuote,
  runInTerminal,
};
