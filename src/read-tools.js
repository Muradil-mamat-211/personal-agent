import { Type as T } from 'typebox';
import { search, memoryStore } from './memory.js';

export function readTools(s) {
  const tool = (name, description, params, read) => ({
    name,
    label: name,
    description,
    parameters: T.Object(params, { additionalProperties: false }),
    async execute(call, args) {
      return {
        content: [{ type: 'text', text: JSON.stringify(read(args) ?? null).slice(0, 5000) }],
        details: { call },
      };
    },
  });
  const withMemory = (fn) => {
    if (s.state().mode !== 'live') return [];
    const db = memoryStore();
    try {
      return fn(db);
    } finally {
      db.db.close();
    }
  };
  const task = T.String({ minLength: 1, maxLength: 41 });
  return [
    tool('get_task_status', '查询当前任务详情', { task }, (a) => s.state().tasks[a.task]),
    tool(
      'read_transcript',
      '查看指定任务最近十二条事件',
      { task, before: T.Optional(T.Integer({ minimum: 1 })) },
      (a) =>
        s.all(
          'SELECT id,kind,substr(data,1,350) detail FROM events WHERE target=? AND id<? ORDER BY id DESC LIMIT 12',
          a.task,
          a.before ?? Number.MAX_SAFE_INTEGER
        )
    ),
    tool(
      'search_task_memory',
      '查找经验',
      { query: T.String({ minLength: 1, maxLength: 300 }) },
      (a) => withMemory((store) => search(store, a.query))
    ),
    tool('read_task_memory', '按编号读取经验', { id: T.Integer({ minimum: 1 }) }, (a) =>
      withMemory((store) => store.get('SELECT * FROM memory WHERE id=?', a.id))
    ),
  ];
}
