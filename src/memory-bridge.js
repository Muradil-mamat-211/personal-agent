import { fileURLToPath } from 'node:url';
import { memoryDir } from './memory.js';

// ACP v1 represents local stdio servers with command/args/env and no type tag.
export function memoryServers(m, j) {
  if (m.mode !== 'live' || j.agent !== 'codex' || !m.codexMemoryRoles?.includes(j.role)) return [];
  return [
    {
      name: 'pa_task_memory',
      command: process.execPath,
      args: [fileURLToPath(new URL('./memory-mcp.js', import.meta.url)), memoryDir()],
      env: [],
    },
  ];
}
