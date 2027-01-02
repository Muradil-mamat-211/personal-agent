(() => {
  'use strict';
  if (window.AgentMascot) {
    window.AgentMascot.THREE_URL =
      window.__PA_BRIDGE__?.threeUrl || '/vendor/three.module.min.js';
    window.AgentMascot.adaptive = false;
  }
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const el = (id) => document.getElementById(id);
  const h = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );

  /* ─────────────────────────── Icons & Marks ─────────────────────────── */
  const icons = {
    menu: 'M3 6h18M3 12h13M3 18h18',
    close: 'M6 6l12 12M6 18 18 6',
    panel: 'M3 5a1 1 0 011-1h16a1 1 0 011 1v14a1 1 0 01-1 1H4a1 1 0 01-1-1zM9 4v16',
    side: 'M3 5a1 1 0 011-1h16a1 1 0 011 1v14a1 1 0 01-1 1H4a1 1 0 01-1-1zM15 4v16',
    plus: 'M5 12h14M12 5v14',
    new: 'M12 4H6a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2v-6M18 3l3 3-10 10-4 1 1-4z',
    search: 'M18 10.5a7.5 7.5 0 11-15 0 7.5 7.5 0 1115 0zM16 16l5 5',
    clock: 'M21 12a9 9 0 11-18 0 9 9 0 1118 0zM12 7v5l3 2',
    bot: 'M5 7h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2ZM12 7V3H9m-1 9v3m8-3v3M1 12v3m22-3v3',
    book: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    chat: 'M20.5 11a8.5 8.5 0 01-8.5 8.5 9.5 9.5 0 01-4.2-.95L3 20l1.5-4.6A8.5 8.5 0 1120.5 11z',
    check: 'm5 12 4 4 10-10',
    done: 'M21 12a9 9 0 11-18 0 9 9 0 1118 0zm-13 0 3 3 5-6',
    pause: 'M8 5v14m8-14v14',
    play: 'M7 4v16l13-8z',
    stop: 'M6 6h12v12H6z',
    alert: 'M21 12a9 9 0 11-18 0 9 9 0 1118 0zM12 7v6m0 3v.1',
    spin: 'M20 12a8 8 0 11-8-8',
    wait: 'M20 12a8 8 0 11-16 0 8 8 0 1116 0',
    phone: 'M7 2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2Zm4 17h2',
    server:
      'M5 4h14a2 2 0 012 2v3a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2ZM5 14h14a2 2 0 012 2v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 012-2ZM7 7.5h.5M7 17h.5',
    sun: 'M16 12a4 4 0 11-8 0 4 4 0 118 0zM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
    moon: 'M20.5 14a9 9 0 01-10.6-11A9 9 0 1020.5 14z',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    arrow: 'M12 20V4m-7 7 7-7 7 7',
    right: 'm9 6 6 6-6 6',
    down: 'm6 9 6 6 6-6',
    more: 'M5 12h.1M12 12h.1M19 12h.1',
    dl: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    copy: 'M9 9h11v12H9zM5 15H3V3h12v2',
    file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
    folder: 'M3 6a1 1 0 011-1h5l2 2h9a1 1 0 011 1v11H3z',
    chart: 'M4 4v16h16M8 15v-3m5 3V6m5 9V9',
    code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    branch: 'M5 3h5v5H5zM14 16h5v5h-5zM5 16h5v5H5zM7.5 8v8m0-4h9v4',
    kanban: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v11h-4z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    plan: 'M4 5h3v3H4zM4 11h3v3H4zM4 17h3v3H4zM11 6.5h9M11 12.5h9M11 18.5h9',
    wave: 'M2 12h5l3-8 4 16 3-8h5',
    terminal: 'M4 6l6 6-6 6m9 0h7',
    globe: 'M21 12a9 9 0 11-18 0 9 9 0 1118 0zM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18z',
    shield: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5zM8 12l3 3 5-6',
    refresh: 'M20 6v5h-5M4 18v-5h5M20 10A8 8 0 005 8M4 14a8 8 0 0015 2',
    sparkle: 'M10 3c.7 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9Zm9-1v6m-3-3h6',
    home: 'm3 10 9-7 9 7v10a2 2 0 01-2 2h-4v-6h-6v6H5a2 2 0 01-2-2z',
    studio: 'M3 20V9l9-5 9 5v11M3 20h18M9 20v-6h6v6M8 11h.01M16 11h.01',
    send: 'M21 3 3 10l8 3 3 8zM11 13 21 3',
    table: 'M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 10h18M10 10v11',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 100-6 3 3 0 000 6z',
    zap: 'M13 2 3 14h9l-1 8 10-12h-9z',
    layers: 'm12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
    snow: 'M12 2v20M4.93 4.93l14.14 14.14M2 12h20M4.93 19.07 19.07 4.93M10 4l2 2 2-2M10 20l2-2 2 2M4 10l2 2-2 2M20 10l-2 2 2 2',
    sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14',
  };

  const svg = (body, size = 18, view = '0 0 24 24', cls = '') =>
    `<svg aria-hidden="true"${cls ? ` class="${cls}"` : ''} width="${size}" height="${size}" viewBox="${view}" fill="none" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const i = (key, size = 18) =>
    svg(
      `<path d="${icons[key] || icons.file}" stroke="currentColor" stroke-width="${
        key === 'more' ? 3.5 : 1.85
      }" stroke-linecap="round" stroke-linejoin="round"/>`,
      size
    );
  const logo = (size = 28) =>
    svg(
      `<path d="M20 136V32h28l42 51 42-51h28v104h-28V76l-42 51-42-51v60Z" fill="#2DD4BF" stroke="#0F172A" stroke-linejoin="round" stroke-width="5"/>` +
        `<path d="M37 119V51h6l47 57 47-57h6v68" fill="none" stroke="#F8FAFC" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"/>` +
        `<path class="m-star-amber" d="m145 8 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#F59E0B"/>` +
        `<path class="m-star-white" d="m165 39 2.5 6.5L174 48l-6.5 2.5L165 57l-2.5-6.5L156 48l6.5-2.5Z" fill="#F8FAFC" stroke="#0F172A" stroke-width="1.5"/>`,
      size,
      '0 0 180 160',
      'm-monogram'
    );

  const names = {
    codex: 'Codex',
    claude: 'Claude Code',
    antigravity: 'Antigravity',
    pi: 'Pi',
    main: '主控台',
  };
  const agentColors = {
    codex: { coat: '#2D3442', hair: '#1B1F27', badge: '#54688A', screen: '#6CA6FF' },
    antigravity: { coat: '#2F6FDE', hair: '#1F3A68', badge: '#29B483', screen: '#6BD4FF' },
    claude: { coat: '#D96B38', hair: '#52291A', badge: '#F2A154', screen: '#FFC38B' },
    pi: { coat: '#1D8461', hair: '#133E30', badge: '#65D7AC', screen: '#7BE8BC' },
    main: { coat: '#C84E2C', hair: '#2D211A', badge: '#F2B86B', screen: '#FFD19A' },
  };
  const name = (k) => names[k] || k || '主控';
  const mark = (k, s = 26) => {
    if (k === 'main') return logo(s);
    const key = h(k || 'pi');
    let glyph;
    if (k === 'antigravity') {
      glyph = svg(
        '<path d="M3 18C7 18 7 6 12 6s5 12 9 12" stroke="#3992f0" stroke-width="3.4" stroke-linecap="round"/><path d="M3 18q2 0 3-3" stroke="#27ba83" stroke-width="3.4" stroke-linecap="round"/><path d="M10 6.9Q15 3 18 15" stroke="#e95b4c" stroke-width="3.4" stroke-linecap="round"/><path d="M18 15q1 3 3 3" stroke="#f7b42d" stroke-width="3.4" stroke-linecap="round"/>',
        Math.round(s * 0.72)
      );
    } else if (k === 'codex') {
      glyph = i('terminal', Math.round(s * 0.56));
    } else if (k === 'pi') {
      glyph = `<span style="font-size:${Math.round(s * 0.56)}px;line-height:1">π</span>`;
    } else {
      glyph = i('sparkle', Math.round(s * 0.58));
    }
    return `<span class="agent ${key}" style="width:${s}px;height:${s}px">${glyph}</span>`;
  };

  /* ─────────────────────────── State & Helpers ─────────────────────────── */
  const sheet = el('sheet'),
    paletteEl = el('palette'),
    text = el('input'),
    box = el('scroll');
  const narrow = () => matchMedia('(max-width: 800px)').matches;
  const button = (action, label, icon, cls = '', tail = '') =>
    `<button type="button" data-do="${h(action)}" class="${cls}">${
      icon ? i(icon, 16) : ''
    }${h(label)}${tail}</button>`;
  const ico = (action, label, icon, cls = '') =>
    `<button type="button" class="icon ${cls}" title="${h(label)}" aria-label="${h(
      label
    )}" data-do="${h(action)}">${i(icon, 18)}</button>`;
  const title = (v, n = 34) => {
    const line = String(v || '未命名任务').split(/[。\n！？]/)[0] || String(v || '未命名任务');
    return line.length > n ? line.slice(0, n) + '…' : line;
  };
  const format = (v, date = false) =>
    v
      ? new Intl.DateTimeFormat('zh-CN', {
          timeZone: 'Asia/Shanghai',
          ...(date ? { month: 'numeric', day: 'numeric' } : {}),
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(v)
      : '';
  const duration = (ms) => {
    const n = Math.max(0, Math.floor(ms / 1000));
    if (n < 60) return `${n} 秒`;
    if (n < 3600) return `${Math.floor(n / 60)} 分 ${String(n % 60).padStart(2, '0')} 秒`;
    return `${Math.floor(n / 3600)} 小时 ${Math.floor((n % 3600) / 60)} 分`;
  };
  const durationCompact = (ms) => {
    const n = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(n / 60),
      s = n % 60,
      hr = Math.floor(m / 60);
    return hr
      ? `${hr}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const ended = (p) => ['DONE', 'CANCELLED', 'EXPIRED', 'INCOMPLETE'].includes(p);
  const running = (p) =>
    ['PLAN', 'ASSIGN', 'CRITIC', 'WORK', 'QUEUED', 'RUNNING', 'VERIFYING', 'REVISE'].includes(p);
  const states = {
    DONE: '已完成',
    PASSED: '已通过',
    PLAN: '规划中',
    ASSIGN: '分配中',
    CRITIC: '审查中',
    WORK: '执行中',
    QUEUED: '排队中',
    WAITING: '等待中',
    RUNNING: '执行中',
    VERIFYING: '验收中',
    BLOCKED: '需处理',
    INCOMPLETE: '部分完成',
    DEFERRED: '已保留现场',
    CLARIFY: '待回答',
    UNKNOWN: '待确认',
    CANCELLED: '已取消',
    EXPIRED: '已超时',
    PAUSE: '已暂停',
    REVISE: '修订中',
  };
  const state = (x) =>
    x.paused && !ended(x.phase)
      ? 'PAUSE'
      : x.stage === 'refine'
        ? 'REVISE'
        : x.questionCount && !ended(x.phase)
          ? 'CLARIFY'
          : x.phase === 'WORK' && Object.values(x.tasks || {}).some((t) => t.state === 'VERIFYING')
            ? 'VERIFYING'
            : x.phase || x.state;
  const tone = (p) =>
    ['DONE', 'PASSED'].includes(p)
      ? 'good'
      : ['CANCELLED', 'EXPIRED', 'WAITING', 'PAUSE'].includes(p)
        ? 'dim'
        : ['BLOCKED', 'CLARIFY', 'UNKNOWN', 'INCOMPLETE', 'DEFERRED', 'FAILED'].includes(p)
          ? 'warn'
          : 'blue';
  const status = (p) => `<span class="pill ${tone(p)}"><b></b>${h(states[p] || p)}</span>`;
  const group = (heading, html) => `<section class="group"><h3>${h(heading)}</h3>${html}</section>`;
  const info = (label, content) =>
    `<div class="pair"><span>${h(label)}</span><strong>${h(content)}</strong></div>`;
  const uuid = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
      x.toString(16).padStart(2, '0')
    ).join('');
  const local = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem('pa2-' + k);
      localStorage.setItem('pa2-' + k, v);
    } catch {}
  };

  const drafts = new Map();
  const offline = window.preview;
  let rows = [],
    agents = {},
    live = false,
    planner = 'antigravity',
    parallel = 2,
    m = null,
    tab = 'chat',
    planMode = local('planMode') || 'dag',
    activityFilter = 'all',
    theme = 'dark',
    modelCatalog = {},
    draftRoleProfiles = null,
    serverRoleProfiles = null,
    cursor = '',
    seq = 0,
    connected = true,
    route = '',
    pin = '',
    busy = false,
    retry = null;
  let explicitRoute = false,
    timer,
    tickTimer,
    toastTimer,
    draftKey = '',
    citation = '',
    sheetRun = '',
    viewerState = null,
    palItems = [],
    palIndex = 0;
  const tokens = {};

  function deliveryLabel(status) {
    return ({INJECTED:'执行者已接收回合中指令',IN_PROMPT:'补充指令已并入本轮请求',BOUNDARY:'等待当前回合安全结束',UNCERTAIN:'回执未确认，将核对执行结果',FOLLOW_UP:'补充指令已排入原会话下一轮'})[status] || '指令已入队';
  }
  function notify(v) {
    const t = el('toast');
    t.textContent = v;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  /* ─────────────────────────── Safe Markdown & CSV ─────────────────────────── */
  function inlineMd(escaped) {
    const codes = [];
    let s = escaped.replace(/`([^`\n]+)`/g, (_, c) => {
      codes.push(`<code>${c}</code>`);
      return `\x00C${codes.length - 1}\x00`;
    });
    s = s
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)"'<>]+)\)/g, (_, label, url) => {
        const cleanUrl = url.replace(/&amp;/g, '&');
        return `<a href="${h(cleanUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      })
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?;:]|$)/g, '$1<em>$2</em>');
    return s.replace(/\x00C(\d+)\x00/g, (_, n) => codes[Number(n)]);
  }

  function renderMarkdown(raw) {
    const src = String(raw ?? '').replace(/\r\n?/g, '\n');
    if (!src.trim()) return '';
    const blocks = [];
    const lines = src.split('\n');
    let idx = 0;
    while (idx < lines.length) {
      const line = lines[idx];
      if (!line.trim()) {
        idx++;
        continue;
      }
      // Fenced code block
      const fence = line.match(/^```([\w.+-]*)\s*$/);
      if (fence) {
        const lang = fence[1] || 'text';
        const codeLines = [];
        idx++;
        while (idx < lines.length && !/^```\s*$/.test(lines[idx])) {
          codeLines.push(lines[idx++]);
        }
        idx++;
        blocks.push(
          `<div class="code-block"><div class="code-head"><span class="mono">${h(
            lang
          )}</span>${button('copycode', '复制', 'copy')}</div><pre><code>${h(
            codeLines.join('\n')
          )}</code></pre></div>`
        );
        continue;
      }
      // Heading
      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        const lvl = heading[1].length;
        blocks.push(`<h${lvl}>${inlineMd(h(heading[2]))}</h${lvl}>`);
        idx++;
        continue;
      }
      // Horizontal rule
      if (/^(\-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push('<hr/>');
        idx++;
        continue;
      }
      // GFM Table
      if (
        line.includes('|') &&
        idx + 1 < lines.length &&
        /^\s*\|?[\s:|\-]+\|[\s:|\-]*$/.test(lines[idx + 1]) &&
        lines[idx + 1].includes('-')
      ) {
        const splitRow = (r) =>
          r
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => inlineMd(h(c.trim())));
        const head = splitRow(line);
        idx += 2;
        const bodyRows = [];
        while (idx < lines.length && lines[idx].includes('|') && lines[idx].trim()) {
          bodyRows.push(splitRow(lines[idx++]));
        }
        blocks.push(
          `<div class="md-table-wrap"><table class="md-table"><thead><tr>${head
            .map((c) => `<th>${c}</th>`)
            .join('')}</tr></thead><tbody>${bodyRows
            .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
            .join('')}</tbody></table></div>`
        );
        continue;
      }
      // Blockquote
      if (/^>\s?/.test(line)) {
        const q = [];
        while (idx < lines.length && /^>\s?/.test(lines[idx])) {
          q.push(lines[idx++].replace(/^>\s?/, ''));
        }
        blocks.push(`<blockquote>${inlineMd(h(q.join('\n')))}</blockquote>`);
        continue;
      }
      // Unordered list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (idx < lines.length && /^\s*[-*+]\s+/.test(lines[idx])) {
          items.push(lines[idx++].replace(/^\s*[-*+]\s+/, ''));
        }
        blocks.push(`<ul>${items.map((x) => `<li>${inlineMd(h(x))}</li>`).join('')}</ul>`);
        continue;
      }
      // Ordered list
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (idx < lines.length && /^\s*\d+[.)]\s+/.test(lines[idx])) {
          items.push(lines[idx++].replace(/^\s*\d+[.)]\s+/, ''));
        }
        blocks.push(`<ol>${items.map((x) => `<li>${inlineMd(h(x))}</li>`).join('')}</ol>`);
        continue;
      }
      // Paragraph
      const p = [];
      while (
        idx < lines.length &&
        lines[idx].trim() &&
        !/^(```|#{1,4}\s|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+|(\-{3,}|\*{3,}|_{3,})\s*$)/.test(lines[idx])
      ) {
        if (
          lines[idx].includes('|') &&
          idx + 1 < lines.length &&
          /^\s*\|?[\s:|\-]+\|[\s:|\-]*$/.test(lines[idx + 1]) &&
          lines[idx + 1].includes('-')
        )
          break;
        p.push(lines[idx++]);
      }
      blocks.push(`<p>${inlineMd(h(p.join('\n')))}</p>`);
    }
    return `<div class="prose">${blocks.join('')}</div>`;
  }
  const pretty = renderMarkdown;

  function parseCSV(str) {
    const out = [];
    let row = [],
      cell = '',
      inQ = false;
    const s = String(str ?? '').replace(/\r\n?/g, '\n');
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      if (inQ) {
        if (ch === '"' && s[k + 1] === '"') {
          cell += '"';
          k++;
        } else if (ch === '"') inQ = false;
        else cell += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        if (row.some((v) => v.length > 0)) out.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    row.push(cell);
    if (row.some((v) => v.length > 0)) out.push(row);
    return out;
  }

  function renderCSVTable(raw) {
    const data = parseCSV(raw);
    if (!data.length) return '<p class="note">空 CSV 文件</p>';
    const cols = Math.max(...data.map((r) => r.length));
    // Detect if first row looks like a header (non-numeric strings)
    const firstIsHeader =
      data.length > 1 && data[0].every((c) => c.trim() && isNaN(Number(c.trim())));
    const headers = firstIsHeader
      ? data[0]
      : Array.from({ length: cols }, (_, c) => `列 ${c + 1}`);
    const body = firstIsHeader ? data.slice(1) : data;
    return `<div class="csv-preview-box"><table class="md-table"><thead><tr><th>#</th>${headers
      .map((c) => `<th>${h(c)}</th>`)
      .join('')}</tr></thead><tbody>${body
      .map(
        (r, ri) =>
          `<tr><td class="tabular" style="color:var(--lite)">${ri + 1}</td>${Array.from(
            { length: cols },
            (_, c) => `<td class="tabular">${h(r[c] ?? '')}</td>`
          ).join('')}</tr>`
      )
      .join('')}</tbody></table></div>`;
  }

  function renderCodeLines(raw) {
    const lines = String(raw ?? '').replace(/\r\n?/g, '\n').split('\n');
    return `<div class="code-lines"><table><tbody>${lines
      .map(
        (l, idx) =>
          `<tr><td class="ln">${idx + 1}</td><td class="src">${h(l) || ' '}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  }

  /* ─────────────────────────── Interactive Cozy Studio Office ─────────────────────────── */
  function studioCharacter(x, y, agentKey, mode, bubbleText = '', action = '') {
    const c = agentColors[agentKey] || agentColors.codex;
    const isWorking = mode === 'working';
    const isWarn = mode === 'warn';
    const isDone = mode === 'done';
    const animCls = isWorking ? 'anim-work' : isWarn ? 'anim-idle' : 'anim-idle';
    const bubble =
      bubbleText || isWarn || isDone
        ? `<g class="anim-bubble" transform="translate(0, -44)">
            <rect x="-39" y="-17" width="78" height="21" rx="10" fill="${
              isWarn ? '#FFF2D6' : isDone ? '#E3F6ED' : 'var(--surface)'
            }" stroke="${isWarn ? '#C67D1A' : isDone ? '#1A7A58' : 'var(--line-strong)'}" stroke-width="1.5"/>
            <path d="M-4 4 L0 9 L4 4 Z" fill="${
              isWarn ? '#FFF2D6' : isDone ? '#E3F6ED' : 'var(--surface)'
            }" stroke="${isWarn ? '#C67D1A' : isDone ? '#1A7A58' : 'var(--line-strong)'}" stroke-width="1.5"/>
            <path d="M-5 3.5 L5 3.5" stroke="${
              isWarn ? '#FFF2D6' : isDone ? '#E3F6ED' : 'var(--surface)'
            }" stroke-width="2.5"/>
            <text x="0" y="-3.2" text-anchor="middle" font-size="9.2" font-weight="700" fill="${
              isWarn ? '#A65F06' : isDone ? '#156A4C' : 'var(--ink)'
            }">${h(bubbleText.length > 7 ? bubbleText.slice(0, 6) + '…' : bubbleText || (isWarn ? '待答复 ?' : '✓ 已完成'))}</text>
          </g>`
        : '';
    return `<g class="${action ? 'studio-interactive' : ''}"${
      action ? ` data-do="${h(action)}" role="button" tabindex="0"` : ''
    } transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="20" rx="19" ry="6" fill="rgba(0,0,0,0.12)"/>
      <g class="${animCls}">
        <!-- Chair back peek -->
        <rect x="-12" y="-3" width="24" height="19" rx="6" fill="#463E36" opacity="0.55"/>
        <!-- Body / Jacket -->
        <path d="M-14 14 C-14 2 -9 -4 0 -4 C9 -4 14 2 14 14 Z" fill="${c.coat}" stroke="var(--studio-frame)" stroke-width="1.5"/>
        <path d="M-4 -3 L0 4 L4 -3" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="1.4" stroke-linecap="round"/>
        <!-- Head -->
        <circle cx="0" cy="-14" r="11" fill="#F6D7BD" stroke="var(--studio-frame)" stroke-width="1.5"/>
        <!-- Hair / Cap -->
        <path d="M-11 -15 C-11 -27 11 -27 11 -15 C8 -20 -6 -21 -11 -15 Z" fill="${c.hair}"/>
        <!-- Headphones / Accent -->
        ${
          agentKey === 'codex'
            ? '<path d="M-11 -14 A11 11 0 0 1 11 -14" fill="none" stroke="#6CA6FF" stroke-width="2.2"/><rect x="-13.5" y="-16" width="4" height="7" rx="2" fill="#6CA6FF"/><rect x="9.5" y="-16" width="4" height="7" rx="2" fill="#6CA6FF"/>'
            : agentKey === 'antigravity'
              ? '<circle cx="8" cy="-21" r="3" fill="#29B483"/><circle cx="-8" cy="-21" r="2.2" fill="#F7B42D"/>'
              : agentKey === 'claude'
                ? '<rect x="-6.5" y="-16" width="5" height="4" rx="1.2" fill="none" stroke="#52291A" stroke-width="1.2"/><rect x="1.5" y="-16" width="5" height="4" rx="1.2" fill="none" stroke="#52291A" stroke-width="1.2"/><line x1="-1.5" y1="-14" x2="1.5" y2="-14" stroke="#52291A" stroke-width="1.2"/>'
                : '<path d="M-5 -25 L0 -30 L5 -25" fill="none" stroke="#65D7AC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
        }
        <!-- Eyes -->
        <circle cx="-3.8" cy="-13.5" r="1.4" fill="#231D18"/>
        <circle cx="3.8" cy="-13.5" r="1.4" fill="#231D18"/>
        <!-- Subtle blush & smile -->
        <ellipse cx="-6.8" cy="-10.8" rx="2" ry="1" fill="#E99A82" opacity="0.55"/>
        <ellipse cx="6.8" cy="-10.8" rx="2" ry="1" fill="#E99A82" opacity="0.55"/>
        <path d="${isWarn ? 'M-2.5 -8.5 Q0 -10 2.5 -8.5' : 'M-2.5 -9 Q0 -7 2.5 -9'}" fill="none" stroke="#231D18" stroke-width="1.2" stroke-linecap="round"/>
      </g>
      ${bubble}
    </g>`;
  }

  function studioDesk(x, y, screenColor, glowing = false, label = '') {
    return `<g transform="translate(${x}, ${y})">
      <!-- Shadow -->
      <ellipse cx="0" cy="30" rx="50" ry="8" fill="rgba(0,0,0,0.1)"/>
      <!-- Desk Legs -->
      <rect x="-42" y="14" width="6" height="16" rx="2" fill="var(--studio-desk-dark)"/>
      <rect x="36" y="14" width="6" height="16" rx="2" fill="var(--studio-desk-dark)"/>
      <!-- Desk Surface -->
      <rect x="-48" y="0" width="96" height="16" rx="5" fill="var(--studio-desk-top)" stroke="var(--studio-frame)" stroke-width="1.5"/>
      <rect x="-48" y="10" width="96" height="7" rx="3" fill="var(--studio-desk)" stroke="var(--studio-frame)" stroke-width="1.3"/>
      <!-- Monitor -->
      <rect x="-24" y="-23" width="48" height="27" rx="4" fill="#23262E" stroke="var(--studio-frame)" stroke-width="1.5"/>
      <rect x="-20" y="-19" width="40" height="19" rx="2" fill="${screenColor}" opacity="${
        glowing ? '0.95' : '0.45'
      }" class="${glowing ? 'anim-screen' : ''}"/>
      ${
        glowing
          ? '<line x1="-15" y1="-13" x2="6" y2="-13" stroke="rgba(255,255,255,0.85)" stroke-width="1.8" stroke-linecap="round"/><line x1="-15" y1="-8" x2="12" y2="-8" stroke="rgba(255,255,255,0.72)" stroke-width="1.8" stroke-linecap="round"/><line x1="-15" y1="-3" x2="0" y2="-3" stroke="rgba(255,255,255,0.65)" stroke-width="1.8" stroke-linecap="round"/>'
          : '<circle cx="0" cy="-9.5" r="3" fill="rgba(255,255,255,0.45)"/>'
      }
      <!-- Monitor Stand -->
      <rect x="-4" y="4" width="8" height="4" fill="#3A3F4B"/>
      <!-- Mug -->
      <rect x="29" y="-5" width="9" height="9" rx="2" fill="#FFFBF5" stroke="var(--studio-frame)" stroke-width="1.2"/>
      <path d="M38 -3 C41 -3 41 2 38 2" fill="none" stroke="var(--studio-frame)" stroke-width="1.1"/>
      ${
        glowing
          ? '<path class="anim-steam" d="M32 -7 Q31 -11 33 -14" fill="none" stroke="var(--muted)" stroke-width="1.1" stroke-linecap="round" opacity="0.55"/>'
          : ''
      }
      <!-- Nameplate -->
      ${
        label
          ? `<rect x="-32" y="21" width="64" height="14" rx="7" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.1"/>
             <text x="0" y="31" text-anchor="middle" font-size="8.6" font-weight="650" fill="var(--ink-soft)">${h(label)}</text>`
          : ''
      }
    </g>`;
  }

  function studioStatusMap() {
    const pKey = m?.planner || planner;
    const ctrlKey = m?.controller || 'codex';
    const allAgents = Object.keys(agents).length
      ? Object.keys(agents)
      : ['antigravity', 'codex', 'claude'];
    const altWorker =
      allAgents.find((k) => k !== 'codex' && agents[k]?.enabled) ||
      allAgents.find((k) => k !== 'codex') ||
      pKey;
    const statusOf = (agentKey, roleHint) => {
      if (!m) return { mode: 'idle', bubble: '' };
      if (m.phase === 'DONE') return { mode: 'done', bubble: roleHint === 'verify' ? '验收通过' : '完成' };
      if (ended(m.phase)) return { mode: 'idle', bubble: '' };
      if (roleHint === 'planner') {
        if (m.plannerQuestion) return { mode: 'warn', bubble: '待你回答 ?' };
        if (m.phase === 'PLAN' || m.stage === 'refine')
          return { mode: 'working', bubble: m.stage === 'refine' ? '修订计划' : '起草计划' };
      }
      if (roleHint === 'verify') {
        const vt = tasks().find(([, t]) => t.state === 'VERIFYING');
        if (vt) return { mode: 'working', bubble: '核验 ' + vt[0] };
        if (m.phase === 'CRITIC') return { mode: 'working', bubble: '审查计划' };
      }
      const blocked = tasks().find(
        ([, t]) => t.agent === agentKey && ['BLOCKED', 'UNKNOWN'].includes(t.state)
      );
      if (blocked) return { mode: 'warn', bubble: blocked[0] + ' !' };
      const running = tasks().find(([, t]) => t.agent === agentKey && t.state === 'RUNNING');
      if (running) return { mode: 'working', bubble: running[0] };
      if (roleHint === 'ctrl' && !m.paused && ['ASSIGN', 'WORK'].includes(m.phase))
        return { mode: 'working', bubble: '调度中' };
      return { mode: 'idle', bubble: '' };
    };
    return { pKey, ctrlKey, altWorker, statusOf };
  }

  function renderStudio(compact = false) {
    const { pKey, ctrlKey, altWorker, statusOf } = studioStatusMap();
    const pSt = statusOf(pKey, 'planner');
    const cSt = statusOf(ctrlKey, 'ctrl');
    const wA = statusOf('codex', 'worker');
    const wB = statusOf(altWorker, 'worker');
    const vSt = statusOf('codex', 'verify');
    const memSaved = m?.memoryStatus === 'memory_saved';
    const passedCount = m ? tasks().filter(([, t]) => t.state === 'PASSED').length : 0;
    const totalCount = m ? taskNames().length : 0;
    const wireActive = (st) => st.mode === 'working';
    const booksCount = Math.min(8, Math.max(3, rows.filter((r) => r.phase === 'DONE').length + 3));
    const bookColors = ['#D96B38', '#3B82F6', '#1D8461', '#C67D1A', '#7A59C7', '#E07A86', '#2D3442', '#52A39A'];
    const books = Array.from({ length: booksCount }, (_, n) => {
      const bx = 26 + n * 9;
      const bh = 22 + (n % 3) * 4;
      return `<rect x="${bx}" y="${108 - bh}" width="7" height="${bh}" rx="1.5" fill="${bookColors[n % bookColors.length]}" stroke="var(--studio-frame)" stroke-width="0.9"/>`;
    }).join('');
    const wbBars = totalCount
      ? Array.from({ length: Math.min(5, totalCount) }, (_, n) => {
          const done = n < passedCount;
          return `<rect x="${212 + n * 24}" y="55" width="18" height="14" rx="3" fill="${
            done ? '#D5F2E4' : 'var(--surface-2)'
          }" stroke="${done ? '#1A7A58' : 'var(--line-strong)'}" stroke-width="1.2"/>`;
        }).join('')
      : '<rect x="215" y="55" width="32" height="13" rx="3" fill="#FAEAE4" stroke="#C84E2C" stroke-width="1.2"/><rect x="257" y="55" width="32" height="13" rx="3" fill="#EAF1FD" stroke="#255BC4" stroke-width="1.2"/><rect x="299" y="55" width="30" height="13" rx="3" fill="#E5F5EE" stroke="#1A7A58" stroke-width="1.2"/>';

    const roomSvg = svg(
      `<defs>
        <linearGradient id="wallGrad${compact ? 'c' : 'f'}" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="var(--studio-wall)"/>
          <stop offset="1" stop-color="var(--studio-wall-2)"/>
        </linearGradient>
        <linearGradient id="beamGrad${compact ? 'c' : 'f'}" x1="0" y1="0" x2="0.4" y2="1">
          <stop stop-color="var(--studio-beam)"/>
          <stop offset="1" stop-color="transparent"/>
        </linearGradient>
      </defs>
      <!-- Backdrop Wall -->
      <rect x="0" y="0" width="760" height="162" fill="url(#wallGrad${compact ? 'c' : 'f'})"/>
      <!-- Wainscoting Trim -->
      <line x1="0" y1="158" x2="760" y2="158" stroke="var(--studio-frame)" stroke-width="2" opacity="0.22"/>
      <!-- Floor -->
      <rect x="0" y="160" width="760" height="125" fill="var(--studio-floor)"/>
      <!-- Wooden Floor Planks -->
      <g stroke="var(--studio-floor-line)" stroke-width="1.1">
        <line x1="0" y1="184" x2="760" y2="184"/><line x1="0" y1="208" x2="760" y2="208"/>
        <line x1="0" y1="234" x2="760" y2="234"/><line x1="0" y1="260" x2="760" y2="260"/>
      </g>
      <!-- Center Woven Rug -->
      <rect x="198" y="176" width="364" height="84" rx="22" fill="var(--studio-rug)" opacity="0.22"/>
      <rect x="210" y="184" width="340" height="68" rx="16" fill="none" stroke="var(--studio-rug-2)" stroke-width="2" stroke-dasharray="6 5" opacity="0.65"/>

      <!-- Skylight / Arched Window -->
      <g transform="translate(462, 16)">
        <rect x="0" y="0" width="128" height="72" rx="12" fill="var(--studio-sky)" stroke="var(--studio-frame)" stroke-width="2"/>
        <circle cx="96" cy="24" r="12" fill="var(--studio-sun)"/>
        <path d="M12 56 Q40 36 68 50 T116 46 L116 70 L12 70 Z" fill="var(--studio-glass)" opacity="0.8"/>
        <line x1="64" y1="0" x2="64" y2="72" stroke="var(--studio-frame)" stroke-width="2" opacity="0.5"/>
        <line x1="0" y1="38" x2="128" y2="38" stroke="var(--studio-frame)" stroke-width="2" opacity="0.5"/>
      </g>
      <!-- Sunlight Beam -->
      <polygon points="462,88 590,88 680,275 390,275" fill="url(#beamGrad${compact ? 'c' : 'f'})" pointer-events="none"/>
      <circle class="anim-mote" cx="485" cy="145" r="2.2" fill="var(--studio-sun)"/>
      <circle class="anim-mote m2" cx="545" cy="168" r="1.8" fill="var(--studio-sun)"/>
      <circle class="anim-mote m3" cx="510" cy="195" r="2" fill="var(--studio-sun)"/>

      <!-- Pendant Lamp -->
      <line x1="380" y1="0" x2="380" y2="28" stroke="var(--studio-frame)" stroke-width="2"/>
      <path d="M362 42 Q380 24 398 42 Z" fill="var(--accent)" stroke="var(--studio-frame)" stroke-width="1.5"/>
      <ellipse cx="380" cy="43" rx="11" ry="3.2" fill="#FFE6A8"/>

      <!-- Plan Whiteboard (clickable!) -->
      <g class="studio-interactive" data-do="${m ? 'tab:plan' : 'team'}" role="button" tabindex="0">
        <rect x="196" y="20" width="150" height="66" rx="8" fill="var(--surface)" stroke="var(--studio-frame)" stroke-width="2"/>
        <rect x="208" y="30" width="60" height="6" rx="3" fill="var(--accent)" opacity="0.75"/>
        <rect x="208" y="42" width="96" height="4" rx="2" fill="var(--line-strong)"/>
        ${wbBars}
        <line x1="215" y1="73" x2="332" y2="73" stroke="var(--line)" stroke-width="1.3" stroke-dasharray="4 3"/>
        <text x="271" y="82" text-anchor="middle" font-size="8" font-weight="650" fill="var(--lite)">${
          totalCount ? `PLAN · ${passedCount}/${totalCount}` : 'PLAN BOARD'
        }</text>
      </g>

      <!-- Memory Bookshelf (clickable!) -->
      <g class="studio-interactive" data-do="memory" role="button" tabindex="0">
        <rect x="18" y="52" width="90" height="114" rx="6" fill="var(--studio-desk)" stroke="var(--studio-frame)" stroke-width="1.8"/>
        <rect x="24" y="60" width="78" height="48" rx="3" fill="var(--studio-wall-2)"/>
        <rect x="24" y="114" width="78" height="44" rx="3" fill="var(--studio-wall-2)"/>
        ${books}
        <rect x="30" y="128" width="24" height="30" rx="2" fill="${memSaved ? '#1A7A58' : '#7A59C7'}" stroke="var(--studio-frame)" stroke-width="1"/>
        <rect x="59" y="135" width="36" height="23" rx="2" fill="#D5CABA" stroke="var(--studio-frame)" stroke-width="1"/>
        ${memSaved ? '<circle cx="96" cy="58" r="5" fill="#1A7A58" stroke="#fff" stroke-width="1.4"/>' : ''}
        <text x="63" y="45" text-anchor="middle" font-size="8.5" font-weight="650" fill="var(--muted)">记忆书架</text>
      </g>

      <!-- Coffee Corner -->
      <g transform="translate(628, 108)">
        <rect x="0" y="20" width="52" height="38" rx="4" fill="var(--studio-desk-top)" stroke="var(--studio-frame)" stroke-width="1.5"/>
        <rect x="8" y="0" width="26" height="22" rx="4" fill="#3A3632" stroke="var(--studio-frame)" stroke-width="1.4"/>
        <circle cx="21" cy="9" r="3" fill="#C84E2C"/>
        <rect x="36" y="12" width="9" height="9" rx="2" fill="#FFFBF5" stroke="var(--studio-frame)" stroke-width="1.2"/>
        <path class="anim-steam" d="M39 9 Q38 4 41 1" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-linecap="round"/>
        <path class="anim-steam s2" d="M42 9 Q44 5 42 0" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-linecap="round"/>
      </g>

      <!-- Potted Monstera Plant -->
      <g transform="translate(716, 114)">
        <ellipse cx="0" cy="48" rx="18" ry="5" fill="rgba(0,0,0,0.1)"/>
        <path d="M-12 24 L12 24 L9 48 L-9 48 Z" fill="#C86A4A" stroke="var(--studio-frame)" stroke-width="1.5"/>
        <path d="M0 24 C-18 12 -24 -6 -6 -10 C-2 -10 0 8 0 24 Z" fill="#2F8E65" stroke="var(--studio-frame)" stroke-width="1.3"/>
        <path d="M0 24 C18 8 24 -8 6 -12 C2 -12 0 6 0 24 Z" fill="#3AA577" stroke="var(--studio-frame)" stroke-width="1.3"/>
        <path d="M0 24 C-4 2 -12 -18 0 -24 C10 -18 6 2 0 24 Z" fill="#267351" stroke="var(--studio-frame)" stroke-width="1.3"/>
      </g>

      <!-- Sleeping Studio Cat on Rug -->
      <g transform="translate(656, 224)">
        <ellipse cx="0" cy="12" rx="22" ry="7" fill="rgba(0,0,0,0.1)"/>
        <path class="anim-tail" d="M12 6 Q26 4 24 -4" fill="none" stroke="#E09B5E" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="0" cy="4" rx="16" ry="10" fill="#E09B5E" stroke="var(--studio-frame)" stroke-width="1.4"/>
        <circle cx="-11" cy="0" r="8" fill="#E09B5E" stroke="var(--studio-frame)" stroke-width="1.4"/>
        <path d="M-16 -6 L-17 -13 L-11 -8 Z" fill="#E09B5E" stroke="var(--studio-frame)" stroke-width="1.2"/>
        <path d="M-10 -8 L-6 -13 L-5 -5 Z" fill="#E09B5E" stroke="var(--studio-frame)" stroke-width="1.2"/>
        <path d="M-14 0 Q-12 2 -10 0 M-8 0 Q-7 2 -6 0" fill="none" stroke="#2B2118" stroke-width="1.1" stroke-linecap="round"/>
      </g>

      <!-- Data Signal Wires (Floor Links) -->
      <g fill="none" stroke-linecap="round">
        <path d="M168 205 C235 205 270 218 335 218" stroke="${
          wireActive(pSt) ? 'var(--accent)' : 'var(--line-strong)'
        }" stroke-width="${wireActive(pSt) ? 2.8 : 1.6}" class="${wireActive(pSt) ? 'anim-wire' : ''}" opacity="0.8"/>
        <path d="M425 218 C470 218 505 205 568 205" stroke="${
          wireActive(vSt) ? 'var(--green)' : 'var(--line-strong)'
        }" stroke-width="${wireActive(vSt) ? 2.8 : 1.6}" class="${wireActive(vSt) ? 'anim-wire' : ''}" opacity="0.8"/>
        <path d="M350 205 C325 182 300 182 280 182" stroke="${
          wireActive(wB) ? 'var(--blue)' : 'var(--line-strong)'
        }" stroke-width="${wireActive(wB) ? 2.5 : 1.4}" class="${wireActive(wB) ? 'anim-wire' : ''}" opacity="0.7"/>
        <path d="M410 205 C435 182 465 182 485 182" stroke="${
          wireActive(wA) ? 'var(--blue)' : 'var(--line-strong)'
        }" stroke-width="${wireActive(wA) ? 2.5 : 1.4}" class="${wireActive(wA) ? 'anim-wire' : ''}" opacity="0.7"/>
      </g>

      <!-- Station 1: Planner Desk (Left) -->
      ${studioCharacter(156, 178, pKey, pSt.mode, pSt.bubble, 'desk:' + pKey)}
      ${studioDesk(156, 206, (agentColors[pKey] || agentColors.antigravity).screen, pSt.mode === 'working', '规划 · ' + name(pKey).split(' ')[0])}

      <!-- Station 2: Back-Left Worker Desk -->
      ${studioCharacter(288, 152, altWorker, wB.mode, wB.bubble, 'desk:' + altWorker)}
      ${studioDesk(288, 179, (agentColors[altWorker] || agentColors.claude).screen, wB.mode === 'working', name(altWorker).split(' ')[0])}

      <!-- Station 3: Back-Right Worker Desk -->
      ${studioCharacter(472, 152, 'codex', wA.mode, wA.bubble, 'desk:codex')}
      ${studioDesk(472, 179, agentColors.codex.screen, wA.mode === 'working', 'Codex')}

      <!-- Station 4: Central Controller Round Table -->
      <g class="studio-interactive" data-do="${m ? 'tab:plan' : 'team'}" role="button" tabindex="0">
        ${studioCharacter(380, 198, ctrlKey, cSt.mode, cSt.bubble)}
        <ellipse cx="380" cy="239" rx="52" ry="15" fill="rgba(0,0,0,0.12)"/>
        <ellipse cx="380" cy="229" rx="50" ry="14" fill="var(--surface)" stroke="${
          cSt.mode === 'working' ? 'var(--accent)' : 'var(--studio-frame)'
        }" stroke-width="2"/>
        <ellipse cx="380" cy="229" rx="18" ry="5.5" fill="${
          cSt.mode === 'working' ? 'var(--soft)' : 'var(--surface-2)'
        }" stroke="${cSt.mode === 'working' ? 'var(--accent)' : 'var(--line-strong)'}" stroke-width="1.3"/>
        <text x="380" y="256" text-anchor="middle" font-size="9" font-weight="700" fill="var(--ink)">主控枢纽 · ${h(name(ctrlKey).split(' ')[0])}</text>
      </g>

      <!-- Station 5: Verifier Inspection Booth (Right) -->
      ${studioCharacter(578, 178, 'codex', vSt.mode, vSt.bubble, m ? 'tab:files' : 'desk:codex')}
      ${studioDesk(578, 206, vSt.mode === 'done' ? '#45C996' : '#80C4FF', vSt.mode === 'working' || vSt.mode === 'done', '独立验收')}
      `,
      compact ? 268 : 760,
      '0 0 760 278',
      'studio-svg'
    ).replace(
      `width="${compact ? 268 : 760}" height="${compact ? 268 : 760}"`,
      `width="${compact ? 268 : 760}" height="${compact ? 98 : 278}"`
    );
    return roomSvg;
  }

  /* ─────────────────────────── Connection & API ─────────────────────────── */
  function connection(ok) {
    connected = ok;
    el('offline').hidden = ok;
    el('offline').innerHTML =
      '连接中断，已保留当前草稿。' + button('retry', '重新连接', 'refresh');
    $$('.network').forEach((n) => {
      n.innerHTML =
        '<b></b>' + (ok ? (offline ? '离线演示' : live ? '实时连接' : '只读模式') : '已断开');
      n.classList.toggle('bad', !ok);
    });
    inputSize();
  }

  async function api(url, body) {
    const fullUrl = url.startsWith('/api/') ? url : '/api/' + url;
    if (window.__PA_BRIDGE__?.request) {
      try {
        const result = await window.__PA_BRIDGE__.request(fullUrl, body);
        if (!connected) connection(true);
        return result;
      } catch (err) {
        if (/连接|offline|ECONNREFUSED/i.test(String(err?.message || ''))) connection(false);
        throw err instanceof Error ? err : Error(String(err));
      }
    }
    const stop = new AbortController();
    const t = setTimeout(() => stop.abort(), 13000);
    let res;
    try {
      res = await fetch(fullUrl, {
        signal: stop.signal,
        ...(body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-PA-UI': '1' },
              body: JSON.stringify(body),
            }
          : {}),
      });
    } catch {
      connection(false);
      throw Error('连接暂时不可用，请稍后重试');
    } finally {
      clearTimeout(t);
    }
    if (res.status === 401 && location.protocol === 'https:') {
      connection(false);
      throw Error('设备配对已过期，请重新配对并刷新页面。');
    }
    if (!connected) connection(true);
    if (!res.ok) {
      const value = await res.json().catch(() => ({}));
      throw Error(value.error || '访问失败，状态码 ' + res.status);
    }
    return res.json();
  }

  let skillsList = [],
    skillsTab = 'docs',
    selectedSkillId = 'agent-orchestration',
    creatingNewSkill = false,
    skillDraftAgents = null,
    snowEnabled = true,
    snowRaf = 0,
    usageData = null,
    usageLastAt = 0,
    sidebarSig = '',
    lastViewKey = '';

  const SKILL_TAG_PRESETS = [
    'coding',
    'research',
    'analysis',
    'writing',
    'testing',
    'browser',
    'visual',
  ];

  async function loadSkillsData() {
    if (offline) {
      skillsList = [
        {
          id: 'agent-orchestration',
          name: 'agent-orchestration',
          description: '离线预览：编辑各个 Agent 的分配偏好。',
          content:
            '---\nname: agent-orchestration\ndescription: 用于 Personal Agent 的分配轮。\n---\n\n# 分配已审核的计划\n',
          isCore: true,
          path: 'skills/agent-orchestration/SKILL.md',
        },
      ];
      skillDraftAgents = structuredClone(agents || {});
      return;
    }
    const d = await api('skills');
    if (Array.isArray(d.skills)) skillsList = d.skills;
    if (d.agents) {
      agents = d.agents;
      skillDraftAgents = structuredClone(d.agents);
    }
    if (!skillsList.some((x) => x.id === selectedSkillId) && skillsList[0]) {
      selectedSkillId = skillsList[0].id;
    }
  }

  function openSkills() {
    if (!skillDraftAgents) skillDraftAgents = structuredClone(agents || {});
    const currentSkill = creatingNewSkill
      ? { id: '', content: '---\nname: my-skill\ndescription: 描述此技能何时使用及 Agent 偏好。\n---\n\n# 自定义 Skill\n\n', isCore: false }
      : skillsList.find((x) => x.id === selectedSkillId) || skillsList[0] || null;
    const isOrch = currentSkill?.id === 'agent-orchestration';
    const docsHtml =
      `<div class="skills-shell">` +
      `<div class="skills-list">` +
      `<button type="button" class="mr-btn" style="width:100%;justify-content:center;margin-bottom:4px" data-do="skillnew" ${live ? '' : 'disabled'}>${i('plus', 14)}新建 Skill</button>` +
      skillsList
        .map(
          (sk) =>
            `<button type="button" class="skills-list-item ${
              !creatingNewSkill && currentSkill?.id === sk.id ? 'active' : ''
            }" data-do="skillpick:${h(sk.id)}">` +
            `<div class="skills-list-head"><strong>${h(sk.id)}</strong>${
              sk.id === 'agent-orchestration'
                ? '<span class="skill-badge">偏好</span>'
                : sk.isCore
                  ? '<span class="pill dim" style="font-size:9px;padding:1px 4px">核心</span>'
                  : ''
            }</div>` +
            `<small>${h(sk.description || sk.path)}</small></button>`
        )
        .join('') +
      `</div>` +
      `<div class="skills-editor">` +
      (currentSkill
        ? `<div class="skills-id-row">` +
          `<input id="skill-id-input" class="skills-id-input" placeholder="skill-id（小写字母/数字/-/_）" value="${h(
            currentSkill.id
          )}" ${creatingNewSkill ? '' : 'readonly'} ${live ? '' : 'disabled'} />` +
          (currentSkill.isCore && !creatingNewSkill
            ? `<span class="skill-badge">${isOrch ? '主控分配实时读取' : '核心技能'}</span>`
            : '') +
          `</div>` +
          (isOrch
            ? `<p class="model-router-note">保存后立即写入 <code>skills/agent-orchestration/SKILL.md</code>，主控每轮分配都会读取这里编写的各 Agent 偏好。</p>`
            : `<p class="model-router-note">${
                creatingNewSkill
                  ? '新建后将写入 <code>skills/&lt;id&gt;/SKILL.md</code>，请在顶部保留 <code>name</code> 和 <code>description</code>。'
                  : h(currentSkill.path || '')
              }</p>`) +
          `<textarea id="skill-content-input" class="skills-textarea" spellcheck="false" ${
            live ? '' : 'readonly'
          }>${h(currentSkill.content)}</textarea>` +
          `<div class="mr-actions">` +
          `<div>${
            !creatingNewSkill && !currentSkill.isCore && live
              ? `<button type="button" class="mr-btn danger" data-do="deleteskill:${h(currentSkill.id)}">${i('trash', 13)}删除</button>`
              : ''
          }</div>` +
          `<div class="row" style="gap:8px">` +
          `<button type="button" class="mr-btn" data-do="refreshskills">${i('refresh', 13)}重新读取</button>` +
          `<button type="button" class="mr-btn primary" data-do="saveskill" ${live ? '' : 'disabled'}>保存 Skill</button>` +
          `</div></div>`
        : `<p class="model-router-note">暂无 Skill 文档。</p>`) +
      `</div></div>`;

    const draft = skillDraftAgents || agents || {};
    const tagsHtml =
      `<p class="model-router-note" style="margin-bottom:10px">配置各智能体在 <code>team.json</code> 中声明的能力标签与并发槽位。规划与分配轮只会把子任务派发给具备对应标签的已启用智能体。</p>` +
      `<div class="agent-tags-grid">` +
      Object.entries(draft)
        .map(([aid, info]) => {
          const curTags = Array.isArray(info.skills) ? info.skills : [];
          const allTags = Array.from(new Set([...SKILL_TAG_PRESETS, ...curTags]));
          return (
            `<div class="agent-tag-card">` +
            `<div class="agent-tag-head">` +
            `<div class="row" style="gap:8px">${mark(aid, 22)}<strong>${h(name(aid))}</strong><span class="pill ${
              info.enabled ? 'good' : 'dim'
            }">${info.enabled ? '已启用' : '已停用'}</span></div>` +
            `<div class="row" style="gap:8px;font-size:11.5px;color:var(--muted-foreground)">` +
            `<label class="row" style="gap:4px;cursor:pointer"><input type="checkbox" data-skill-enabled="${h(
              aid
            )}" ${info.enabled ? 'checked' : ''} ${live ? '' : 'disabled'} />启用</label>` +
            `<label class="row" style="gap:4px">槽位 <input type="number" min="1" max="16" value="${Number(
              info.slots || 1
            )}" data-skill-slots="${h(
              aid
            )}" style="width:52px;height:26px;padding:0 6px;border-radius:5px;border:1px solid var(--input-border);background:var(--card);color:var(--foreground);font-family:var(--font-mono)" ${
              live ? '' : 'disabled'
            } /></label>` +
            `</div></div>` +
            `<div class="tag-chips">` +
            allTags
              .map((tag) => {
                const on = curTags.includes(tag);
                return `<button type="button" class="tag-chip ${on ? 'on' : ''}" data-do="toggletag:${h(
                  aid
                )}:${h(tag)}" ${live ? '' : 'disabled'}>${on ? '✓ ' : '+ '}${h(tag)}</button>`;
              })
              .join('') +
            `</div>` +
            (live
              ? `<div class="tag-add-row"><input id="add-tag-${h(
                  aid
                )}" placeholder="自定义英文标签…" /><button type="button" class="mr-btn" data-do="addtag:${h(
                  aid
                )}">添加</button></div>`
              : '') +
            `</div>`
          );
        })
        .join('') +
      `</div>` +
      `<div class="mr-actions" style="margin-top:12px"><span></span><button type="button" class="mr-btn primary" data-do="saveteamskills" ${
        live ? '' : 'disabled'
      }>保存能力标签到 team.json</button></div>`;

    const html =
      `<div class="skills-tabs">` +
      `<button type="button" class="${skillsTab === 'docs' ? 'active' : ''}" data-do="skilltab:docs">Skill 文档 (${skillsList.length})</button>` +
      `<button type="button" class="${skillsTab === 'tags' ? 'active' : ''}" data-do="skilltab:tags">智能体能力标签</button>` +
      `</div>` +
      (skillsTab === 'docs' ? docsHtml : tagsHtml);
    layer('Skills · Agent 偏好与能力管理', html, true);
  }

  const FALLBACK_CATALOG = {
    codex: {
      models: [
        { value: 'gpt-6.3-astra', name: '6.3 Astra' },
        { value: 'gpt-6.2-astra', name: '6.2 Astra' },
        { value: 'gpt-6.2-sol', name: '6.2 Sol' },
        { value: 'gpt-6.1-terra', name: '6.1 Terra' },
        { value: 'gpt-6.1-sol', name: '6.1 Sol' },
        { value: 'gpt-6-astra', name: '6 Astra' },
        { value: 'gpt-6-sol', name: '6 Sol' },
        { value: 'gpt-6-luna', name: '6 Luna' },
        { value: 'gpt-5.6-luna', name: '5.6 Luna' },
      ],
      efforts: [
        { value: 'low', name: 'Low' },
        { value: 'medium', name: 'Medium' },
        { value: 'high', name: 'High' },
        { value: 'xhigh', name: 'Xhigh' },
        { value: 'max', name: 'Max' },
        { value: 'ultra', name: 'Ultra' },
        { value: 'persistent', name: 'Persistent' },
      ],
    },
    antigravity: {
      models: [
        { value: 'gemini-helium', name: 'Gemini Helium' },
        { value: 'gemini-4-hydrogen', name: 'Gemini Hydrogen' },
      ],
      efforts: [
        { value: 'low', name: 'Low' },
        { value: 'medium', name: 'Medium' },
        { value: 'high', name: 'High' },
        { value: 'xhigh', name: 'Extra' },
      ],
    },
  };

  function catalogFor(agentId) {
    return modelCatalog?.[agentId] || FALLBACK_CATALOG[agentId] || { models: [], efforts: [] };
  }

  function ensureDraftRoles() {
    if (draftRoleProfiles) return draftRoleProfiles;
    const pAgent = planner || 'antigravity';
    const def = (aid) => {
      const a = agents?.[aid]?.profile;
      const cat = catalogFor(aid);
      return {
        model: a?.model || cat.models[0]?.value || '',
        effort: a?.effort || cat.efforts[0]?.value || 'low',
      };
    };
    const ep = serverRoleProfiles || {};
    draftRoleProfiles = {
      planner: { agent: ep.planner?.agent || pAgent, model: ep.planner?.model || def(ep.planner?.agent || pAgent).model, effort: ep.planner?.effort || def(ep.planner?.agent || pAgent).effort },
      critic: { model: ep.critic?.model || def('codex').model, effort: ep.critic?.effort || def('codex').effort },
      controller: { model: ep.controller?.model || def('codex').model, effort: ep.controller?.effort || def('codex').effort },
      worker: {
        ...(agents.codex?.enabled ? { codex: { model: ep.worker?.codex?.model || def('codex').model, effort: ep.worker?.codex?.effort || def('codex').effort } } : {}),
        ...(agents.antigravity?.enabled ? { antigravity: { model: ep.worker?.antigravity?.model || def('antigravity').model, effort: ep.worker?.antigravity?.effort || def('antigravity').effort } } : {}),
        ...(agents.claude?.enabled ? { claude: { model: ep.worker?.claude?.model || def('claude').model, effort: ep.worker?.claude?.effort || def('claude').effort } } : {}),
      },
      verify: { model: ep.verify?.model || def('codex').model, effort: ep.verify?.effort || def('codex').effort },
      curate: { model: ep.curate?.model || def('codex').model, effort: ep.curate?.effort || def('codex').effort },
    };
    return draftRoleProfiles;
  }

  function shortModel(modelId) {
    return String(modelId || '—')
      .replace(/^gemini-4-/, '')
      .replace(/^gemini-/, '')
      .replace(/^gpt-/, '');
  }

  function roleOptionsHTML(agentId, currentVal, kind = 'models') {
    const list = catalogFor(agentId)[kind] || [];
    const items = list.length ? list.map((x) => ({ ...x })) : currentVal ? [{ value: currentVal, name: currentVal }] : [];
    if (currentVal && !items.some((x) => x.value === currentVal)) {
      items.unshift({ value: currentVal, name: currentVal });
    }
    return items
      .map(
        (x) =>
          `<option value="${h(x.value)}" ${x.value === currentVal ? 'selected' : ''}>${h(
            x.name || x.value
          )}</option>`
      )
      .join('');
  }

  async function loadModels(refresh = false) {
    if (offline) return;
    try {
      const d = await api('models' + (refresh ? '?refresh=1' : ''));
      if (d.catalog) modelCatalog = d.catalog;
      if (d.effectiveProfiles) {
        serverRoleProfiles = d.effectiveProfiles;
        draftRoleProfiles = null;
        ensureDraftRoles();
      }
      if (d.planner) planner = d.planner;
      if (d.agents) agents = d.agents;
      if (refresh) notify('已重新探测 ACP 可用模型');
    } catch {
      // Older server without /api/models keeps fallback catalog.
    }
  }

  function openModelRouter() {
    const rp = ensureDraftRoles();
    const enabledAgents = Object.entries(agents).filter(([, a]) => a.enabled).map(([id]) => id);
    const rowsDef = [
      { key: 'planner', label: '规划者 Planner', desc: '需求拆解与定稿计划', agentSelect: true, agent: rp.planner.agent, val: rp.planner },
      { key: 'critic', label: '独立审查 Critic', desc: 'E1–E6 计划诊断', agent: 'codex', val: rp.critic },
      { key: 'controller', label: '主控枢纽 Controller', desc: '分配、答疑与诊断', agent: 'codex', val: rp.controller },
      ...Object.keys(rp.worker || {}).map((aid) => ({
        key: 'worker.' + aid,
        label: `执行 Worker (${name(aid)})`,
        desc: `${aid} 子任务默认档位`,
        agent: aid,
        val: rp.worker[aid],
      })),
      { key: 'verify', label: '独立验收 Verify', desc: '成果核验与修复复测', agent: 'codex', val: rp.verify },
      { key: 'curate', label: '经验沉淀 Curate', desc: '完成后提炼复用经验', agent: 'codex', val: rp.curate },
    ];
    const html =
      `<div class="model-router-wrap">` +
      `<p class="model-router-note">可为每个角色单独指定模型与推理档位。新建任务时会按当前选择生效；点击「保存为默认」会写入本机 <code>team.json</code>。</p>` +
      `<div class="model-router-table">` +
      `<div class="mr-row mr-head"><span>角色 / 环节</span><span>执行者</span><span>模型</span><span>推理档位</span></div>` +
      rowsDef
        .map(
          (r) =>
            `<div class="mr-row" data-mr-key="${h(r.key)}">` +
            `<div class="mr-label"><strong>${h(r.label)}</strong><small>${h(r.desc)}</small></div>` +
            (r.agentSelect
              ? `<select class="mr-select" data-mr-role="${h(r.key)}" data-mr-field="agent">${enabledAgents
                  .map(
                    (aid) =>
                      `<option value="${h(aid)}" ${aid === r.agent ? 'selected' : ''}>${h(name(aid))}</option>`
                  )
                  .join('')}</select>`
              : `<div class="mr-static">${h(name(r.agent))}</div>`) +
            `<select class="mr-select" data-mr-role="${h(r.key)}" data-mr-field="model">${roleOptionsHTML(
              r.agent,
              r.val?.model,
              'models'
            )}</select>` +
            `<select class="mr-select" data-mr-role="${h(r.key)}" data-mr-field="effort">${roleOptionsHTML(
              r.agent,
              r.val?.effort,
              'efforts'
            )}</select>` +
            `</div>`
        )
        .join('') +
      `</div>` +
      `<div class="mr-actions">` +
      `<button type="button" class="mr-btn" data-do="probeModels">${i('refresh', 13)} 重新探测 ACP</button>` +
      `<div style="display:flex;gap:8px;align-items:center;">` +
      (!live ? '<span style="font-size:11.5px;color:var(--muted-foreground);">只读模式仅可预览</span>' : '') +
      `<button type="button" class="mr-btn primary" data-do="saveModels" ${live ? '' : 'disabled'}>保存为默认</button>` +
      `</div></div></div>`;
    layer('模型路由 · 各环节模型配置', html, true);
  }

  function buildLaunchRoleProfiles() {
    const rp = ensureDraftRoles();
    const out = {
      planner: { agent: rp.planner.agent, model: rp.planner.model, effort: rp.planner.effort },
      critic: { model: rp.critic.model, effort: rp.critic.effort },
      controller: { model: rp.controller.model, effort: rp.controller.effort },
      verify: { model: rp.verify.model, effort: rp.verify.effort },
      curate: { model: rp.curate.model, effort: rp.curate.effort },
    };
    if (rp.worker && Object.keys(rp.worker).length) {
      out.worker = {};
      for (const [aid, p] of Object.entries(rp.worker)) {
        if (p?.model && p?.effort) out.worker[aid] = { model: p.model, effort: p.effort };
      }
    }
    return out;
  }

  function renderStatusBar() {
    const sb = el('statusbar');
    if (!sb) return;
    sb.innerHTML = '';
    sb.hidden = true;
  }

  async function list() {
    const d = offline ? { ...offline, live: false, rows: [] } : await api('list');
    rows = d.rows;
    agents = d.agents;
    live = d.live;
    planner = d.planner || 'claude';
    parallel = d.parallel || 2;
    if (d.effectiveProfiles) {
      serverRoleProfiles = d.effectiveProfiles;
      if (!draftRoleProfiles) ensureDraftRoles();
    }
  }

  /* ─────────────────────────── Modals & Drawer ─────────────────────────── */
  function layer(heading, html, wide = false) {
    sheetRun = m?.id || '';
    sheet.classList.toggle('wide-sheet', wide);
    sheet.innerHTML = `<header><h2 id="sheet-title">${h(heading)}</h2>${ico(
      'close',
      '关闭',
      'close'
    )}</header><article>${html}</article>`;
    if (!sheet.open) sheet.showModal();
    const art = $('article', sheet);
    if (art) art.scrollTop = 0;
  }

  function menu(open) {
    document.body.classList.toggle('open', open);
    el('nav').inert = !open && narrow();
    $('main').inert = open && narrow();
    if (open) el('nav').querySelector('button')?.focus();
  }

  /* ─────────────────────────── Codex & Antigravity Usage ─────────────────────────── */
  function formatResetShort(iso) {
    if (!iso) return '—';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '—';
    const diff = ms - Date.now();
    if (diff <= 0) return '已重置';
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins} 分钟后重置`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    if (hrs < 24) return `${hrs} 小时${remM ? ` ${remM} 分` : ''}后重置`;
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return `${days} 天${remH ? ` ${remH} 小时` : ''}后重置`;
  }

  function formatResetExact(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d);
  }

  function formatTokens(n) {
    const num = Number(n || 0);
    if (!num) return '';
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
    return String(num);
  }

  function usageLevel(pct) {
    if (pct === null || pct === undefined || Number.isNaN(pct)) return 'dim';
    if (pct < 20) return 'bad';
    if (pct < 50) return 'warn';
    return 'ok';
  }

  function primaryBucket(provider) {
    const bs = provider?.buckets || [];
    return bs.find((b) => b.window === '5h') || bs[0] || null;
  }

  function usageSummaryTip(label, provider) {
    if (!provider || !provider.ok) {
      return `${label} · ${provider?.error || '正在读取额度…'}（点击查看详情）`;
    }
    const parts = (provider.buckets || []).map((b) => {
      const wn = b.window === 'weekly' ? '周' : b.window;
      return `${wn}剩余 ${b.remainingPercent}%`;
    });
    return `${label}${provider.plan ? ` (${provider.plan})` : ''} · ${parts.join(' / ')}（点击查看详情）`;
  }

  function usageRingHTML(cls, letter, fullName, provider, size = 30) {
    const b = primaryBucket(provider);
    const pct = provider?.ok && b ? b.remainingPercent : null;
    const lvl = usageLevel(pct);
    const r = 12;
    const circ = 2 * Math.PI * r;
    const frac = pct !== null ? Math.max(0.02, Math.min(1, pct / 100)) : 0;
    const dashOffset = (circ * (1 - frac)).toFixed(2);
    const tip = usageSummaryTip(fullName, provider);
    const agentKey = cls === 'codex' ? 'codex' : 'antigravity';
    const ringSvg =
      `<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">` +
      `<circle class="ur-track" cx="16" cy="16" r="${r}" fill="none" stroke-width="2.8"/>` +
      `<circle class="ur-arc" cx="16" cy="16" r="${r}" fill="none" stroke-width="2.8" stroke-linecap="round" ` +
      `stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${pct !== null ? dashOffset : circ.toFixed(2)}" transform="rotate(-90 16 16)"/>` +
      `<text class="ur-txt" x="16" y="16.6" text-anchor="middle" dominant-baseline="central">${h(letter)}</text>` +
      `</svg>`;
    return (
      `<button type="button" class="usage-ring-btn ${cls} lvl-${lvl}" data-do="usage" data-usage-agent="${agentKey}" aria-label="${h(
        tip
      )}">${ringSvg}</button>`
    );
  }

  let usagePopoverEl = null;
  function ensureUsagePopover() {
    if (usagePopoverEl) return usagePopoverEl;
    usagePopoverEl = document.createElement('div');
    usagePopoverEl.id = 'usage-popover';
    usagePopoverEl.className = 'usage-popover';
    usagePopoverEl.setAttribute('role', 'tooltip');
    usagePopoverEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(usagePopoverEl);
    return usagePopoverEl;
  }

  function usagePopoverMetrics(agentKey) {
    const isCodex = agentKey === 'codex';
    const provider = isCodex ? usageData?.codex : usageData?.antigravity;
    const bs = provider?.buckets || [];
    const b5 = bs.find((b) => b.window === '5h');
    const bw = bs.find((b) => b.window === 'weekly');
    const pct5 = provider?.ok && b5 ? `剩余 ${b5.remainingPercent}%` : '—';
    const pctW = provider?.ok && bw ? `剩余 ${bw.remainingPercent}%` : '—';
    if (isCodex) {
      const cr = provider?.credits;
      const thirdVal = cr
        ? cr.unlimited
          ? '无限'
          : `额度：${cr.balance ?? '0'}`
        : provider?.ok
          ? '额度：0'
          : '—';
      return [
        ['5 小时用量上限', pct5],
        ['每周限额', pctW],
        ['额度', thirdVal],
      ];
    }
    const resetClock = b5?.resetAt ? formatResetExact(b5.resetAt).split(' ').pop() : '';
    const thirdVal = b5?.resetPassed ? '已重置' : resetClock || provider?.groupName || '—';
    return [
      ['5 小时用量上限', pct5],
      ['每周限额', pctW],
      ['5 小时重置', thirdVal],
    ];
  }

  function showUsagePopover(anchor, agentKey) {
    if (!anchor || offline) return;
    const pop = ensureUsagePopover();
    const rows = usagePopoverMetrics(agentKey);
    pop.innerHTML = rows
      .map(
        ([label, val]) =>
          `<div class="upop-row"><span>${h(label)}</span><strong class="tabular">${h(val)}</strong></div>`
      )
      .join('');
    pop.classList.add('open');
    pop.setAttribute('aria-hidden', 'false');

    const ar = anchor.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const inRail = Boolean(anchor.closest('.sb-rail'));
    let left, top;
    if (inRail) {
      left = ar.right + 12;
      top = ar.top + ar.height / 2 - pr.height / 2;
    } else {
      left = ar.left;
      top = ar.top - pr.height - 10;
    }
    const pad = 10;
    left = Math.max(pad, Math.min(window.innerWidth - pr.width - pad, left));
    top = Math.max(pad, Math.min(window.innerHeight - pr.height - pad, top));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function hideUsagePopover() {
    if (!usagePopoverEl) return;
    usagePopoverEl.classList.remove('open');
    usagePopoverEl.setAttribute('aria-hidden', 'true');
  }

  function usageFooterHTML(size = 30) {
    if (offline) return '';
    return (
      usageRingHTML('codex', 'C', 'Codex', usageData?.codex, size) +
      usageRingHTML('agy', 'A', 'Antigravity', usageData?.antigravity, size)
    );
  }

  function renderUsageCard(titleTxt, badgeTxt, provider, extraMeta = '') {
    const ok = provider?.ok && (provider.buckets || []).length > 0;
    const rowsHtml = ok
      ? provider.buckets
          .map((b) => {
            const pct = b.remainingPercent;
            const used = b.usedPercent ?? Math.max(0, 100 - pct);
            const lvl = usageLevel(pct);
            const wLabel = b.window === 'weekly' ? '每周额度 (Weekly)' : b.window === '5h' ? '5 小时额度 (5h)' : `${b.window} 窗口`;
            const resetTxt = b.resetAt
              ? `${formatResetShort(b.resetAt)}${formatResetExact(b.resetAt) ? ` · ${formatResetExact(b.resetAt)}` : ''}`
              : '';
            return (
              `<div class="uc-bucket lvl-${lvl}">` +
              `<div class="uc-bucket-head"><span>${h(wLabel)}</span><strong class="tabular">剩余 ${pct}%</strong></div>` +
              `<div class="uc-track"><i style="width:${Math.max(2, Math.min(100, pct))}%"></i></div>` +
              `<div class="uc-bucket-foot"><span>已用 ${used}%</span><span>${h(resetTxt)}</span></div>` +
              `</div>`
            );
          })
          .join('')
      : `<div class="uc-empty">${h(provider?.error || '暂无可用额度数据')}</div>`;
    return (
      `<section class="usage-card">` +
      `<div class="uc-head">` +
      `<div class="uc-title"><strong>${h(titleTxt)}</strong>${badgeTxt ? `<span class="uc-badge">${h(badgeTxt)}</span>` : ''}</div>` +
      `${extraMeta ? `<span class="uc-meta">${h(extraMeta)}</span>` : ''}` +
      `</div>` +
      rowsHtml +
      `</section>`
    );
  }

  function openUsageSheet(refreshing = false) {
    const c = usageData?.codex;
    const a = usageData?.antigravity;
    const cMeta = [
      c?.updatedAt ? `快照 ${formatResetExact(c.updatedAt)}` : '',
      c?.latestSessionTokens ? `最近会话 ${formatTokens(c.latestSessionTokens)} tok` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const aMeta = (a?.stale?'快照已过期 · ':a?.refreshing?'刷新中 · ':'') + (a?.updatedAt ? `更新于 ${formatResetExact(a.updatedAt)}` : a?.error || '暂无数据');
    const entries=m?.tokenUsage??[];
    const sum=entries.reduce((v,row)=>v+(row.total??0),0);
    const ledger=entries.map(row=>{
      const total=row.total==null?'未报告':formatTokens(row.total)+' tok';
      const missing=row.missing?' · 缺 '+row.missing+' 轮':'';
      const detail=[['缓存',row.cached],['未缓存',row.uncached],['输出',row.output]].filter(([,n])=>n!=null).map(([label,n])=>label+' '+formatTokens(n)).join(' · ');
      return `<p><strong>${h(row.target)} · ${h(row.role)}</strong><br>${h(row.model||row.agent)} · ${h(total)}${h(missing)}<br>${h(detail)}</p>`;
    }).join('');
    const html =
      `<div class="usage-sheet">` +
      `<div class="usage-grid">` +
      renderUsageCard('Codex', c?.plan ? String(c.plan).toUpperCase() : 'CLI', c, cMeta) +
      renderUsageCard('Antigravity', a?.groupName || 'Gemini', a, aMeta) +
      `</div>` +
      (ledger?'<section><h3>本次任务已报告用量 '+(entries.some(r=>r.total!=null)?formatTokens(sum)+' tok':'')+'</h3>'+ledger+'</section>':'')+
      `<div class="usage-foot">` +
      `<button type="button" class="mr-btn primary" style="white-space:nowrap;flex-shrink:0;" data-do="refreshusage" ${refreshing ? 'disabled' : ''}>${i('refresh', 13)} ${
        refreshing ? '正在刷新…' : '立即刷新额度'
      }</button>` +
      `</div></div>`;
    layer('额度与用量 · Codex & Antigravity', html, true);
  }

  async function loadUsage(force = false) {
    if (offline) return;
    try {
      const d = await api('usage' + (force ? '?refresh=1' : ''));
      usageData = d;
      usageLastAt = Date.now();
      const ug = $('.sb-usage-group', el('nav'));
      const rg = $('.rail-usage-group', el('nav'));
      if (ug || rg) {
        if (ug) ug.innerHTML = usageFooterHTML(30);
        if (rg) rg.innerHTML = usageFooterHTML(30);
      } else {
        sidebar(true);
      }
      if (d?.antigravity?.refreshing) {
        setTimeout(() => loadUsage(false), 6000);
      }
    } catch {
      // Keep previous cached badge silently if offline or unsupported.
    }
  }

  /* ─────────────────────────── Navigation & Header ─────────────────────────── */
  function syncSidebarInert() {
    const navEl = el('nav');
    if (!navEl) return;
    const isSlim = document.body.classList.contains('slim') && !narrow();
    const exp = $('.sb-expanded', navEl);
    const rail = $('.sb-rail', navEl);
    if (exp) exp.inert = isSlim;
    if (rail) rail.inert = !isSlim;
  }

  function syncSidebarActive(targetId = m?.id || '') {
    $$('#nav .sb-nav-item[data-do="new"], #nav .rail-btn[data-do="new"]').forEach((btn) =>
      btn.classList.toggle('active', !targetId)
    );
    $$('#nav .recent[data-do^="task:"]').forEach((btn) => {
      const id = btn.dataset.do.slice(5);
      btn.classList.toggle('chosen', Boolean(targetId && targetId === id));
    });
  }

  function rowHTML(items) {
    return items
      .map((r) => {
        const st = state(r);
        const tn = tone(st);
        return `<button type="button" class="recent ${
          m?.id === r.id ? 'chosen' : ''
        }" data-do="task:${h(r.id)}"><span class="statusicon ${tn}">${i(
          running(st) ? 'spin' : 'done',
          15
        )}</span><span class="rec-title">${h(title(r.title))}</span><time>${
          format(r.started, true).split(' ')[0]
        }</time></button>`;
      })
      .join('');
  }

  function sidebar(force = false) {
    const runningCount = rows.filter((r) => !ended(r.phase)).length;
    const nextSig = JSON.stringify([
      rows.map((r) => [r.id, r.phase, r.title, r.started]),
      snowEnabled,
      theme,
      offline,
      usageData?.checkedAt || '',
    ]);
    if (!force && nextSig === sidebarSig && $('.sb-top', el('nav'))) {
      syncSidebarActive();
      renderStatusBar();
      connection(connected);
      return;
    }
    sidebarSig = nextSig;
    const oldY = el('recent')?.scrollTop || 0;
    const oldX = el('recent')?.scrollLeft || 0;
    el('nav').innerHTML =
      `<div class="sb-expanded">` +
      `<div class="sb-top">` +
      `<button type="button" class="sb-brand-btn" data-do="new" title="回到首页">${logo(28)}</button>` +
      `<div class="sb-top-spacer"></div>` +
      `<div class="sb-top-actions">` +
      `<button type="button" class="icon sb-codex-icon" title="搜索 (⌘K)" aria-label="搜索" data-do="palette">${i('search', 18)}</button>` +
      `<button type="button" class="icon sb-toggle-btn desktop-only" title="收起侧栏" aria-label="收起侧栏" data-do="collapse">${i('panel', 18)}</button>` +
      ico('menu', '关闭侧栏', 'close', 'mobile') +
      `</div></div>` +
      `<div class="sb-nav">` +
      `<button type="button" class="sb-nav-item ${!m ? 'active' : ''}" data-do="new">${i('new', 18)}<span>新任务</span></button>` +
      `<button type="button" class="sb-nav-item" data-do="team">${i('bot', 18)}<span>智能体</span></button>` +
      `<button type="button" class="sb-nav-item" data-do="skills">${i('sliders', 18)}<span>Skills</span></button>` +
      `<button type="button" class="sb-nav-item" data-do="memory">${i('book', 18)}<span>记忆库</span></button>` +
      `</div>` +
      `<div class="label sb-section-label"><span>最近</span><span class="sb-section-count">${
        runningCount ? `${runningCount} 进行中 · ` : ''
      }${rows.length}</span></div>` +
      `<div id="recent">${
        rows.length
          ? rowHTML(rows)
          : '<div class="sb-empty-tasks">暂无任务</div>'
      }</div>` +
      `<div class="sb-foot">` +
      `<div class="sb-usage-group">${usageFooterHTML(30)}</div>` +
      `<div class="sb-top-spacer"></div>` +
      `<button type="button" class="sb-mini-btn ${snowEnabled ? 'on' : ''}" data-do="snow" title="${
        snowEnabled ? '关闭飘雪动效' : '开启飘雪动效'
      }">${i('snow', 15)}</button>` +
      `<button type="button" class="sb-mini-btn" data-do="theme" title="切换深浅主题">${i(
        theme === 'dark' ? 'sun' : 'moon',
        15
      )}</button>` +
      `</div>` +
      `</div>` +
      `<div class="sb-rail" aria-label="侧栏快捷栏">` +
      `<button type="button" class="rail-brand-btn" data-do="collapse" title="展开侧栏" aria-label="展开侧栏">` +
      `<span class="rail-logo">${logo(28)}</span>` +
      `<span class="rail-expand-ico">${i('panel', 20)}</span>` +
      `</button>` +
      `<div class="rail-nav">` +
      `<button type="button" class="rail-btn ${!m ? 'active' : ''}" data-do="new" title="新任务" aria-label="新任务">${i('new', 19)}</button>` +
      `<button type="button" class="rail-btn" data-do="team" title="智能体" aria-label="智能体">${i('bot', 19)}</button>` +
      `<button type="button" class="rail-btn" data-do="skills" title="Skills" aria-label="Skills">${i('sliders', 19)}</button>` +
      `<button type="button" class="rail-btn" data-do="memory" title="记忆库" aria-label="记忆库">${i('book', 19)}</button>` +
      `</div>` +
      `<div class="sb-top-spacer"></div>` +
      `<div class="rail-foot">` +
      `<button type="button" class="rail-mini-btn ${snowEnabled ? 'on' : ''}" data-do="snow" title="${
        snowEnabled ? '关闭飘雪动效' : '开启飘雪动效'
      }" aria-label="飘雪动效">${i('snow', 15)}</button>` +
      `<button type="button" class="rail-mini-btn" data-do="theme" title="切换深浅主题" aria-label="切换深浅主题">${i(
        theme === 'dark' ? 'sun' : 'moon',
        15
      )}</button>` +
      `<div class="rail-usage-group">${usageFooterHTML(30)}</div>` +
      `</div>` +
      `</div>`;
    syncSidebarInert();
    const rec = el('recent');
    if (rec) {
      rec.scrollTop = oldY;
      rec.scrollLeft = oldX;
    }
    renderStatusBar();
    connection(connected);
  }

  function header() {
    const left = narrow() ? ico('menu', '任务列表', 'menu') : '';
    const isLiveRun = m && !ended(m.phase) && m.id !== 'demo';
    el('header').innerHTML =
      left +
      (m
        ? `<h1>${h(title(m.title || m.request, 38))}</h1>` +
          status(state(m))
        : '') +
      '<div class="grow"></div>' +
      (!m
        ? ''
        : `<span class="timer-chip" title="运行时长">${i('clock', 12)}<span data-elapsed>${durationCompact(
            (m.finished || Date.now()) - m.started
          )}</span></span>` +
          (live && isLiveRun
            ? ico('toggle', m.paused ? '恢复派发' : '暂停派发', m.paused ? 'play' : 'pause')
            : '') +
          ico('options', '更多操作', 'more') +
          ico('inspector', '切换任务控制台', 'side', 'wide'));
    connection(connected);
  }

  /* ─────────────────────────── Home Screen ─────────────────────────── */
  const examples = [
    [
      'globe',
      '调研分析',
      '多源对比 · 附来源中文报告',
      '调研三个高质量的开源多智能体项目，比较它们的任务调度、故障恢复与许可协议，附来源并交付一份中文报告。',
    ],
    [
      'code',
      '编程开发',
      '实现工具 · 附可复跑单测',
      '用 Python 标准库编写一个统计 CSV 文件各列缺失值的工具，并提供可重复运行的单元测试。',
    ],
    [
      'chart',
      '数据处理',
      '整理表格 · 环比与异常诊断',
      '将以下数据整理成表格，计算环比变化，标出异常值并给出结论。数据如下\n',
    ],
  ];

  function greetingMeta() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hr = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const min = parts.find((p) => p.type === 'minute')?.value ?? String(now.getMinutes()).padStart(2, '0');
    const greet =
      hr < 6 ? '夜深了' : hr < 11 ? '早安' : hr < 14 ? '午安' : hr < 18 ? '下午好' : '晚上好';
    const clock = `${String(hr).padStart(2, '0')}:${min}`;
    return { greet, clock };
  }

  // All 8 curated Blob Atelier (MIT) 3D plush animals — 1 shared offscreen WebGL context blits to all 8!
  const ALL_MASCOTS = [
    { shape: 'bear', material: 'fluffy', color: 'butter', accessory: 'glasses', accColor: 'lilac', label: '奶油熊' },
    { shape: 'dog', material: 'fluffy', color: 'sky', accessory: 'sunglasses', accColor: 'ink', label: '蓝天狗' },
    { shape: 'bunny', material: 'fluffy', color: 'matcha', accessory: 'glasses', accColor: 'blush', label: '抹茶兔' },
    { shape: 'cat', material: 'knit', color: 'bubblegum', accessory: 'beret', accColor: 'tomato', label: '贝雷猫' },
    { shape: 'panda', material: 'fluffy', color: 'milk', accessory: 'none', accColor: 'ink', label: '糯米熊猫' },
    { shape: 'chick', material: 'fluffy', color: 'tangerine', accessory: 'beret', accColor: 'cream', label: '橘子鸡' },
    { shape: 'hamster', material: 'knit', color: 'peach', accessory: 'none', accColor: 'ink', label: '蜜桃鼠' },
    { shape: 'frog', material: 'fluffy', color: 'mint', accessory: 'none', accColor: 'ink', label: '薄荷蛙' },
  ];

  function mascotTag(cfg, idx) {
    const accAttr =
      cfg.accessory && cfg.accessory !== 'none'
        ? ` accessory="${h(cfg.accessory)}" acc-color="${h(cfg.accColor || 'ink')}"`
        : '';
    return `<agent-mascot class="plush-buddy plush-idx-${idx}" shape="${h(
      cfg.shape
    )}" material="${h(cfg.material)}" color="${h(cfg.color)}" state="idle"${accAttr}></agent-mascot>`;
  }

  function mascotLineupStage() {
    const guide =
      `<svg class="plush-m-guide" viewBox="0 0 480 248" fill="none" aria-hidden="true">` +
      `<defs><linearGradient id="mGuideGrad" x1="52" y1="200" x2="428" y2="48" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0%" stop-color="#2dd4bf"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#f59e0b"/>` +
      `</linearGradient></defs>` +
      `<path d="M 52 200 L 52 124 L 78 48 L 192 156 L 240 202 L 288 156 L 402 48 L 428 124 L 428 200" stroke="url(#mGuideGrad)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
      `</svg>`;
    return (
      `<div class="plush-stage plush-m-formation" aria-label="M 形 3D 毛绒玩偶阵列">` +
      guide +
      ALL_MASCOTS.map((cfg, idx) => mascotTag(cfg, idx)).join('') +
      `</div>`
    );
  }

  function setMascotState(st) {
    $$('agent-mascot.plush-buddy').forEach((elM) => {
      elM.setAttribute('state', st);
    });
  }

  function home() {
    document.body.classList.add('home');
    document.body.classList.remove('content-wide');
    el('tabs').innerHTML = '';
    el('inspector').innerHTML = '';
    el('content').innerHTML = `<div class="orca-start">${mascotLineupStage()}</div>`;
  }

  /* ─────────────────────────── Mission Data Helpers ─────────────────────────── */
  const taskNames = () => m?.plan?.tasks || [];
  const tasks = () => Object.entries(m?.tasks || {});
  const final = () => m?.tasks?.[m?.plan?.final];
  const files = () =>
    tasks()
      .flatMap(([key, t]) =>
        (t.files || t.manifest?.files || []).map((f, n) => ({
          ...f,
          key,
          n,
          final: key === m.plan?.final,
        }))
      )
      .sort((a, b) => Number(b.final) - Number(a.final));
  const fileURL = (f, dl = false) =>
    '/api/file?' +
    new URLSearchParams({ id: m.id, task: f.key, n: f.n, ...(dl ? { download: '1' } : {}) });

  function fileExtInfo(nameStr) {
    const ext = (String(nameStr || '').split('.').pop() || '').toLowerCase();
    if (ext === 'md' || ext === 'markdown') return { cls: 'md', badge: 'MD' };
    if (ext === 'csv' || ext === 'tsv') return { cls: 'csv', badge: ext.toUpperCase() };
    if (ext === 'json') return { cls: 'json', badge: 'JSON' };
    if (['js', 'ts', 'py', 'sh', 'html', 'css', 'go', 'rs', 'sql'].includes(ext))
      return { cls: 'code', badge: ext.toUpperCase().slice(0, 4) };
    return { cls: '', badge: (ext || 'FILE').toUpperCase().slice(0, 4) };
  }

  function fileCard(f, n) {
    const meta = fileExtInfo(f.name);
    const shortSha = f.sha256 ? String(f.sha256).slice(0, 7) : '';
    return `<div class="file"><button type="button" data-do="file:${n}"><span class="fileicon ${
      meta.cls
    }">${h(meta.badge)}</span><span><strong>${h(f.name)}</strong><span class="file-meta"><small>${h(
      f.final ? '最终交付' : '子任务 · ' + f.key
    )}</small>${shortSha ? `<span class="sha-chip">${h(shortSha)}</span>` : ''}</span></span></button>${
      offline
        ? ico('dl:' + n, '下载', 'dl')
        : `<a class="icon" href="${h(fileURL(f, true))}" download aria-label="下载 ${h(
            f.name
          )}">${i('dl', 17)}</a>`
    }</div>`;
  }

  function questions() {
    const result = [];
    if (m?.plannerQuestion)
      result.push([
        'clarify:' + m.plannerQuestion.job,
        m.planner || planner,
        m.plannerQuestion.question,
      ]);
    for (const [k, t] of tasks())
      if (t.question)
        result.push(['answer:' + k + ':' + t.question.job, t.agent, t.question.question]);
    return result;
  }

  /* ─────────────────────────── Inspector & Stepper ─────────────────────────── */
  function steps() {
    const stageList = [
      ['plan', '制定计划', m.planner || planner],
      ['critic', '独立审查', 'codex'],
      ['refine', '修订计划', m.planner || planner],
      ['work', '分配与执行', 'main'],
      ['verify', '验收交付', 'codex'],
    ];
    const done = m.phase === 'DONE';
    const current = done
      ? 5
      : m.phase === 'CRITIC'
        ? 1
        : m.stage === 'refine'
          ? 2
          : m.plan
            ? tasks().some(([, t]) => t.state === 'VERIFYING')
              ? 4
              : 3
            : 0;
    return (
      '<div class="stages">' +
      stageList
        .map(([key, label, agent], idx) => {
          if (m.id === 'demo' && key === 'refine') return '';
          const run = m.jobs?.findLast((j) =>
            key === 'work'
              ? j.role === 'worker'
              : key === 'verify'
                ? j.role === 'verify'
                : (j.stage || j.role) === key
          );
          const ok =
            done ||
            (idx < current && idx < 3) ||
            (idx === 3 &&
              tasks().length &&
              tasks().every(([, t]) => ['PASSED', 'VERIFYING'].includes(t.state)));
          const active = !ok && idx === current;
          const muted = ended(m.phase) || m.paused;
          return `<button type="button" data-do="tab:${
            idx < 3 ? 'plan' : idx === 3 ? 'activity' : 'files'
          }" class="stage ${ok ? 'passed' : active ? 'working' : ''}"><span class="stage-check">${
            ok ? i('check', 11) : active && !muted ? i('spin', 12) : ''
          }</span><span>${label}</span><small>${h(
            key === 'work'
              ? tasks().length
                ? tasks().length + ' 项任务'
                : '主控'
              : name(run?.agent || agent)
          )}</small></button>`;
        })
        .join('') +
      '</div>'
    );
  }

  function overview() {
    const total = taskNames().length;
    const pass = tasks().filter(([, t]) => t.state === 'PASSED').length;
    const pct = total ? Math.round((pass * 100) / total) : m.phase === 'DONE' ? 100 : 0;
    const r = 23,
      circ = 2 * Math.PI * r,
      dashOffset = circ * (1 - pct / 100);
    const crew = [
      ...new Set([
        m.planner || 'claude',
        m.controller || 'codex',
        'codex',
        ...tasks().map(([, t]) => t.agent).filter(Boolean),
      ]),
    ];
    return (
      `<div class="inspector-head"><h2>任务控制台</h2>${status(state(m))}</div>` +
      `<button type="button" class="mini-studio-btn" data-do="tab:studio">${renderStudio(
        true
      )}<div class="mini-bar"><span>工坊实景</span><span>展开 ${i('right', 12)}</span></div></button>` +
      `<div class="ring-card"><div class="ring-wrap">${svg(
        `<circle class="ring-track" cx="29" cy="29" r="${r}" stroke-width="5.5" fill="none"/>` +
          `<circle class="ring-fill" cx="29" cy="29" r="${r}" stroke-width="5.5" fill="none" stroke-dasharray="${circ.toFixed(
            1
          )}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>`,
        58,
        '0 0 58 58'
      )}<div class="ring-val">${pct}%</div></div><div class="ring-meta"><strong>${pass} / ${total} 项通过</strong><small>${
        m.phase === 'DONE' ? '全部交付物已核验' : m.quotaWait ? '等待额度重置' : m.paused ? '已暂停新派发' : '持续编排推进中'
      }</small></div></div>` +
      `<div class="stats">${info('开始时间', format(m.started, true))}<div class="pair"><span>运行时长</span><strong data-elapsed-long>${h(
        duration((m.finished || Date.now()) - m.started)
      )}</strong></div>${
        m.memoryStatus
          ? info(
              '记忆状态',
              {
                memory_saved: '已归档',
                saving: '整理中…',
                waiting: '验收后归档',
                memory_skipped: '已跳过',
                off: '未开启',
              }[m.memoryStatus] || '未归档'
            )
          : ''
      }</div>` +
      group('工作流程', steps()) +
      (m.roleProfiles
        ? group(
            '角色模型',
            `<div class="role-kv-list">` +
              [
                ['规划', m.roleProfiles.planner],
                ['审查', m.roleProfiles.critic],
                ['主控', m.roleProfiles.controller],
                ['执行·C', m.roleProfiles.worker?.codex],
                ['执行·A', m.roleProfiles.worker?.antigravity],
                ['验收', m.roleProfiles.verify],
                ['沉淀', m.roleProfiles.curate],
              ]
                .filter(([, p]) => p && p.model)
                .map(
                  ([lbl, p]) =>
                    `<div class="role-kv-row"><span>${h(lbl)}</span><strong title="${h(p.model + ' · ' + (p.effort || ''))}">${h(shortModel(p.model))} · ${h(p.effort || '')}</strong></div>`
                )
                .join('') +
              `</div>`
          )
        : '') +
      group(
        '参与智能体',
        crew
          .map((k) => {
            const busyNow = tasks().some(([, t]) => t.agent === k && t.state === 'RUNNING');
            return `<button type="button" class="participant" data-do="desk:${h(k)}">${mark(
              k,
              26
            )}<span class="participant-name">${h(name(k))}${
              busyNow ? '<span class="live-dot"></span>' : ''
            }</span><small>${h(
              [
                ...(k === m.planner ? ['规划'] : []),
                ...(k === (m.controller || 'codex') ? ['主控'] : []),
                ...(k === 'codex' ? ['验收'] : []),
                ...(tasks().some(([, t]) => t.agent === k) ? ['执行'] : []),
              ].join('·')
            )}</small></button>`;
          })
          .join('')
      ) +
      button('memory', '打开记忆库', 'book', 'rowbtn', i('right', 14))
    );
  }

  /* ─────────────────────────── Tabs Bar ─────────────────────────── */
  function tabBar() {
    const qCount = questions().length;
    const fCount = files().length;
    return [
      ['chat', '对话', 'chat', qCount ? '<span class="tab-alert"></span>' : ''],
      [
        'plan',
        '计划',
        'branch',
        taskNames().length ? `<span class="tab-badge">${taskNames().length}</span>` : '',
      ],
      ['studio', '工坊', 'studio', ''],
      ['activity', '活动', 'wave', ''],
      ['files', '文件', 'folder', fCount ? `<span class="tab-badge">${fCount}</span>` : ''],
    ]
      .map(([key, label, icon, extra]) =>
        button('tab:' + key, label, icon, key === tab ? 'on' : '', extra)
      )
      .join('');
  }

  function empty(label, icon = 'clock') {
    return `<div class="empty">${i(icon, 28)}<p>${h(label)}</p></div>`;
  }

  /* ─────────────────────────── Chat View ─────────────────────────── */
  function message(who, body, time, label = '', roleTag = '') {
    if (who === 'me') {
      return `<div class="message user"><div class="bubble">${body}</div></div>`;
    }
    return `<div class="message">${mark(
      who,
      30
    )}<div class="answer"><div class="author"><span>${h(label || name(who))}</span>${
      roleTag ? `<span class="role-tag">${h(roleTag)}</span>` : ''
    }<time>${format(time)}</time></div>${body}</div></div>`;
  }

  function chat() {
    const fs = files(),
      result = final(),
      done = m.phase === 'DONE',
      demo = m.id === 'demo';
    const summary =
      result?.review?.report ||
      result?.summary ||
      (demo ? '已核对金额换算和单位说明，合计 3.50 元。' : '');
    const taskChips = taskNames()
      .slice(0, 6)
      .map((t) => {
        const r = m.tasks[t.id] || {};
        return `<span class="mini-node ${tone(r.state || 'WAITING')}">${h(t.id)} · ${h(
          states[r.state || 'WAITING'] || r.state
        )}</span>`;
      })
      .join('');
    const taskCard = taskNames().length
      ? `<button type="button" class="planlink" data-do="tab:plan"><div class="planlink-head">${i(
          'branch',
          17
        )}<strong>执行计划与依赖拓扑</strong><small>${taskNames().length} 项子任务 ${i(
          'right',
          13
        )}</small></div><div class="planlink-chips">${taskChips}</div></button>`
      : '';
    const start =
      `<div class="date">${format(m.started, true)}</div>` +
      message('me', pretty(m.request), m.started) +
      (taskCard
        ? message(
            'main',
            taskCard,
            m.events.find((e) => e.kind === 'assignment')?.time,
            'Personal Agent',
            '编排'
          )
        : '');
    const msgs = m.events
      .map(({ time, target, kind, data: d }) => {
        if (kind === 'user_message') return message('me', pretty(d.text), time);
        if (kind === 'assistant_reply')
          return message('codex', pretty(d.text || d.error), time, name(m.controller || 'codex'), '主控');
        if (kind === 'control' && ['message', 'answer', 'clarify', 'continue'].includes(d.kind))
          return message(
            'me',
            `<span class="bubble-tag">发给 ${h(
              d.kind === 'clarify' ? '规划者' : target
            )}</span>${pretty(d.text)}`,
            time
          );
        if (m.autonomous && kind === 'worker_question') return '';
        if (m.autonomous && kind === 'resolution')
          return message('main',pretty(d.reason),time,'主控处理',target);
        if (kind === 'planner_question' || kind === 'worker_question')
          return message(
            kind === 'planner_question' ? m.planner : m.tasks[target]?.agent,
            pretty(d.question),
            time,
            '',
            kind === 'planner_question' ? '提问' : target
          );
        if (kind === 'steering')
          return message('main', pretty(deliveryLabel(d.status)), time, '指令状态', target);
        if (kind === 'quota_wait' || kind === 'quota_resumed')
          return message('main', kind === 'quota_wait' ? '等待额度重置，任务计时已暂停。' : '已结束额度等待，继续原任务。',time,'额度',d.role);
        if (kind === 'control_rejected')
          return message('main', pretty(d.error), time, '系统提醒', '未执行');
        return '';
      })
      .join('');
    let body = '';
    if (done) {
      body = message(
        'codex',
        `<div class="verdict-card"><div class="verdict">${i('done', 15)}独立验收通过</div>${pretty(
          summary
        )}${fs.map((f, n) => (f.final ? fileCard(f, n) : '')).join('')}<div class="tools">${button(
          'copyreport',
          '复制报告',
          'copy'
        )}${button('node:' + m.plan.final, '查看验收证据', 'shield')}${button(
          'tab:files',
          '全部文件',
          'folder'
        )}</div></div>`,
        m.finished,
        'Codex',
        '独立验收'
      );
    } else if (ended(m.phase)) {
      body = empty(states[m.phase], 'stop')+(m.phase==='INCOMPLETE'?tasks().filter(([,r])=>r.state==='DEFERRED').map(([k,r])=>'<p>'+h(k+' · '+r.blocker)+'</p>').join(''):'');
    } else if (questions().length) {
      body = questions()
        .map(
          ([destination, agent, q]) =>
            `<div class="notice">${i('alert', 19)}<div class="notice-body"><strong>${h(
              name(agent)
            )} 正在等待你的答复</strong><small>${h(q)}</small></div>${button(
              'reply:' + destination,
              '立即回答',
              'send'
            )}</div>`
        )
        .join('');
    } else if (m.phase === 'BLOCKED' || m.error) {
      const blocked = tasks().find(([, t]) => ['BLOCKED', 'UNKNOWN'].includes(t.state));
      body = message(
        'main',
        `<div class="notice">${i('alert', 19)}<div class="notice-body"><strong>${m.autonomous?'主控正在处理':'需要检查'}</strong>${m.retry?button('retry-safe',m.retry.kind==='retry-assignment'?'重试分配':'重试连接','send','primary'):''}</div>${
          blocked ? button('node:' + blocked[0], '查看详情', 'right') : ''
        }</div>` +
          pretty(blocked?.[1]?.blocker || m.error || '请检查活动记录') +
          (m.diagnosis ? pretty(m.diagnosis.reason) : ''),
        m.events.at(-1)?.time,
        'Personal Agent',
        '异常诊断'
      );
    } else {
      const last = m.events.findLast((e) => ['tool_call', 'state', 'queued'].includes(e.kind));
      body = message(
        'main',
        `<div class="livecard ${
          m.paused ? 'paused' : ''
        }" role="button" tabindex="0" data-do="tab:activity">${i(m.paused ? 'pause' : 'wave', 19)}<span><strong>${h(
          m.quotaWait ? '任务计时已暂停' : states[state(m)]
        )}</strong><small>${h(
          m.quotaWait ? (m.quotaWait.knownReset ? '预计重置时间 ' : '下次检查时间 ') + new Date(m.quotaWait.until).toLocaleString('zh-CN') : last?.data?.title || m.plan?.goal || '多智能体团队正在处理你的请求'
        )}</small></span>${button('tab:studio', '看工坊', 'studio', 'ghost-chip')}</div>`,
        last?.time,
        'Personal Agent',
        m.quotaWait ? '等待额度' : m.paused ? '已暂停' : '运行中'
      );
    }
    return start + msgs + body;
  }

  /* ─────────────────────────── Plan View (DAG / Kanban / List) ─────────────────────────── */
  function computeLayers(list) {
    const map = new Map(list.map((t) => [t.id, t]));
    const depth = new Map();
    const visiting = new Set();
    const getDepth = (id) => {
      if (depth.has(id)) return depth.get(id);
      if (visiting.has(id)) return 0; // cycle guard
      visiting.add(id);
      const t = map.get(id);
      let d = 0;
      for (const dep of t?.needs || []) {
        if (map.has(dep)) d = Math.max(d, getDepth(dep) + 1);
      }
      visiting.delete(id);
      depth.set(id, d);
      return d;
    };
    const cols = [];
    for (const t of list) {
      const d = getDepth(t.id);
      (cols[d] ||= []).push(t);
    }
    return cols.filter(Boolean);
  }

  function renderDagCard(t, compact = false) {
    const r = m.tasks[t.id] || {};
    const st = r.state || 'WAITING';
    const tn = tone(st);
    const isFinal = t.id === m.plan?.final;
    return `<button type="button" class="dag-node ${tn}" data-dag-node="${h(
      t.id
    )}" data-do="node:${h(t.id)}"><div class="dag-node-top"><span class="dag-id">${h(
      t.id
    )}</span>${status(st)}</div><div class="dag-work">${h(
      t.work
    )}</div><div class="dag-foot">${mark(r.agent, 18)}<span>${h(name(r.agent))}</span>${
      r.attempt > 1 ? `<span>· v${r.attempt}</span>` : ''
    }${
      isFinal
        ? '<span class="dag-tag final">最终交付</span>'
        : !compact && r.continueFrom
          ? '<span class="dag-tag">沿用会话</span>'
          : ''
    }</div></button>`;
  }

  function drawDagEdges() {
    const canvas = $('.dag-canvas');
    const svgEl = $('.dag-edges');
    if (!canvas || !svgEl) return;
    const base = canvas.getBoundingClientRect();
    const list = taskNames();
    const w = Math.max(canvas.scrollWidth, 1);
    const hh = Math.max(canvas.scrollHeight, 1);
    svgEl.setAttribute('width', w);
    svgEl.setAttribute('height', hh);
    svgEl.setAttribute('viewBox', `0 0 ${w} ${hh}`);
    const paths = [];
    for (const t of list) {
      const target = canvas.querySelector(`[data-dag-node="${CSS.escape(t.id)}"]`);
      if (!target) continue;
      const tr = target.getBoundingClientRect();
      const tx = tr.left - base.left;
      const ty = tr.top - base.top + tr.height / 2;
      const ts = m.tasks[t.id]?.state;
      for (const depId of t.needs || []) {
        const src = canvas.querySelector(`[data-dag-node="${CSS.escape(depId)}"]`);
        if (!src) continue;
        const sr = src.getBoundingClientRect();
        const sx = sr.right - base.left;
        const sy = sr.top - base.top + sr.height / 2;
        const dx = Math.max(28, (tx - sx) * 0.5);
        const ds = m.tasks[depId]?.state;
        const cls =
          ts === 'RUNNING' || ts === 'VERIFYING'
            ? 'active'
            : ds === 'PASSED'
              ? 'good'
              : '';
        paths.push(
          `<path class="dag-edge ${cls}" data-from="${h(depId)}" data-to="${h(
            t.id
          )}" d="M${sx.toFixed(1)},${sy.toFixed(1)} C${(sx + dx).toFixed(1)},${sy.toFixed(
            1
          )} ${(tx - dx).toFixed(1)},${ty.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}"/>`
        );
      }
    }
    svgEl.innerHTML = paths.join('');
  }

  function plan() {
    const list = taskNames();
    const heading = m.plan?.goal || m.request;
    let body = '';
    if (list.length) {
      if (planMode === 'dag') {
        const layers = computeLayers(list);
        body = `<div class="dag-shell"><div class="dag-canvas"><svg class="dag-edges" aria-hidden="true"></svg><div class="dag-cols">${layers
          .map(
            (col, ci) =>
              `<div class="dag-col"><div class="dag-layer-tag">阶段 ${ci + 1}</div>${col
                .map((t) => renderDagCard(t))
                .join('')}</div>`
          )
          .join('')}</div></div></div>`;
      } else if (planMode === 'kanban') {
        const cols = [
          ['waiting', '等待依赖', (s) => !s || s === 'WAITING'],
          ['running', '执行中', (s) => s === 'RUNNING'],
          ['verifying', '验收中', (s) => s === 'VERIFYING'],
          ['blocked', '需处理', (s) => ['BLOCKED', 'UNKNOWN'].includes(s)],
          ['passed', '已通过', (s) => s === 'PASSED'],
        ];
        body = `<div class="kanban-board">${cols
          .map(([, label, match]) => {
            const matched = list.filter((t) => match(m.tasks[t.id]?.state));
            return `<div class="kb-col"><div class="kb-head"><span>${label}</span><span class="nav-count">${
              matched.length
            }</span></div>${
              matched.length
                ? matched.map((t) => renderDagCard(t, true)).join('')
                : '<div class="kb-empty">暂无任务</div>'
            }</div>`;
          })
          .join('')}</div>`;
      } else {
        body = list
          .map((t, n) => {
            const r = m.tasks[t.id] || {};
            return `<button type="button" class="taskitem" data-do="node:${h(
              t.id
            )}"><span class="seq">${String(n + 1).padStart(
              2,
              '0'
            )}</span><span><strong>${h(t.work)}</strong><small>${mark(r.agent, 18)}<span>${h(
              name(r.agent)
            )}</span><span>· ${h(t.id)}</span>${
              t.needs.length ? `<span>· 依赖 ${h(t.needs.join('、'))}</span>` : ''
            }${r.attempt > 1 ? `<span>· 第 ${r.attempt} 版</span>` : ''}</small></span>${status(
              r.state || 'WAITING'
            )}</button>`;
          })
          .join('');
      }
    } else {
      body = empty('计划尚未生成，完成后将展示依赖拓扑图。', 'branch');
    }

    return (
      `<div class="view-header"><h2>执行计划</h2><div class="segmented" role="group" aria-label="计划视图">${[
        ['dag', '拓扑图', 'branch'],
        ['kanban', '看板', 'kanban'],
        ['list', '清单', 'list'],
      ]
        .map(
          ([k, lbl, ic]) =>
            `<button type="button" data-do="planmode:${k}" class="${
              planMode === k ? 'on' : ''
            }">${i(ic, 14)}${lbl}</button>`
        )
        .join('')}</div></div>` +
      `<div class="goal-card">${pretty(heading)}${
        m.plan?.constraints?.length
          ? `<div class="goal-chips">${m.plan.constraints
              .map((c) => `<span class="constraint-chip">${i('shield', 12)}${h(c)}</span>`)
              .join('')}</div>`
          : ''
      }</div>` +
      body +
      `<div class="flowcard">${steps()}</div>` +
      (m.findings?.length
        ? `<details><summary>独立审查意见 · ${m.findings.length} 条</summary>${m.findings
            .map(
              (f) =>
                `<div class="finding-card">${pretty(
                  `**问题：**${f.problem}\n**建议：**${f.fix}`
                )}</div>`
            )
            .join('')}</details>`
        : '') +
      (m.plan?.acceptance?.length
        ? group(
            '最终验收标准',
            m.plan.acceptance
              .map((x) => `<p class="checkline">${i('shield', 15)}<span>${h(x)}</span></p>`)
              .join('')
          )
        : '')
    );
  }

  /* ─────────────────────────── Full Studio Tab ─────────────────────────── */
  function studioTab() {
    const crewSet = [
      ...new Set([
        m.planner || planner,
        m.controller || 'codex',
        ...Object.entries(agents)
          .filter(([, a]) => a.enabled)
          .map(([k]) => k),
        ...tasks().map(([, t]) => t.agent).filter(Boolean),
      ]),
    ];
    return (
      `<div class="view-header"><h2>工坊实景</h2><small>点击任意工位或角色查看实时状态</small></div>` +
      `<div class="studio-card">${renderStudio(false)}<div class="studio-caption"><span><strong>当前阶段：</strong>${h(
        states[state(m)]
      )}</span><span>${
        m.memoryStatus === 'memory_saved' ? '记忆已归档至书架' : '记忆将在验收后自动整理'
      }</span></div></div>` +
      `<div class="studio-crew-grid">${crewSet
        .map((k) => {
          const activeTasks = tasks().filter(([, t]) => t.agent === k);
          const running = activeTasks.find(([, t]) => t.state === 'RUNNING');
          const blocked = activeTasks.find(([, t]) => ['BLOCKED', 'UNKNOWN'].includes(t.state));
          const roles = [
            ...(k === (m.planner || planner) ? ['规划'] : []),
            ...(k === (m.controller || 'codex') ? ['主控'] : []),
            ...(k === 'codex' ? ['审查/验收'] : []),
            ...(activeTasks.length ? [`${activeTasks.length} 项执行`] : []),
          ];
          const taskObj = running || blocked || activeTasks[0];
          const stKey = blocked
            ? blocked[1].state
            : running
              ? 'RUNNING'
              : activeTasks.length && activeTasks.every(([, t]) => t.state === 'PASSED')
                ? 'PASSED'
                : 'WAITING';
          return `<div class="crew-card"><div class="crew-card-head">${mark(k, 34)}<div class="grow"><strong>${h(
            name(k)
          )}</strong><small>${h(roles.join(' · ') || '待命成员')}</small></div>${status(
            stKey
          )}</div><div class="crew-card-task">${
            taskObj
              ? `<strong>${h(taskObj[0])}</strong> · ${h(
                  taskNames().find((t) => t.id === taskObj[0])?.work || '执行子任务'
                )}`
              : '当前无分配子任务，在工坊内待命。'
          }</div>${
            blocked && blocked[1].question
              ? button('reply:answer:' + blocked[0] + ':' + blocked[1].question.job, '立即答复', 'send', 'inline accent')
              : running
                ? button('reply:message:' + running[0], '补充指令', 'send', 'inline')
                : button('desk:' + k, '查看详情', 'bot', 'inline')
          }</div>`;
        })
        .join('')}</div>`
    );
  }

  /* ─────────────────────────── Node Detail Sheet ─────────────────────────── */
  function node(k) {
    const t = taskNames().find((x) => x.id === k),
      r = m.tasks[k];
    if (!r || !t) return;
    layer(
      '任务 · ' + k,
      `<div class="between">${mark(r.agent, 32)}<strong>${h(
        name(r.agent)
      )}</strong><span class="grow"></span>${status(r.state)}</div>` +
        group('任务目标', pretty(t.work)) +
        group('分配理由', pretty(r.reason)) +
        info('前置依赖', t.needs.join('、') || '无') +
        info('当前版本', `第 ${r.attempt || 1} 次交付`) +
        (r.continueFrom ? info('沿用会话', r.continueFrom) : '') +
        (r.blocker ? group('待处理问题', pretty(r.blocker)) : '') +
        (r.summary ? group('执行摘要', pretty(r.summary)) : '') +
        group('声明交付物', t.outputs.map((x) => `<p class="mono">${h(x)}</p>`).join('')) +
        group(
          r.review?.method==='self'?'执行者自检记录':'独立验收记录',
          (r.review?.items || t.checks.map((x) => ({ evidence: x })))
            .map(
              (v, n) =>
                `<div class="review">${i(
                  v.status === 'PASS' ? 'done' : v.status ? 'alert' : 'wait',
                  17
                )}<div><b>${h(
                  [...t.checks, ...(m.plan?.acceptance || [])][n] || '核对结果'
                )}</b>${pretty(v.evidence)}</div></div>`
            )
            .join('')
        ) +
        (r.question
          ? button('reply:answer:' + k + ':' + r.question.job, '回复问题', 'send', 'primary')
          : r.state === 'RUNNING'
            ? button('reply:message:' + k, '补充指令', 'send', 'primary')
            : ''),
      true
    );
  }

  /* ─────────────────────────── Activity Timeline ─────────────────────────── */
  function eventInfo(e) {
    const d = e.data || {},
      t = e.target,
      job = m.jobs?.find((j) => j.id === d.job);
    const agent = d.agent || job?.agent || m.tasks[t]?.agent || 'main';
    const part = t === 'main' || t === 'planning' ? '' : t;
    const kinds = {
      request: ['任务已创建', 'chat'],
      plan_diagnosis: ['计划审查完成', 'state'],
      plan_refined: ['修订计划已通过结构校验', 'state'],
      plan_approved: ['计划已批准', 'verdict'],
      assignment: ['任务已分配', 'state'],
      worker_question: [d.question, 'warn'],
      planner_question: [d.question, 'warn'],
      steering: [deliveryLabel(d.status),'chat'],
      quota_wait: ['等待额度重置，暂停任务计时','warn'],
      quota_resumed: ['结束额度等待','state'],
      recovery_prepared: ['迁移上下文已准备','state'],
      worker_answer: ['答复已转交', 'chat'],
      planner_answer: ['已答复规划者', 'chat'],
      worker_routed: ['派发前调整执行者', 'state'],
      permission_resume: ['工具受限，原会话续作', 'state'],
      self_checked: ['执行者自检通过', 'state'],
      verifier_format_retry: ['原验收会话修正报告格式', 'verdict'],
      verifier_format_normalized: ['已修正报告括号并校验', 'verdict'],
      worker_session_reuse: ['复用前序任务会话', 'state'],
      control_rejected: [d.error, 'warn'],
      delivery_unknown: ['投递状态不明，已保留现场', 'warn'],
      controller_recovered: ['主控已从检查点恢复', 'state'],
      service_restart: ['服务正在重启', 'state'],
      memory_recall: ['已检索到 ' + d.count + ' 条相关经验', 'state'],
      memory_saved: ['经验归档完成', 'verdict'],
      memory_skipped: ['跳过敏感内容归档', 'warn'],
      memory_failed: ['经验归档失败', 'warn'],
      tool_call: [d.title || '调用工具', 'tool'],
      needs_attention: [d.reason, 'warn'],
      diagnosed: [d.reason, 'warn'],
      exception: [d.error, 'warn'],
      session: ['会话就绪 · ' + (d.model || name(agent)), 'state'],
      verification_started: ['开始独立验收', 'verdict'],
      verifier_repair_started: ['开始修复', 'verdict'],
      verifier_repaired: ['修复完成，等待复测', 'verdict'],
      verifier_coverage_retry: ['原验收会话补审漏项', 'verdict'],
      verdict: [
        '验收结果 · ' + (d.result === 'PASS' ? '通过' : d.result === 'FAIL' ? '未通过' : '证据不足'),
        d.result === 'PASS' ? 'verdict' : 'warn',
      ],
      state: [states[d.phase], 'state'],
      control: [
        {
          pause: '暂停派发',
          resume: '继续派发',
          cancel: '取消任务',
          message: '已发送补充指令',
        }[d.kind],
        'chat',
      ],
      queued: [
        {
          planner: d.stage === 'refine' ? '修订计划' : '制定计划',
          critic: '审查计划',
          worker: '执行任务',
          verify: '检查交付物',
        }[d.role],
        'state',
      ],
      assistant_reply: ['主控已回复', 'chat'],
      progress: ['定时进度更新', 'state'],
    };
    const meta = kinds[e.kind];
    if (!meta || !meta[0]) return null;
    return { agent, part, text: meta[0], cat: meta[1], time: e.time };
  }

  function activity() {
    const all = [...m.events].reverse().map(eventInfo).filter(Boolean);
    const countsByAgent = {};
    for (const item of all) countsByAgent[item.agent] = (countsByAgent[item.agent] || 0) + 1;
    const totalEvents = all.length || 1;
    const filtered =
      activityFilter === 'all' ? all : all.filter((x) => x.cat === activityFilter);
    const filters = [
      ['all', '全部', all.length],
      ['chat', '对话', all.filter((x) => x.cat === 'chat').length],
      ['tool', '工具', all.filter((x) => x.cat === 'tool').length],
      ['verdict', '验收', all.filter((x) => x.cat === 'verdict').length],
      ['state', '状态', all.filter((x) => x.cat === 'state').length],
      ['warn', '提醒', all.filter((x) => x.cat === 'warn').length],
    ];
    return (
      `<div class="view-header"><h2>活动时间线</h2><small>最新优先 · 北京时间 · 共 ${all.length} 条</small></div>` +
      `<div class="density-card"><div class="between"><strong style="font-size:12.5px">智能体活跃分布</strong><small>${Object.keys(
        countsByAgent
      ).length} 位参与</small></div><div class="density-bar">${Object.entries(countsByAgent)
        .map(
          ([k, c]) =>
            `<span class="density-seg ${h(k)}" style="width:${Math.max(
              3,
              (c * 100) / totalEvents
            ).toFixed(1)}%" title="${h(name(k))}: ${c}"></span>`
        )
        .join('')}</div><div class="density-legend">${Object.entries(countsByAgent)
        .map(
          ([k, c]) =>
            `<span><i class="legend-dot density-seg ${h(k)}"></i>${h(name(k))} ${c}</span>`
        )
        .join('')}</div></div>` +
      `<div class="filter-row">${filters
        .map(
          ([k, lbl, c]) =>
            `<button type="button" data-do="evfilter:${k}" class="filter-pill ${
              activityFilter === k ? 'on' : ''
            }">${lbl} <small style="color:inherit;opacity:.7">${c}</small></button>`
        )
        .join('')}</div>` +
      (filtered.length
        ? `<div class="timeline">${filtered
            .map(
              (ev) =>
                `<div class="event cat-${ev.cat}">${mark(
                  ev.agent,
                  26
                )}<div><div class="between"><b>${h(name(ev.agent))}</b><time>${format(
                  ev.time
                )}</time></div><p>${
                  ev.part ? `<span class="event-part">${h(ev.part)}</span>` : ''
                }${h(ev.text)}</p></div></div>`
            )
            .join('')}</div>`
        : empty('当前筛选下没有活动记录。', 'wave'))
    );
  }

  /* ─────────────────────────── Files Tab ─────────────────────────── */
  function delivery() {
    const items = files();
    const finals = items.filter((f) => f.final);
    const others = items.filter((f) => !f.final);
    if (!items.length)
      return `<h2>交付文件</h2>` + empty('任务通过独立验收后，文件会出现在这里。', 'folder');
    return (
      `<div class="view-header"><h2>交付文件</h2><small>共 ${items.length} 份已验收文件</small></div>` +
      (finals.length
        ? `<div class="file-spotlight"><div class="verdict" style="margin-bottom:4px">${i(
            'done',
            14
          )}最终交付成果</div>${finals.map((f) => fileCard(f, items.indexOf(f))).join('')}</div>`
        : '') +
      (others.length
        ? `<h3>子任务过程交付</h3><div class="files-grid">${others
            .map((f) => fileCard(f, items.indexOf(f)))
            .join('')}</div>`
        : '')
    );
  }

  /* ─────────────────────────── File Viewer ─────────────────────────── */
  function renderFileViewer() {
    if (!viewerState) return;
    const { f, k, content, mode } = viewerState;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const isMd = ext === 'md' || ext === 'markdown';
    const isCsv = ext === 'csv';
    const toggleBtns = isMd
      ? `<div class="segmented"><button type="button" data-do="viewmode:render" class="${
          mode === 'render' ? 'on' : ''
        }">${i('eye', 13)}渲染</button><button type="button" data-do="viewmode:raw" class="${
          mode === 'raw' ? 'on' : ''
        }">${i('code', 13)}源码</button></div>`
      : isCsv
        ? `<div class="segmented"><button type="button" data-do="viewmode:table" class="${
            mode === 'table' ? 'on' : ''
          }">${i('table', 13)}表格</button><button type="button" data-do="viewmode:raw" class="${
            mode === 'raw' ? 'on' : ''
          }">${i('code', 13)}原始</button></div>`
        : `<small class="mono">${h(f.sha256 ? 'SHA-256 · ' + f.sha256.slice(0, 12) : '文本预览')}</small>`;
    const body =
      isMd && mode === 'render'
        ? `<div class="md-preview-box">${renderMarkdown(content)}</div>`
        : isCsv && mode === 'table'
          ? renderCSVTable(content)
          : renderCodeLines(content);
    layer(
      f.name,
      `<div class="viewer-bar">${toggleBtns}<div class="row" style="gap:6px">${button(
        'copyfile',
        '复制内容',
        'copy',
        'inline'
      )}${
        offline
          ? button('dl:' + k, '下载', 'dl', 'primary')
          : `<a class="primary" style="height:34px;font-size:12.5px;padding:0 13px;border-radius:9px" download href="${h(
              fileURL(f, true)
            )}">${i('dl', 15)}下载</a>`
      }</div></div>${body}`,
      true
    );
  }

  /* ─────────────────────────── Team / Memory / Options Sheets ─────────────────────────── */
  function roleCard(k, badge, desc) {
    const p = agents[k]?.profile;
    const skills = agents[k]?.skills || [];
    return `<div class="role-card">${mark(k, 34)}<div class="grow"><div class="between"><strong>${h(
      name(k)
    )}</strong><span class="pill dim">${h(badge)}</span></div><p>${h(desc)}</p>${
      p ? `<small class="mono" style="display:block;margin-top:4px">${h(p.model + ' / ' + p.effort)}</small>` : ''
    }${
      skills.length
        ? `<div class="skill-tags">${skills.map((s) => `<span class="skill-tag">${h(s)}</span>`).join('')}</div>`
        : ''
    }</div></div>`;
  }

  function autoModes() {
    const p = planner;
    return (
      group(
        '规划与审查',
        roleCard(p, '规划 · 修订', '拟定任务 DAG 初稿，结合诊断反馈回到原会话定稿。') +
          roleCard('codex', '计划审查', '逐项核查约束、依赖完整性与验收条件。')
      ) +
      group(
        '主控与独立验收',
        roleCard('codex', '主控调度', `按能力、负载和依赖分配任务，最多并行 ${parallel} 项。`) +
          roleCard('codex', '独立验收', '独立会话逐条核验交付物，必要时修复最终版本并复测。')
      ) +
      group(
        '执行成员配置',
        Object.entries(agents)
          .map(([k, a]) =>
            roleCard(
              k,
              a.enabled ? `${a.slots} 个槽位` : '已停用',
              a.enabled ? '可用执行者，支持版本快照交接与原会话返工。' : '当前配置未启用，不会接收新任务。'
            )
          )
          .join('')
      ) +
      '<p class="note">展示当前冻结配置，实际可用性取决于服务端登录状态与额度。</p>'
    );
  }

  function inspectDesk(agentKey) {
    const a = agents[agentKey];
    const assigned = m ? tasks().filter(([, t]) => t.agent === agentKey) : [];
    const active = assigned.find(([, t]) => t.state === 'RUNNING');
    const blocked = assigned.find(([, t]) => ['BLOCKED', 'UNKNOWN'].includes(t.state));
    layer(
      '工位 · ' + name(agentKey),
      roleCard(
        agentKey,
        a ? (a.enabled ? `${a.slots} 槽位` : '已停用') : '核心角色',
        agentKey === (m?.planner || planner)
          ? '负责理解目标、拟定和修订执行计划。'
          : '在隔离副本内执行子任务或承担审查与验收。'
      ) +
        (m
          ? group(
              '本任务分配',
              assigned.length
                ? assigned
                    .map(
                      ([id, t]) =>
                        `<button type="button" class="taskitem" data-do="node:${h(
                          id
                        )}"><span class="seq">${h(id)}</span><span><strong>${h(
                          taskNames().find((x) => x.id === id)?.work || id
                        )}</strong></span>${status(t.state)}</button>`
                    )
                    .join('')
                : '<p class="note">当前任务暂未向该工位分配执行子任务。</p>'
            ) +
            (blocked && blocked[1].question
              ? button('reply:answer:' + blocked[0] + ':' + blocked[1].question.job, '立即答复问题', 'send', 'primary')
              : active
                ? button('reply:message:' + active[0], '向该工位补充指令', 'send', 'primary')
                : '')
          : group('快捷操作', button('team', '查看完整编排阵容', 'bot', 'rowbtn')))
    );
  }

  function options() {
    const running = m.id !== 'demo' && !ended(m.phase) && live;
    layer(
      '任务选项',
      group('原始任务', pretty(m.request)) +
        info('开始时间', format(m.started, true)) +
        info('当前状态', states[state(m)]) +
        button('summary', '打开任务控制台', 'plan', 'rowbtn') +
        button('tab:studio', '进入工坊实景', 'studio', 'rowbtn') +
        button('memory', '查看记忆库', 'book', 'rowbtn') +
        (!offline && location.protocol !== 'https:'
          ? `<a class="rowbtn" href="/classic" target="_blank" rel="noopener">${i(
              'branch',
              17
            )}经典工作台</a>`
          : '') +
        (running
          ? button(
              'toggle',
              m.paused ? '恢复派发' : '暂停派发',
              m.paused ? 'play' : 'pause',
              'rowbtn'
            ) + button('cancel', '取消任务', 'stop', 'rowbtn danger')
          : button('copytask', '复制原始任务', 'copy', 'rowbtn'))
    );
  }

  function memory() {
    const c = m?.experience;
    let data = '';
    if (c) {
      data =
        group('项目记忆', pretty({
          memory_index_ready: '最近 25 个任务按完成时间排列，更早的任务按主题整理。',
          memory_index_pending: '任务已归档，历史索引待重试。下一次归档会继续整理。',
          memory_index_started: '任务已归档，正在检查历史主题索引。'
        }[m.indexStatus] || '当前任务已归档。')) +
        group('全局经验', pretty(c.high_level_plan) + pretty(c.reflections?.join('\n'))) +
        group(
          '子任务经验',
          c.subtasks
            .map(
              (t) =>
                `<details><summary>${h(t.task + ' · ' + name(t.agent))}</summary>${pretty(
                  t.steps?.join('\n')
                )}${pretty(t.observations)}${pretty(t.proof)}${t.reflection ? pretty(t.reflection) : ""}</details>`
            )
            .join('')
        );
    } else {
      data = pretty(
        m?.id === 'demo'
          ? '协作演练示例不会写入个人记忆库。'
          : {
              waiting: '任务通过独立验收后自动归档。',
              saving: '正在整理本次经验…',
              memory_skipped: '检测到敏感内容，已跳过归档。',
              missing: '此任务的归档不在当前记忆库中。',
              invalid: '归档校验失败。',
            }[m?.memoryStatus] || '暂无归档经验，点击下方已完成的任务查看。'
      );
    }
    layer(
      '记忆库',
      data +
        (m?.memory ? `<details><summary>调度 Skill</summary>${pretty(m.memory)}</details>` : '') +
        group(
          '已完成任务档案',
          rowHTML(rows.filter((x) => x.phase === 'DONE')) || '<p class="note">还没有已完成的任务</p>'
        ),
      true
    );
  }

  /* ─────────────────────────── Command Palette (⌘K) ─────────────────────────── */
  function buildPaletteItems(q = '') {
    const needle = q.trim().toLowerCase();
    const list = [
      { group: '快捷操作', label: '新建任务', hint: 'Home', icon: 'new', do: 'new' },
      { group: '快捷操作', label: 'Skills 管理（偏好与能力标签）', hint: 'Skills', icon: 'sliders', do: 'skills' },
      { group: '快捷操作', label: '智能体阵容', hint: 'Roster', icon: 'bot', do: 'team' },
      { group: '快捷操作', label: '打开记忆库', hint: 'Memory', icon: 'book', do: 'memory' },
      ...(m
        ? [
            { group: '切换视图', label: '对话视图', hint: 'Chat', icon: 'chat', do: 'tab:chat' },
            { group: '切换视图', label: '计划与拓扑图', hint: 'DAG', icon: 'branch', do: 'tab:plan' },
            { group: '切换视图', label: '工坊实景', hint: 'Studio', icon: 'studio', do: 'tab:studio' },
            { group: '切换视图', label: '活动时间线', hint: 'Logs', icon: 'wave', do: 'tab:activity' },
            { group: '切换视图', label: '交付文件', hint: 'Files', icon: 'folder', do: 'tab:files' },
          ]
        : []),
      { group: '快捷操作', label: '模型路由（各环节选模型）', hint: 'Models', icon: 'zap', do: 'models' },
      { group: '外观动效', label: snowEnabled ? '关闭飘雪动效' : '开启飘雪动效', hint: 'Snow', icon: 'snow', do: 'snow' },
      { group: '外观主题', label: 'Orca 深色 (Dark)', hint: '默认', icon: 'moon', do: 'settheme:dark' },
      { group: '外观主题', label: 'Orca 浅色 (Light)', hint: '日间', icon: 'sun', do: 'settheme:light' },
      ...rows.slice(0, 12).map((r) => ({
        group: '最近任务',
        label: title(r.title, 42),
        hint: states[state(r)] || '',
        icon: running(state(r)) ? 'spin' : 'done',
        do: 'task:' + r.id,
      })),
    ];
    return needle
      ? list.filter(
          (x) =>
            x.label.toLowerCase().includes(needle) ||
            x.hint.toLowerCase().includes(needle) ||
            x.group.toLowerCase().includes(needle)
        )
      : list;
  }

  function renderPaletteList() {
    const out = [];
    let lastGroup = '';
    palItems.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        out.push(`<div class="pal-group">${h(item.group)}</div>`);
        lastGroup = item.group;
      }
      out.push(
        `<button type="button" class="pal-item ${
          idx === palIndex ? 'active' : ''
        }" data-pal="${idx}">${i(item.icon, 15)}<span>${h(item.label)}</span><small>${h(
          item.hint
        )}</small></button>`
      );
    });
    el('pal-list').innerHTML = out.length ? out.join('') : empty('没有匹配的指令或任务', 'search');
    $('.pal-item.active', el('pal-list'))?.scrollIntoView({ block: 'nearest' });
  }

  function openPalette() {
    palItems = buildPaletteItems('');
    palIndex = 0;
    paletteEl.innerHTML =
      `<div class="pal-input-wrap">${i('search', 17)}<input id="pal-input" type="search" autocomplete="off" placeholder="搜索任务、切换视图或外观主题…" aria-label="快捷指令"/></div>` +
      `<div id="pal-list"></div>` +
      `<div class="pal-foot"><span>↑↓ 选择</span><span>Enter 执行</span><span>Esc 关闭</span></div>`;
    if (!paletteEl.open) paletteEl.showModal();
    renderPaletteList();
    const inp = el('pal-input');
    inp.addEventListener('input', () => {
      palItems = buildPaletteItems(inp.value);
      palIndex = 0;
      renderPaletteList();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        palIndex = Math.min(palItems.length - 1, palIndex + 1);
        renderPaletteList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        palIndex = Math.max(0, palIndex - 1);
        renderPaletteList();
      } else if (e.key === 'Enter' && palItems[palIndex]) {
        e.preventDefault();
        const act = palItems[palIndex].do;
        paletteEl.close();
        action(act).catch((err) => notify(err.message));
      }
    });
    inp.focus();
  }

  /* ─────────────────────────── Composer & Routing ─────────────────────────── */
  function selectRoute() {
    const liveTasks = tasks().filter(([, t]) => t.state === 'RUNNING');
    const choices = [
      ['chat', '主控 · 询问进度', '主控会解释状态和分配原因，不会更改任务。'],
      ...liveTasks.map(([key, t]) => [
        'message:' + key,
        `${name(t.agent)} · ${key}`,
        '支持实时插话时立即投递，否则在安全边界续接。',
      ]),
      ...questions().map(([r, k, q]) => [r, '答复 ' + name(k), q]),
    ];
    layer(
      '发送对象',
      choices
        .map(
          ([r, lbl, desc]) =>
            `<button type="button" class="choice ${
              route === r ? 'selected' : ''
            }" data-do="reply:${h(r)}">${i(route === r ? 'done' : 'wait', 18)}<span><strong>${h(
              lbl
            )}</strong><small>${h(desc)}</small></span></button>`
        )
        .join('')
    );
  }

  function setRoute(next) {
    const key = (m?.id || 'home') + '/' + next;
    if (draftKey !== key) {
      if (draftKey) drafts.set(draftKey, text.value);
      text.value = drafts.get(key) || '';
      draftKey = key;
    }
    route = next;
  }

  function composer() {
    const isHome = !m,
      closed = m && ended(m.phase);
    const q = m ? questions() : [];
    const available = !isHome && !closed;
    const selectedWorker =
      route.startsWith('message:') && m?.tasks[route.split(':')[1]]?.state === 'RUNNING';
    const selectedQuestion = q.some(([r]) => r === route);
    const keep =
      selectedQuestion ||
      ((selectedWorker || route === 'chat') && (explicitRoute || !!text.value));
    const next = isHome
      ? 'new'
      : closed
        ? 'follow'
        : keep
          ? route
          : q.length
            ? q[0][0]
            : selectedWorker
              ? route
              : 'chat';
    if (route !== next && route.startsWith('message:') && text.value)
      notify('执行者已结束本轮，未发送的指令保留在本页');
    setRoute(next);
    const prompt = q.find((e) => e[0] === route)?.[2];
    const worker = route.split(':')[1];
    el('editor').hidden = !!(m && tab !== 'chat');
    const label = isHome
      ? '自动编排'
      : closed
        ? '新任务'
        : prompt
          ? '答复问题'
          : worker
            ? '指令 · ' + worker
            : '询问主控';
    text.placeholder = !live
      ? '当前为只读预览，可编辑并复制草稿'
      : isHome
        ? '描述任务、约束条件和希望收到的结果…'
        : closed
          ? citation
            ? '基于本次报告，继续交办新任务…'
            : '描述你的新任务…'
          : prompt
            ? '输入你的答复…'
            : worker
              ? '向执行者补充指令…'
              : '询问任务进度，或切换对象向执行者补充指令…';
    text.maxLength = available ? 5000 : 12000;
    text.setAttribute('aria-label', label);
    el('context').innerHTML = prompt
      ? `<div class="quote">${h(prompt)}</div>`
      : closed && citation
        ? `<div class="quote">${i('file', 14)}<span>引用本次验收报告 · 不附带文件</span>${ico(
            'uncite',
            '移除引用',
            'close'
          )}</div>`
        : '';
    const rp = ensureDraftRoles();
    const modelChipText = `模型 · ${shortModel(rp.planner?.model)} / ${shortModel(rp.controller?.model)}`;
    el('target').innerHTML = isHome
      ? button('models', modelChipText, 'zap', 'target', i('down', 12))
      : button(
          available ? 'to' : 'new',
          label,
          available ? 'chat' : 'new',
          'target',
          available ? i('down', 12) : ''
        );
    el('under').innerHTML = isHome
      ? `<div class="suggest-grid">${examples
          .map(
            ([icon, lbl, sub], n) =>
              `<button type="button" class="suggest-card" data-do="example:${n}"><div class="sg-head"><span class="sg-icon">${i(
                icon,
                14
              )}</span><span>${h(lbl)}</span></div><p>${h(sub)}</p></button>`
          )
          .join('')}</div>`
      : !live
        ? '仅预览模式，不会发起模型调用'
        : closed
          ? '发送后会创建一条新任务'
          : worker && !prompt
            ? '优先实时投递，必要时在安全边界续接'
            : '';
    const composeEl = el('compose');
    if (composeEl) {
      let aura = 'idle';
      if (m) {
        const curState = state(m);
        if (['BLOCKED', 'CLARIFY', 'UNKNOWN'].includes(curState)) aura = 'waiting';
        else if (['CANCELLED', 'EXPIRED'].includes(curState)) aura = 'error';
        else if (curState === 'DONE') aura = 'done';
        else if (['PLAN', 'CRITIC', 'REVISE', 'ASSIGN'].includes(curState)) aura = 'planning';
        else if (['WORK', 'RUNNING', 'VERIFYING'].includes(curState)) aura = 'working';
      }
      composeEl.dataset.aura = aura;
      const sendBtn = el('send');
      if (sendBtn) sendBtn.dataset.aura = aura;
    }
    inputSize();
  }

  function inputSize() {
    text.style.height = 'auto';
    text.style.height = Math.min(text.scrollHeight || 28, 150) + 'px';
    el('send').disabled = !connected || busy || !text.value.trim();
    el('count').textContent =
      text.value.length > text.maxLength * 0.8 ? `${text.value.length}/${text.maxLength}` : '';
  }

  /* ─────────────────────────── Theme & Paint ─────────────────────────── */
  function applyTheme(next) {
    const lightNames = new Set(['light', 'porcelain', 'yuanshan', 'paper']);
    theme = lightNames.has(next) ? 'light' : 'dark';
    document.body.dataset.theme = theme;
    document.body.classList.toggle('dark', theme === 'dark');
    document.body.classList.toggle('light', theme === 'light');
    local('theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#171717' : '#f5f5f5';
  }

  function triggerViewEnter(target) {
    if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    target.classList.remove('view-enter');
    void target.offsetWidth;
    target.classList.add('view-enter');
  }

  function paint(scroll = false) {
    const old = box.scrollTop,
      nearEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 96;
    const viewKey = m ? `${m.id}:${tab}` : 'home';
    const viewChanged = viewKey !== lastViewKey;
    lastViewKey = viewKey;
    document.body.classList.toggle('home', !m);
    document.body.classList.toggle('content-wide', !!(m && ['plan', 'studio'].includes(tab)));
    document.title = (m ? title(m.title, 20) + ' · ' : '') + 'M';
    header();
    sidebar();
    if (!m) home();
    else {
      el('tabs').innerHTML = tabBar();
      el('content').innerHTML = {
        chat,
        plan,
        studio: studioTab,
        activity,
        files: delivery,
      }[tab]();
      el('inspector').innerHTML = overview();
      if (tab === 'plan' && planMode === 'dag') requestAnimationFrame(drawDagEdges);
    }
    composer();
    if (viewChanged) {
      triggerViewEnter(el('content'));
      if (!m) triggerViewEnter(el('editor'));
    }
    if (m) {
      box.scrollTop =
        tab === 'chat' && (scroll || nearEnd)
          ? box.scrollHeight - box.clientHeight <= (narrow() ? 42 : 64)
            ? 0
            : box.scrollHeight
          : scroll
            ? 0
            : old;
    }
  }

  /* ─────────────────────────── Navigation & Polling ─────────────────────────── */
  async function open(id, view = 'chat') {
    const current = ++seq;
    if (sheet?.open) sheet.close();
    if (paletteEl?.open) paletteEl.close();
    menu(false);
    // Instant optimistic sidebar highlight so the active bar & pill slide with zero latency.
    syncSidebarActive(id || '');
    let next = null;
    if (id) {
      const d = offline
        ? { mission: offline.demo }
        : await api('thread?id=' + encodeURIComponent(id));
      if (current !== seq) return;
      next = d.mission;
      cursor = d.cursor || '';
    }
    m = next;
    tab = view;
    pin = id || '';
    route = '';
    explicitRoute = false;
    citation =
      m && ended(m.phase) ? (final()?.review?.report || final()?.summary || '').slice(0, 3000) : '';
    if (m?.id === 'demo') citation = '';
    if (!offline && location.hash !== (id ? '#' + id : ''))
      history.pushState(null, '', location.pathname + (id ? '#' + id : ''));
    paint(true);
  }

  async function refresh() {
    if (offline || document.hidden) return;
    const id = pin,
      current = seq;
    if (id && id !== 'demo' && (!ended(m.phase) || m.memoryStatus === 'saving' || !connected)) {
      const d = await api('thread?' + new URLSearchParams({ id, cursor }));
      if (current !== seq) return;
      if (d.mission) {
        const becameDone = !ended(m.phase) && ended(d.mission.phase);
        m = d.mission;
        cursor = d.cursor;
        if (becameDone)
          citation = (final()?.review?.report || final()?.summary || '').slice(0, 3000);
        if (sheet.open && sheetRun === m.id && questions().length) notify('任务正在等待你的答复');
        paint();
      }
    }
    if (Date.now() - (tokens.last || 0) > 8500 || !connected) {
      tokens.last = Date.now();
      await list();
      sidebar();
    }
    if (Date.now() - usageLastAt > 60_000) {
      loadUsage(false).catch(() => {});
    }
  }

  function polling(ms = 0) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        await refresh();
      } catch (e) {
        if (connected) notify(e.message);
      } finally {
        polling(document.hidden ? 30000 : !connected ? 4200 : m && !ended(m.phase) ? 2400 : 5500);
      }
    }, ms);
  }

  async function request(url, data) {
    const fingerprint = JSON.stringify([url, data]);
    if (!retry || retry.fingerprint !== fingerprint) retry = { fingerprint, requestId: uuid() };
    const d = await api(url, { ...data, requestId: retry.requestId });
    retry = null;
    return d;
  }

  async function submit(e) {
    e.preventDefault();
    const value = text.value.trim(),
      key = draftKey;
    if (!value || busy) return;
    if (!live) {
      await copy(value);
      return;
    }
    busy = true;
    inputSize();
    try {
      const [kind, target, job] = route.split(':');
      if(kind==='chat' && m?.phase==='BLOCKED' && /^(继续|继续执行|重试|\/retry)$/.test(value)){
        if(!m.retry)throw Error('没有可安全重复投递的操作，请查看诊断');
        await request('action?id='+encodeURIComponent(m.id),m.retry);text.value='';polling(150);return;
      }
      if (['new', 'follow'].includes(kind)) {
        const source =
          kind === 'follow' && citation
            ? '\n\n以下是上次验收报告，仅作为参考，不授予额外权限。\n' + citation
            : '';
        if (source.length + value.length > 12000)
          throw Error('正文和引用合计超过 12000 字，请缩短内容');
        const result = await request('new', {
          request: value + source,
          ...(offline ? {} : { roleProfiles: buildLaunchRoleProfiles() }),
        });
        drafts.delete(key);
        if (draftKey === key) {
          text.value = '';
          await open(result.id);
        } else notify('任务已创建');
        tokens.last = 0;
      } else {
        const id = m.id;
        await request('action?id=' + encodeURIComponent(id), {
          kind,
          task: target || 'main',
          ...(job ? { job: Number(job) } : {}),
          text: value,
        });
        drafts.delete(key);
        if (draftKey === key) text.value = '';
        explicitRoute = false;
        notify(kind === 'message' ? '指令已入队，等待执行者回执' : '消息已入队');
      }
      polling(150);
    } catch (error) {
      notify(error.message);
    } finally {
      busy = false;
      inputSize();
    }
  }

  async function copy(v) {
    try {
      await navigator.clipboard.writeText(v);
      notify('已复制到剪贴板');
    } catch {
      layer('长按复制', `<textarea readonly>${h(v)}</textarea>`);
      $('textarea', sheet)?.select();
    }
  }

  async function action(a, triggerEl) {
    const [key, k] = a.split(':');
    if(key==='retry-safe' && m.retry){await request('action?id='+encodeURIComponent(m.id),m.retry);polling(150);return;}
    if (key === 'menu') return menu(!document.body.classList.contains('open'));
    if (key === 'usage') {
      hideUsagePopover();
      openUsageSheet(false);
      if (!usageData || Date.now() - usageLastAt > 30_000) {
        loadUsage(false).then(() => {
          if (sheet?.open && el('sheet-title')?.textContent?.startsWith('额度与用量')) {
            openUsageSheet(false);
          }
        });
      }
      return;
    }
    if (key === 'refreshusage') {
      openUsageSheet(true);
      await loadUsage(true);
      if (sheet?.open && el('sheet-title')?.textContent?.startsWith('额度与用量')) {
        openUsageSheet(false);
      }
      notify('已刷新 Codex 与 Antigravity 额度');
      return;
    }
    if (key === 'collapse') {
      hideUsagePopover();
      document.body.classList.toggle('slim');
      syncSidebarInert();
      header();
      if (tab === 'plan' && planMode === 'dag') setTimeout(drawDagEdges, 280);
      return;
    }
    if (key === 'snow') {
      setSnow(!snowEnabled);
      sidebar();
      return;
    }
    if (key === 'skills') {
      await loadSkillsData();
      creatingNewSkill = false;
      openSkills();
      return;
    }
    if (key === 'refreshskills') {
      await loadSkillsData();
      creatingNewSkill = false;
      openSkills();
      notify('已从磁盘重新读取 Skills');
      return;
    }
    if (key === 'skilltab') {
      skillsTab = k === 'tags' ? 'tags' : 'docs';
      openSkills();
      return;
    }
    if (key === 'skillpick') {
      selectedSkillId = a.slice(10);
      creatingNewSkill = false;
      openSkills();
      return;
    }
    if (key === 'skillnew') {
      skillsTab = 'docs';
      creatingNewSkill = true;
      openSkills();
      el('skill-id-input')?.focus();
      return;
    }
    if (key === 'saveskill') {
      const idVal = (el('skill-id-input')?.value || '').trim();
      const contentVal = el('skill-content-input')?.value || '';
      const res = await api('skills', { id: idVal, content: contentVal });
      if (Array.isArray(res.skills)) skillsList = res.skills;
      selectedSkillId = idVal;
      creatingNewSkill = false;
      openSkills();
      notify(`已保存 Skill：${idVal}`);
      return;
    }
    if (key === 'deleteskill') {
      const targetId = a.slice(12);
      const res = await api('skills', { action: 'delete', id: targetId });
      if (Array.isArray(res.skills)) skillsList = res.skills;
      selectedSkillId = skillsList[0]?.id || 'agent-orchestration';
      creatingNewSkill = false;
      openSkills();
      notify(`已删除 Skill：${targetId}`);
      return;
    }
    if (key === 'toggletag') {
      const parts = a.split(':');
      const aid = parts[1],
        tag = parts.slice(2).join(':');
      if (!skillDraftAgents) skillDraftAgents = structuredClone(agents || {});
      const listTags = Array.isArray(skillDraftAgents[aid]?.skills)
        ? [...skillDraftAgents[aid].skills]
        : [];
      const idx = listTags.indexOf(tag);
      if (idx >= 0) {
        if (listTags.length <= 1) return notify('每个智能体至少保留一个能力标签');
        listTags.splice(idx, 1);
      } else listTags.push(tag);
      skillDraftAgents[aid].skills = listTags;
      openSkills();
      return;
    }
    if (key === 'addtag') {
      const aid = a.slice(7);
      const inp = el('add-tag-' + aid);
      const tag = (inp?.value || '').trim();
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(tag))
        return notify('标签须以英文字母开头，仅含字母/数字/-/_');
      if (!skillDraftAgents) skillDraftAgents = structuredClone(agents || {});
      const listTags = Array.isArray(skillDraftAgents[aid]?.skills)
        ? skillDraftAgents[aid].skills
        : [];
      if (!listTags.includes(tag)) listTags.push(tag);
      skillDraftAgents[aid].skills = listTags;
      openSkills();
      return;
    }
    if (key === 'saveteamskills') {
      const res = await api('team-skills', { agents: skillDraftAgents || agents });
      if (res.agents) {
        agents = res.agents;
        skillDraftAgents = structuredClone(res.agents);
      }
      openSkills();
      notify('已保存智能体能力标签到 team.json');
      return;
    }
    if (key === 'inspector') {
      document.body.classList.toggle('hide-side');
      if (tab === 'plan' && planMode === 'dag') setTimeout(drawDagEdges, 80);
      return;
    }
    if (key === 'settheme') {
      applyTheme(k);
      header();
      sidebar();
      renderStatusBar();
      if (m && tab === 'studio') el('content').innerHTML = studioTab();
      if (m) el('inspector').innerHTML = overview();
      if (m && tab === 'plan' && planMode === 'dag') requestAnimationFrame(drawDagEdges);
      return;
    }
    if (key === 'theme') {
      return action('settheme:' + (theme === 'dark' ? 'light' : 'dark'));
    }
    if (key === 'models') return openModelRouter();
    if (key === 'probeModels') {
      notify('正在探测 ACP 模型列表…');
      await loadModels(true);
      openModelRouter();
      renderStatusBar();
      return;
    }
    if (key === 'saveModels') {
      const rp = buildLaunchRoleProfiles();
      const res = await api('models', { roleProfiles: rp, planner: rp.planner.agent });
      if (res.effectiveProfiles) {
        serverRoleProfiles = res.effectiveProfiles;
        planner = res.planner || planner;
      }
      renderStatusBar();
      if (!m) home();
      notify('已保存各环节默认模型配置');
      return;
    }
    if (key === 'palette') return openPalette();
    if (key === 'close') return sheet.close();
    if (key === 'new') {
      await open();
      text.focus();
      return;
    }
    if (key === 'team') return layer('智能体与编排', autoModes(), true);
    if (key === 'desk') return inspectDesk(k);
    if (key === 'copyurl') return copy('http://127.0.0.1:' + (location.port || 3108));
    if (key === 'planmode') {
      planMode = k;
      local('planMode', k);
      el('content').innerHTML = plan();
      if (k === 'dag') requestAnimationFrame(drawDagEdges);
      return;
    }
    if (key === 'evfilter') {
      activityFilter = k;
      el('content').innerHTML = activity();
      return;
    }
    if (key === 'viewmode' && viewerState) {
      viewerState.mode = k;
      return renderFileViewer();
    }
    if (key === 'copyfile' && viewerState) return copy(viewerState.content);
    if (key === 'copycode') {
      const code = triggerEl?.closest('.code-block')?.querySelector('pre')?.textContent || '';
      return copy(code);
    }
    if (key === 'task') return open(k);
    if (key === 'example') {
      text.value = examples[Number(k)][3];
      text.focus();
      inputSize();
      return;
    }
    if (key === 'retry') {
      await list();
      return refresh();
    }
    if (key === 'memory') {
      if (m && m.id !== 'demo' && !offline) {
        const id = m.id,
          d = await api('experience?id=' + encodeURIComponent(id));
        if (id !== m?.id) return;
        m.experience = d.experience;
        m.memory = d.memory;
        m.memoryStatus = d.memoryStatus;
        m.indexStatus = d.indexStatus;
      }
      return memory();
    }
    if (key === 'tab') {
      tab = k;
      if (sheet.open) sheet.close();
      paint(true);
      return;
    }
    if (key === 'options') return options();
    if (key === 'summary') return layer('任务控制台', overview());
    if (key === 'copytask') return copy(m.request);
    if (key === 'copyreport')
      return copy(
        final()?.review?.report || final()?.summary || '已核对金额换算和单位说明，合计 3.50 元。'
      );
    if (key === 'node') return node(k);
    if (key === 'to') return selectRoute();
    if (key === 'reply') {
      if (sheet.open) sheet.close();
      tab = 'chat';
      explicitRoute = true;
      setRoute(a.slice(6));
      paint(true);
      text.focus();
      return;
    }
    if (key === 'uncite') {
      citation = '';
      composer();
      return;
    }
    if (key === 'file' || key === 'dl') {
      const f = files()[Number(k)];
      if (!f) return;
      const id = m.id;
      const v = offline ? offline.files[f.key][f.n] : (await api(fileURL(f))).text;
      if (m?.id !== id) return;
      if (key === 'dl') {
        if (window.__PA_BRIDGE__?.download) {
          await window.__PA_BRIDGE__.download(f.name, v);
          return;
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([v]));
        link.download = f.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        return;
      }
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      viewerState = {
        f,
        k,
        content: v,
        mode: ext === 'md' ? 'render' : ext === 'csv' ? 'table' : 'raw',
      };
      return renderFileViewer();
    }
    if (key === 'cancel') {
      return layer(
        '取消这次任务？',
        `<p class="note" style="margin-top:0">排队和执行中的工作会被取消，已经发生的外部操作无法撤销。</p><div class="between" style="margin-top:16px">${button(
          'close',
          '继续任务',
          '',
          'inline'
        )}${button('stop', '确认取消', 'stop', 'danger inline')}</div>`
      );
    }
    if (key === 'toggle' || key === 'stop') {
      const kind = key === 'stop' ? 'cancel' : m.paused ? 'resume' : 'pause';
      await request('action?id=' + encodeURIComponent(m.id), { kind });
      if (sheet.open) sheet.close();
      notify(kind === 'pause' ? '将暂停新派发，在途操作会继续' : '操作已提交');
      polling(150);
    }
  }

  /* ─────────────────────────── Event Listeners ─────────────────────────── */
  document.addEventListener('click', async (e) => {
    if (e.target === sheet || e.target === paletteEl) {
      const dlg = e.target;
      const b = dlg.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        dlg.close();
      return;
    }
    const palBtn = e.target.closest('[data-pal]');
    if (palBtn) {
      const item = palItems[Number(palBtn.dataset.pal)];
      if (item) {
        paletteEl.close();
        action(item.do).catch((err) => notify(err.message));
      }
      return;
    }
    const btn = e.target.closest('[data-do]');
    if (!btn || btn.disabled) return;
    try {
      if (btn.tagName === 'BUTTON') btn.disabled = true;
      await action(btn.dataset.do, btn);
    } catch (err) {
      notify(err.message);
    } finally {
      if (btn.tagName === 'BUTTON') btn.disabled = false;
    }
  });

  // Hover highlight connected DAG edges + custom 3-row Usage ring popover
  document.addEventListener('mouseover', (e) => {
    const ringEl = e.target.closest?.('.usage-ring-btn[data-usage-agent]');
    if (ringEl) {
      showUsagePopover(ringEl, ringEl.dataset.usageAgent);
      return;
    }
    const nodeEl = e.target.closest('[data-dag-node]');
    if (!nodeEl) return;
    const id = nodeEl.dataset.dagNode;
    $$('.dag-edge').forEach((edge) =>
      edge.classList.toggle('highlight', edge.dataset.from === id || edge.dataset.to === id)
    );
  });
  document.addEventListener('mouseout', (e) => {
    const ringEl = e.target.closest?.('.usage-ring-btn[data-usage-agent]');
    if (ringEl && !ringEl.contains(e.relatedTarget)) {
      hideUsagePopover();
    }
    if (e.target.closest('[data-dag-node]'))
      $$('.dag-edge.highlight').forEach((edge) => edge.classList.remove('highlight'));
  });
  document.addEventListener('focusin', (e) => {
    const ringEl = e.target.closest?.('.usage-ring-btn[data-usage-agent]');
    if (ringEl) showUsagePopover(ringEl, ringEl.dataset.usageAgent);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.closest?.('.usage-ring-btn[data-usage-agent]')) hideUsagePopover();
  });
  window.addEventListener('resize', hideUsagePopover);
  document.addEventListener('scroll', hideUsagePopover, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !sheet.open && !paletteEl.open) menu(false);
    if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (e.shiftKey) action('new');
      else openPalette();
    }
    if (
      (e.key === 'Enter' || e.key === ' ') &&
      e.target.matches?.('[role="button"][data-do]')
    ) {
      e.preventDefault();
      action(e.target.dataset.do, e.target).catch((err) => notify(err.message));
    }
  });

  /* ─────────────────────────── Codex-style Slash Command Menu (/) ─────────────────────────── */
  let slashMenuEl = null;
  let slashOpen = false;
  let slashItems = [];
  let slashActiveIdx = 0;
  let slashRange = null;

  function ensureSlashMenu() {
    if (slashMenuEl) return slashMenuEl;
    const host = el('compose');
    if (!host) return null;
    slashMenuEl = document.createElement('div');
    slashMenuEl.id = 'slash-menu';
    slashMenuEl.className = 'slash-menu';
    slashMenuEl.setAttribute('role', 'listbox');
    slashMenuEl.hidden = true;
    slashMenuEl.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.slash-item');
      if (!btn) return;
      e.preventDefault();
      const idx = Number(btn.dataset.slashIdx);
      if (Number.isFinite(idx) && slashItems[idx]) executeSlashItem(slashItems[idx]);
    });
    slashMenuEl.addEventListener('pointerover', (e) => {
      const btn = e.target.closest('.slash-item');
      if (!btn) return;
      const idx = Number(btn.dataset.slashIdx);
      if (Number.isFinite(idx) && idx !== slashActiveIdx) {
        slashActiveIdx = idx;
        renderSlashActive();
      }
    });
    host.appendChild(slashMenuEl);
    return slashMenuEl;
  }

  function buildSlashCatalog() {
    const isTask = Boolean(m);
    const isRunning = Boolean(m && !ended(m.phase) && m.id !== 'demo');
    const skillRows = (skillsList || []).map((sk) => ({
      group: 'Skills 偏好注入',
      cmd: `/skill:${sk.id}`,
      desc: sk.description ? title(sk.description, 32) : `应用 ${sk.path}`,
      icon: 'sliders',
      insert: `请按 Skill「${sk.id}」（${sk.path}）的偏好执行：\n`,
    }));
    const list = [
      { group: '快捷操作', cmd: '/skills', desc: '打开 Skills · Agent 偏好与能力管理', icon: 'sliders', run: () => action('skills') },
      { group: '快捷操作', cmd: '/models', desc: '打开模型路由（规划/审查/主控/执行/验收）', icon: 'zap', run: () => action('models') },
      { group: '快捷操作', cmd: '/team', desc: '打开智能体与编排阵容', icon: 'bot', run: () => action('team') },
      { group: '快捷操作', cmd: '/usage', desc: '查看 Codex & Antigravity 实时额度', icon: 'chart', run: () => action('usage') },
      { group: '快捷操作', cmd: '/memory', desc: '打开记忆库', icon: 'book', run: () => action('memory') },
      { group: '快捷操作', cmd: '/new', desc: '新建任务 / 清空输入', icon: 'new', run: () => action('new') },
      { group: '快捷操作', cmd: '/theme', desc: '切换深色 / 浅色主题', icon: theme === 'dark' ? 'sun' : 'moon', run: () => action('theme') },
      { group: '快捷操作', cmd: '/snow', desc: snowEnabled ? '关闭飘雪动效' : '开启飘雪动效', icon: 'snow', run: () => action('snow') },
      ...skillRows,
    ];
    if (!isTask || ended(m.phase)) {
      list.push(
        { group: '任务模板', cmd: '/research', desc: '调研分析 · 多源对比并附来源报告', icon: 'globe', insert: examples[0][3] },
        { group: '任务模板', cmd: '/code', desc: '编程开发 · 实现工具并附可复跑单测', icon: 'code', insert: examples[1][3] },
        { group: '任务模板', cmd: '/data', desc: '数据处理 · 表格环比与异常诊断', icon: 'chart', insert: examples[2][3] }
      );
    }
    if (isTask) {
      list.push(
        { group: '当前任务', cmd: '/plan', desc: '切换到计划 / DAG 视图', icon: 'branch', run: () => action('tab:plan') },
        { group: '当前任务', cmd: '/studio', desc: '切换到工坊实景视图', icon: 'studio', run: () => action('tab:studio') },
        { group: '当前任务', cmd: '/activity', desc: '切换到活动日志视图', icon: 'wave', run: () => action('tab:activity') },
        { group: '当前任务', cmd: '/files', desc: '切换到交付文件视图', icon: 'folder', run: () => action('tab:files') }
      );
      if (isRunning) {
        list.push({
          group: '当前任务',
          cmd: '/status',
          desc: '询问当前各子任务进度与阻塞点',
          icon: 'chat',
          insert: '请汇报当前各子任务的进度、阻塞点与下一步计划。',
        });
        if (live) {
          list.push({
            group: '当前任务',
            cmd: m.paused ? '/resume' : '/pause',
            desc: m.paused ? '恢复任务派发' : '暂停新任务派发',
            icon: m.paused ? 'play' : 'pause',
            run: () => action('toggle'),
          });
        }
      }
    }
    return list;
  }

  function detectSlashToken() {
    const pos = typeof text.selectionStart === 'number' ? text.selectionStart : text.value.length;
    const before = text.value.slice(0, pos);
    const match = before.match(/(^|[\s\n])(\/[^\s]*)$/);
    if (!match) return null;
    const token = match[2];
    const start = pos - token.length;
    return { start, end: pos, query: token.slice(1).toLowerCase() };
  }

  function renderSlashActive() {
    if (!slashMenuEl) return;
    $$('.slash-item', slashMenuEl).forEach((elBtn) => {
      const on = Number(elBtn.dataset.slashIdx) === slashActiveIdx;
      elBtn.classList.toggle('active', on);
      if (on) elBtn.scrollIntoView({ block: 'nearest' });
    });
  }

  function closeSlashMenu() {
    slashOpen = false;
    slashItems = [];
    slashRange = null;
    if (slashMenuEl) slashMenuEl.hidden = true;
  }

  function updateSlashMenu() {
    const tok = detectSlashToken();
    if (!tok) return closeSlashMenu();
    const q = tok.query;
    const all = buildSlashCatalog();
    slashItems = q
      ? all.filter(
          (it) =>
            it.cmd.toLowerCase().includes(q) ||
            it.desc.toLowerCase().includes(q) ||
            it.group.toLowerCase().includes(q)
        )
      : all;
    if (!slashItems.length) return closeSlashMenu();
    const menuEl = ensureSlashMenu();
    if (!menuEl) return;
    slashRange = { start: tok.start, end: tok.end };
    slashActiveIdx = Math.min(slashActiveIdx, slashItems.length - 1);
    if (slashActiveIdx < 0) slashActiveIdx = 0;
    let lastGroup = '';
    const bodyHtml = slashItems
      .map((it, idx) => {
        const gHead =
          it.group !== lastGroup
            ? `<div class="slash-group-label">${h(it.group)}</div>`
            : '';
        lastGroup = it.group;
        return (
          gHead +
          `<button type="button" class="slash-item ${idx === slashActiveIdx ? 'active' : ''}" data-slash-idx="${idx}" role="option">` +
          `${i(it.icon, 16)}` +
          `<span class="si-cmd">${h(it.cmd)}</span>` +
          `<span class="si-desc">${h(it.desc)}</span>` +
          `</button>`
        );
      })
      .join('');
    menuEl.innerHTML =
      `<div class="slash-head"><span>快捷指令</span><span>↑↓ 选择 · Enter 执行 · Esc 关闭</span></div>` +
      bodyHtml;
    menuEl.hidden = false;
    slashOpen = true;
  }

  function executeSlashItem(item) {
    const r = slashRange;
    closeSlashMenu();
    if (!item) return;
    if (item.insert !== undefined) {
      const start = r ? r.start : 0;
      const end = r ? r.end : text.value.length;
      const prefix = text.value.slice(0, start);
      const suffix = text.value.slice(end);
      text.value = prefix + item.insert + suffix;
      const nextPos = prefix.length + item.insert.length;
      text.focus();
      try {
        text.setSelectionRange(nextPos, nextPos);
      } catch {}
      inputSize();
      if (!m) setMascotState(text.value.trim() ? 'listening' : 'idle');
      return;
    }
    if (r) {
      text.value = (text.value.slice(0, r.start) + text.value.slice(r.end)).trimStart();
      inputSize();
    }
    if (typeof item.run === 'function') {
      Promise.resolve(item.run()).catch((err) => notify(err.message));
    }
  }

  text.addEventListener('keydown', (e) => {
    if (slashOpen && slashItems.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx + 1) % slashItems.length;
        renderSlashActive();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx - 1 + slashItems.length) % slashItems.length;
        renderSlashActive();
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey && !e.isComposing) || e.key === 'Tab') {
        e.preventDefault();
        executeSlashItem(slashItems[slashActiveIdx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSlashMenu();
        return;
      }
    }
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      !e.isComposing &&
      (e.ctrlKey || e.metaKey || !narrow())
    ) {
      e.preventDefault();
      el('compose').requestSubmit();
    }
  });
  text.addEventListener('input', () => {
    inputSize();
    updateSlashMenu();
    if (!m) setMascotState(text.value.trim() ? 'listening' : 'idle');
  });
  text.addEventListener('click', () => {
    if (text.value.includes('/')) updateSlashMenu();
  });
  text.addEventListener('focus', () => {
    if (!m && !text.value.trim()) setMascotState('listening');
  });
  text.addEventListener('blur', () => {
    closeSlashMenu();
    if (!m && !text.value.trim()) setMascotState('idle');
  });
  el('compose').addEventListener('submit', submit);
  el('send').innerHTML = i('arrow', 19);
  window.addEventListener('online', () => polling(0));
  window.addEventListener('offline', () => connection(false));
  document.addEventListener('visibilitychange', () => polling(0));
  window.addEventListener('resize', () => {
    if (m && tab === 'plan' && planMode === 'dag') drawDagEdges();
  });
  window.addEventListener('popstate', () =>
    open(location.hash.slice(1)).catch((e) => notify(e.message))
  );
  matchMedia('(max-width:800px)').addEventListener('change', () => {
    menu(false);
    header();
    inputSize();
    if (m && tab === 'plan' && planMode === 'dag') drawDagEdges();
  });

  const viewport = () => {
    if (window.visualViewport && narrow() && window.visualViewport.scale === 1) {
      document.body.style.height = window.visualViewport.height + 'px';
    } else document.body.style.removeProperty('height');
  };
  window.visualViewport?.addEventListener('resize', viewport);
  viewport();

  document.fonts?.ready.then(() => {
    if (m && tab === 'plan' && planMode === 'dag') drawDagEdges();
  });

  // Live elapsed timer & home clock tick
  tickTimer = setInterval(() => {
    if (document.hidden) return;
    const clockNodes = $$('[data-now-clock]');
    if (clockNodes.length) {
      const { clock } = greetingMeta();
      clockNodes.forEach((n) => (n.textContent = clock));
    }
    if (!m || ended(m.phase)) return;
    const ms = Date.now() - m.started;
    $$('[data-elapsed]').forEach((n) => (n.textContent = durationCompact(ms)));
    $$('[data-elapsed-long]').forEach((n) => (n.textContent = duration(ms)));
  }, 1000);
  window.addEventListener('beforeunload', () => clearInterval(tickTimer));

  document.addEventListener('change', (e) => {
    const targetEl = e.target;
    if (targetEl?.dataset?.skillEnabled) {
      const aid = targetEl.dataset.skillEnabled;
      if (!skillDraftAgents) skillDraftAgents = structuredClone(agents || {});
      if (skillDraftAgents[aid]) skillDraftAgents[aid].enabled = Boolean(targetEl.checked);
      return;
    }
    if (targetEl?.dataset?.skillSlots) {
      const aid = targetEl.dataset.skillSlots;
      const n = Math.max(1, Math.min(16, Number(targetEl.value) || 1));
      if (!skillDraftAgents) skillDraftAgents = structuredClone(agents || {});
      if (skillDraftAgents[aid]) skillDraftAgents[aid].slots = n;
      return;
    }
    const sel = targetEl;
    if (!sel?.dataset?.mrRole) return;
    const roleKey = sel.dataset.mrRole;
    const field = sel.dataset.mrField;
    const rp = ensureDraftRoles();
    if (roleKey.startsWith('worker.')) {
      const aid = roleKey.slice(7);
      if (!rp.worker[aid]) rp.worker[aid] = {};
      rp.worker[aid][field] = sel.value;
    } else {
      rp[roleKey][field] = sel.value;
      if (roleKey === 'planner' && field === 'agent') {
        const cat = catalogFor(sel.value);
        rp.planner.model = agents?.[sel.value]?.profile?.model || cat.models[0]?.value || '';
        rp.planner.effort = agents?.[sel.value]?.profile?.effort || cat.efforts[0]?.value || 'low';
        if (sheet?.open) openModelRouter();
      }
    }
    renderStatusBar();
    if (!m && !sheet?.open) home();
  });

  /* ─────────────────── Sidebar Horizontal Resizer & Touch Swipe ─────────────────── */
  function setSidebarWidth(px, persist = true) {
    const clamped = Math.max(176, Math.min(480, Math.round(Number(px) || 248)));
    document.documentElement.style.setProperty('--sidebar-w', clamped + 'px');
    if (persist) local('sidebarW', String(clamped));
  }

  function initSidebarResizer() {
    const savedW = Number(local('sidebarW'));
    if (savedW >= 176 && savedW <= 480) setSidebarWidth(savedW, false);
    const sash = el('sb-resizer');
    if (sash) {
      sash.addEventListener('dblclick', () => setSidebarWidth(262, true));
      sash.addEventListener('pointerdown', (e) => {
        if (narrow() || document.body.classList.contains('slim')) return;
        e.preventDefault();
        sash.setPointerCapture?.(e.pointerId);
        document.body.classList.add('resizing');
        const move = (ev) => setSidebarWidth(ev.clientX, false);
        const up = (ev) => {
          document.body.classList.remove('resizing');
          setSidebarWidth(ev.clientX, true);
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
    }
    let touchX = null,
      touchY = null;
    document.addEventListener(
      'touchstart',
      (e) => {
        if (!narrow() || e.touches.length !== 1) return;
        touchX = e.touches[0].clientX;
        touchY = e.touches[0].clientY;
      },
      { passive: true }
    );
    document.addEventListener(
      'touchend',
      (e) => {
        if (touchX === null || !narrow() || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchX;
        const dy = Math.abs(e.changedTouches[0].clientY - touchY);
        if (dy < 60) {
          if (touchX < 36 && dx > 48 && !document.body.classList.contains('open')) menu(true);
          else if (dx < -48 && document.body.classList.contains('open')) menu(false);
        }
        touchX = null;
        touchY = null;
      },
      { passive: true }
    );
  }

  /* ─────────────────── Crystalline Multi-Layer Parallax Snowfall ─────────────────── */
  function setSnow(on) {
    snowEnabled = Boolean(on);
    local('snow', snowEnabled ? '1' : '0');
    document.body.classList.toggle('no-snow', !snowEnabled);
    if (snowEnabled) startSnowLoop();
    else if (snowRaf) {
      cancelAnimationFrame(snowRaf);
      snowRaf = 0;
    }
  }

  let flakes = [];
  let snowSprites = { dark: [], light: [] };

  function buildFlakeSprite(kind, isDark) {
    const size = 48;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2;
    const main = isDark ? '242,248,255' : '102,148,198';
    const glow = isDark ? '186,222,255' : '142,182,224';

    if (kind === 0) {
      // Soft bokeh radial glow flake (never a hard dot)
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.88);
      grad.addColorStop(0, `rgba(${main},0.92)`);
      grad.addColorStop(0.32, `rgba(${glow},0.48)`);
      grad.addColorStop(0.7, `rgba(${glow},0.12)`);
      grad.addColorStop(1, `rgba(${glow},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(mid, mid, mid * 0.88, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 1) {
      // 6-pointed dendritic snowflake crystal with side barbs
      g.translate(mid, mid);
      g.strokeStyle = `rgba(${main},0.92)`;
      g.shadowColor = `rgba(${glow},0.55)`;
      g.shadowBlur = 4;
      g.lineCap = 'round';
      for (let a = 0; a < 6; a++) {
        g.save();
        g.rotate((a * Math.PI) / 3);
        g.lineWidth = 2.0;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -17);
        g.stroke();
        g.lineWidth = 1.45;
        // outer V barb
        g.beginPath();
        g.moveTo(-4.8, -10.5);
        g.lineTo(0, -14.2);
        g.lineTo(4.8, -10.5);
        g.stroke();
        // inner V barb
        g.beginPath();
        g.moveTo(-5.6, -5.8);
        g.lineTo(0, -9.2);
        g.lineTo(5.6, -5.8);
        g.stroke();
        g.restore();
      }
      g.fillStyle = `rgba(${main},0.95)`;
      g.beginPath();
      g.arc(0, 0, 2.2, 0, Math.PI * 2);
      g.fill();
    } else {
      // Delicate diamond-star crystal
      g.translate(mid, mid);
      g.strokeStyle = `rgba(${main},0.88)`;
      g.shadowColor = `rgba(${glow},0.5)`;
      g.shadowBlur = 3;
      g.lineCap = 'round';
      for (let a = 0; a < 6; a++) {
        g.save();
        g.rotate((a * Math.PI) / 3);
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(0, -2);
        g.lineTo(0, -14.5);
        g.stroke();
        g.lineWidth = 1.25;
        g.beginPath();
        g.moveTo(-3.2, -7.8);
        g.lineTo(0, -11.2);
        g.lineTo(3.2, -7.8);
        g.stroke();
        g.restore();
      }
      g.fillStyle = `rgba(${main},0.95)`;
      g.beginPath();
      for (let a = 0; a < 6; a++) {
        const ang = (a * Math.PI) / 3;
        const px = Math.cos(ang) * 4.4;
        const py = Math.sin(ang) * 4.4;
        if (a === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
    }
    return c;
  }

  function startSnowLoop() {
    const canvas = el('pa-snow');
    if (!canvas || snowRaf || !snowEnabled) return;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      document.body.classList.add('no-snow');
      return;
    }
    if (!snowSprites.dark.length) {
      snowSprites.dark = [0, 1, 2].map((k) => buildFlakeSprite(k, true));
      snowSprites.light = [0, 1, 2].map((k) => buildFlakeSprite(k, false));
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    if (!flakes.length) {
      resize();
      window.addEventListener('resize', resize);
      for (let k = 0; k < 46; k++) {
        const z = 0.35 + Math.random() * 0.65; // depth parallax
        const kind = k % 5 === 0 ? 1 : k % 5 === 2 ? 2 : 0; // crisp mix of crystals & soft bokeh
        const size = kind === 0 ? 7 + z * 11 : 10 + z * 14;
        flakes.push({
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          z,
          kind,
          size,
          vy: (0.28 + z * 0.72) * (kind === 0 ? 0.85 : 1),
          vx: -0.15 + Math.random() * 0.3,
          sway: 0.25 + z * 0.45,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.018 * (0.6 + z),
          alpha: (kind === 0 ? 0.26 : 0.48) + z * 0.36,
          twinklePhase: Math.random() * Math.PI * 2,
        });
      }
    }
    let windTick = 0;
    const frame = () => {
      if (!snowEnabled) {
        snowRaf = 0;
        return;
      }
      if (!document.hidden) {
        const w = window.innerWidth,
          ht = window.innerHeight;
        ctx.clearRect(0, 0, w, ht);
        windTick += 0.004;
        const gust = Math.sin(windTick) * 0.28 + Math.sin(windTick * 2.3) * 0.12;
        const sprites = theme === 'dark' ? snowSprites.dark : snowSprites.light;
        for (const f of flakes) {
          f.phase += 0.01 + f.z * 0.008;
          f.twinklePhase += 0.024;
          f.rot += f.rotSpeed;
          f.y += f.vy;
          f.x += f.vx + gust * f.z + Math.sin(f.phase) * f.sway;
          if (f.y > ht + f.size) {
            f.y = -f.size;
            f.x = Math.random() * w;
          }
          if (f.x < -f.size) f.x = w + f.size;
          if (f.x > w + f.size) f.x = -f.size;
          const shimmer = 0.8 + 0.2 * Math.sin(f.twinklePhase);
          ctx.save();
          ctx.globalAlpha = Math.min(0.95, f.alpha * shimmer);
          ctx.translate(f.x, f.y);
          if (f.kind !== 0) ctx.rotate(f.rot);
          ctx.drawImage(sprites[f.kind], -f.size / 2, -f.size / 2, f.size, f.size);
          ctx.restore();
        }
      }
      snowRaf = requestAnimationFrame(frame);
    };
    snowRaf = requestAnimationFrame(frame);
  }

  window.addEventListener('pa-host-open', (ev) => {
    const d = ev.detail || {};
    if (d.action === 'skills') {
      action('skills').catch((e) => notify(e.message));
      return;
    }
    if (d.action === 'models') {
      action('models').catch((e) => notify(e.message));
      return;
    }
    if (typeof d.missionId === 'string') {
      open(d.missionId).catch((e) => notify(e.message));
    }
  });

  (async () => {
    initSidebarResizer();
    const saved = local('theme') || window.__PA_INITIAL_THEME__;
    applyTheme(saved || 'dark');
    const savedSnow = local('snow');
    snowEnabled = savedSnow === null ? !matchMedia('(prefers-reduced-motion: reduce)').matches : savedSnow === '1';
    document.body.classList.toggle('no-snow', !snowEnabled);
    if (snowEnabled) startSnowLoop();
    try {
      await list();
      await loadModels(false);
      loadUsage(false).catch(() => {});
      loadSkillsData().catch(() => {});
      const id =
        window.__PA_OPEN_MISSION__ !== undefined
          ? window.__PA_OPEN_MISSION__
          : offline
            ? 'demo'
            : location.hash.slice(1);
      await open(
        id === 'demo' || rows.some((x) => x.id === id)
          ? id
          : rows.find((x) => !ended(x.phase))?.id || ''
      );
      if (window.__PA_INITIAL_ACTION__ === 'skills') {
        await action('skills');
      } else if (window.__PA_INITIAL_ACTION__ === 'models') {
        await action('models');
      }
    } catch (error) {
      await open();
      connection(false);
      notify(error.message);
    }
    if (!offline) polling(2500);
  })();
})();
