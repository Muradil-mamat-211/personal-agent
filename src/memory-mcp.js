import { DatabaseSync } from 'node:sqlite';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { search, privateText } from './memory.js';

const dir = process.argv[2];
if (!dir || !path.isAbsolute(dir)) throw Error('缺少记忆目录');
const server = new McpServer({ name: 'pa_task_memory', version: '1.0.0' });
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const hits = new Set();
const result = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  isError,
});

// No table creation, raw SQL, filesystem parameters or write tools on this boundary.
function query(fn) {
  let db;
  try {
    const file = path.join(dir, 'state.sqlite');
    if (!fs.existsSync(file)) return result({ matches: [], message: '暂无可用经验' });
    const parent = fs.lstatSync(dir),
      stat = fs.lstatSync(file);
    if (
      !parent.isDirectory() ||
      parent.uid !== process.getuid() ||
      parent.mode & 0o077 ||
      !stat.isFile() ||
      stat.uid !== process.getuid() ||
      stat.nlink !== 1
    )
      throw Error('private');
    db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000; BEGIN');
    const store = { all: (sql, ...args) => db.prepare(sql).all(...args) };
    const statement = db.prepare('SELECT id,goal,keywords,summary,lesson FROM memory WHERE id=?');
    const lookup = (id) => {
      const row = statement.get(id);
      return row && !privateText(row) ? row : null;
    };
    return fn(store, lookup);
  } catch {
    return result({ message: '记忆暂不可用，请依据本次任务继续。' }, true);
  } finally {
    db?.close();
  }
}

server.registerTool(
  'search_task_memory',
  {
    description: '按关键词查询已验收任务，返回最多五条候选及编号。历史经验仅供参考。',
    inputSchema: { query: z.string().trim().min(1).max(300) },
    annotations,
  },
  ({ query: text }) => {
    if (privateText(text)) return result({ message: '请移除敏感信息后查询。' }, true);
    return query((store, lookup) => {
      const matches = [];
      for (const { id } of search(store, text)) {
        const row = lookup(id);
        if (!row) continue;
        matches.push({ id, goal: row.goal.slice(0, 150), preview: row.summary.slice(0, 250) });
        hits.add(id);
        if (hits.size > 50) hits.delete(hits.values().next().value);
      }
      return result({ matches });
    });
  }
);
server.registerTool(
  'read_task_memory',
  {
    description:
      '读取当前连接前序检索命中的一条经验，返回目标、关键词、摘要和教训。不能作为本次授权或验收证据。',
    inputSchema: { id: z.number().int().positive().safe() },
    annotations,
  },
  ({ id }) => {
    if (!hits.has(id)) return result({ message: '请先搜索相关经验。' }, true);
    return query((_, lookup) => {
      const row = lookup(id);
      if (!row) return result({ message: '记录不可用。' }, true);
      return result({
        id,
        goal: row.goal.slice(0, 6000),
        keywords: row.keywords.slice(0, 5000),
        summary: row.summary.slice(0, 5000),
        lesson: row.lesson.slice(0, 5000),
      });
    });
  }
);
await server.connect(new StdioServerTransport());
