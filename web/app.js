(() => {
  const $ = (s) => document.querySelector(s),
    main = $('#main'),
    modal = $('#modal'),
    offline = window.preview;
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]
    );
  const paths = {
    desk: 'M3 4h7v7H3z M14 4h7v4h-7z M3 15h7v5H3z M14 12h7v8h-7z',
    history: 'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2',
    bot: 'M5 7h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2 M12 7V3h-2 M8.5 12v3m7-3v3 M1 12v3m22-3v3',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    tick: 'M5 12l4 4L19 6',
    done: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M8 12l3 3 5-6',
    date: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
    time: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
    flow: 'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3V6h3 M12 12v6h3',
    list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
    box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10M7.5 4.5l9 5',
    doc: 'M14 2H6q-2 0-2 2v16q0 2 2 2h12q2 0 2-2V8z M14 2v6h6M8 13h8M8 17h6',
    sheet: 'M4 4h16v16H4z M4 9h16M4 14h16M10 10v10',
    dl: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    right: 'M5 12h14m-6-6 6 6-6 6',
    next: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    fit: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
    activity: 'M2 12h5l4-9 4 18 3-9h4',
    replay: 'M4 10a8 8 0 1 1 1 7 M4 4v6h6 M11 9l5 3-5 3Z',
    settings:
      'M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2 M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    filter: 'M3 5h18M6 12h12M9 19h6',
    layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
    play: 'M7 4l13 8-13 8Z',
    pause: 'M8 5v14M16 5v14',
    stop: 'M5 5h14v14H5z',
    flask: 'M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
    gear: 'M10 2h4l1 3 2 1 3-.4 2 3.5-2 2v2l2 2-2 3.5-3-.6-2 1-1 3h-4l-1-3-2-1-3 .6-2-3.5 2-2v-2l-2-2 2-3.5 3 .4 2-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  };
  function icon(k, size = 17) {
    return (
      '<svg aria-hidden="true" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[k] +
      '"/></svg>'
    );
  }
  const names = {
    pi: 'Codex 主控',
    claude: 'Claude Code',
    codex: 'Codex',
    antigravity: 'Antigravity',
  };
  const logo =
    '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M2 13Q5 5 13 5H35L32 12H27L24 24Q23 27 29 25L27 31Q14 35 17 24L20 12H15L10 31H3L8 13Z" fill="currentColor"/></svg>';
  function mark(k) {
    const svg =
      k === 'pi'
        ? logo
        : k === 'claude'
          ? '<svg viewBox="0 0 32 32">' +
            Array.from(
              { length: 14 },
              (_, j) =>
                '<path transform="rotate(' +
                j * 25.7 +
                ' 16 16)" d="M14 16L' +
                (j % 3 ? 14 : 13) +
                ' 2L17 ' +
                (j % 2 ? 1 : 3) +
                'L18 16Z" fill="currentColor"/>'
            ).join('') +
            '</svg>'
          : k === 'codex'
            ? '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5h18l5 11-5 11H7L2 16Z"/><path d="m10 12 4 4-4 4m7 0h5"/></svg>'
            : icon('bot');
    return '<span class="mark ' + esc(k) + '">' + svg + '</span>';
  }
  const art = `<svg class="art" viewBox="0 0 180 140" fill="none" aria-hidden="true">
<defs>
<linearGradient id="top" x2=".3" y2="1"><stop stop-color="#ffe6c2"/><stop offset="1" stop-color="#ff9245"/></linearGradient>
<linearGradient id="edge"><stop stop-color="#c55e27"/><stop offset=".6" stop-color="#ffae64"/><stop offset="1" stop-color="#ff8239"/></linearGradient>
<pattern id="dots" width="3" height="3" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".65" fill="#80351b"/></pattern>
<g id="page"><path d="M35 60v5l58 32 58-33v-5" fill="url(#edge)" stroke="#ffab66"/><path d="M35 60 94 27 151 59 93 92Z" fill="url(#top)" stroke="#ffe0b4"/></g>
</defs>
<g stroke="#ff994c" opacity=".46" stroke-dasharray="3 4"><path d="m0 69 99 57 81-47M9 124l169-96M8 19l166 95M10 90l137-78"/></g>
<g fill="#ffac56"><path d="m27 31 2 6 5 1-5 2-2 6-2-6-5-2 5-1zM145 17l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><circle cx="28" cy="97" r="2"/><circle cx="160" cy="83" r="2"/></g>
<use href="#page" y="20" opacity=".69"/><use href="#page" y="11"/><use href="#page"/>
<path d="M35 60 94 27 151 59 93 92Z" fill="url(#dots)" opacity=".28"/>
<g transform="matrix(1 .56 -1 .56 94 37)" fill="#a44820"><rect width="27" height="5" rx="1"/><path d="M0 12h40v2H0zM0 19h40v2H0zM0 26h31v2H0zM0 33h35v2H0z"/></g></svg>`;
  const btn = (a, t, i = '', cl = '') =>
    '<button type="button" class="' +
    cl +
    '" data-act="' +
    a +
    '" title="' +
    esc(t) +
    '">' +
    (i ? icon(i) : '') +
    t +
    '</button>';
  const ib = (a, t, i) =>
    '<button type="button" title="' +
    t +
    '" aria-label="' +
    t +
    '" data-act="' +
    a +
    '" class="icon">' +
    icon(i) +
    '</button>';
  const date = (t) => new Date(t).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }),
    time = (t) => date(t).slice(-8);
  const labels = {
    DONE: '已完成',
    PLAN: '规划中',
    ASSIGN: '分配中',
    CRITIC: '审查中',
    CLARIFY: '等待澄清',
    WORK: '执行中',
    BLOCKED: '需要处理',
    EXPIRED: '已超时',
    CANCELLED: '已取消',
    WAITING: '等待中',
    PASSED: '已通过',
    VERIFYING: '验收中',
    UNKNOWN: '状态待确认',
    RUNNING: '执行中',
    DRAFT: '草稿',
  };
  const label = (s) => labels[s] || s;
  const complete = (s) => ['DONE', 'PASSED'].includes(s);
  const ended = (s) => ['DONE', 'CANCELLED', 'EXPIRED', 'INCOMPLETE'].includes(s);
  const demoTitles = { amounts: '金额换算', units: '单位说明', report: '汇总报告' };
  let m,
    source,
    rows = [],
    agents = {},
    live = false,
    page = 'desk',
    view = 'flow',
    zoom = 1,
    filter = 'all',
    limit = 6,
    toastTimer,
    playing = null,
    step = 0,
    seq = 0;
  function saved(k, f) {
    try {
      return JSON.parse(localStorage.getItem('pi-' + k)) ?? f;
    } catch {
      return f;
    }
  }
  function store(k, v) {
    try {
      localStorage.setItem('pi-' + k, JSON.stringify(v));
    } catch {
      notice('浏览器未允许本地保存');
    }
  }
  let drafts = saved('drafts', []),
    motion = saved('motion', true);
  function notice(t) {
    if (modal.open) {
      let tip = modal.querySelector('.error');
      if (!tip) {
        tip = document.createElement('p');
        tip.className = 'error';
        modal.querySelector('article').appendChild(tip);
      }
      tip.textContent = t;
      return;
    }
    $('#toast').textContent = t;
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2700);
  }
  async function api(path, body) {
    const res = await fetch(
      '/api/' + path,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Pi-UI': '1' },
            body: JSON.stringify(body),
          }
        : {}
    );
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    return data;
  }
  async function index() {
    const info = offline ? { agents: offline.agents, rows: [], live: false } : await api('list');
    rows = info.rows;
    agents = info.agents;
    live = info.live;
  }
  async function openTask(id) {
    stop();
    const n = ++seq;
    const data = offline ? offline.demo : await api('task?id=' + encodeURIComponent(id));
    if (n !== seq) return;
    source = m = data;
    page = 'desk';
    filter = 'all';
    zoom = 1;
    limit = 6;
    view = 'flow';
    render();
    window.scrollTo(0, 0);
  }
  const title = (k) =>
    (m.id === 'demo' && demoTitles[k]) || m.plan?.tasks.find((t) => t.id === k)?.work || k;
  function top() {
    const nav = [
      ['desk', '工作台'],
      ['history', '任务记录'],
      ['bot', '智能体'],
      ['layers', '记忆库'],
    ];
    $('#bar').innerHTML =
      '<button class="brand" data-act="desk">' +
      logo +
      'Personal Agent</button><nav>' +
      nav.map(([k, t]) => btn(k, t, k, page === k ? 'active' : '')).join('') +
      '</nav><div class="user"><span class="connection"><i></i>' +
      (offline ? '离线演练' : live ? '执行已启用' : '本地服务在线') +
      '</span>' +
      ib('options', '设置', 'gear') +
      '<button class="avatar" data-act="profile" aria-label="个人工作区"><svg viewBox="0 0 32 32" fill="#30231e"><path d="M6 24V10h3V7h2v3h3v2h5v-2h3V7h2v3h2v14h-3v2H9v-2Z"/><path fill="#ffe4bd" d="M10 16h3v4h-3zm10 0h3v4h-3zm-5 6h3v1h-3z"/></svg></button></div>';
    document.body.classList.toggle('still', !motion);
  }
  function status(s) {
    return (
      '<span class="pill ' +
      (complete(s) ? 'green' : s === 'BLOCKED' ? 'red' : '') +
      '">' +
      icon(complete(s) ? 'done' : 'time', 14) +
      esc(label(s)) +
      '</span>'
    );
  }
  function shell() {
    const demo = m.id === 'demo',
      dur = ((m.finished || m.events.at(-1)?.time || m.started) - m.started) / 1000;
    return (
      '<section class="hero"><div><div class="heading"><h1>' +
      esc(m.title) +
      '</h1>' +
      status(m.paused ? '已暂停' : m.phase) +
      '</div><div class="meta"><span>' +
      icon(demo ? 'flask' : 'bot', 15) +
      (demo ? '演练任务' : '真实任务') +
      '</span><b></b><span>' +
      icon('date', 15) +
      date(m.started).slice(0, 16) +
      '</span><b></b><span>' +
      icon('time', 15) +
      dur.toFixed(1) +
      ' 秒</span></div></div><div class="actions">' +
      (demo
        ? btn('replay', playing ? '结束回放' : '回放任务', playing ? 'stop' : 'replay')
        : !ended(m.phase) && live
          ? btn('askcontroller', '询问主控', 'bot') +
            btn('toggle', m.paused ? '恢复派发' : '暂停派发', m.paused ? 'play' : 'pause') +
            ib('cancel', '取消任务', 'stop')
          : btn('details', '任务详情', 'doc')) +
      btn('new', '新建任务', 'plus', 'primary') +
      '</div></section>'
    );
  }
  const nodes = () => [
    {
      id: '@',
      agent: 'pi',
      state: m.plan ? 'PASSED' : ended(m.phase) ? m.phase : 'RUNNING',
      work: '任务分配',
      needs: [],
    },
    ...(m.plan?.tasks || []).map((t) => ({
      ...t,
      work: title(t.id),
      ...m.tasks[t.id],
      needs: t.needs.length ? t.needs : ['@'],
    })),
  ];
  function graph() {
    const all = nodes(),
      byId = new Map(all.map((t) => [t.id, t]));
    if (view === 'list')
      return (
        '<div class="tasklist">' +
        all
          .map(
            (t) =>
              '<button class="row" data-act="node:' +
              esc(t.id) +
              '">' +
              mark(t.agent) +
              '<span>' +
              esc(t.work) +
              '</span><small>' +
              esc(names[t.agent] || t.agent) +
              '</small>' +
              status(t.state) +
              icon('next') +
              '</button>'
          )
          .join('') +
        '</div>'
      );
    const level = (t) =>
      t.level ??
      (t.level = t.needs.length ? 1 + Math.max(...t.needs.map((k) => level(byId.get(k)))) : 0);
    const cols = [];
    for (const t of all) (cols[level(t)] ??= []).push(t);
    const vert = window.innerWidth <= 650;
    const w = vert
        ? Math.max(424, 208 * Math.max(...cols.map((l) => l.length)) + 8)
        : Math.max(780, cols.length * 250 + 30),
      h = vert
        ? Math.max(410, cols.length * 144)
        : Math.max(326, Math.max(...cols.map((l) => l.length)) * 146 + 34);
    const xgap = (w - 282) / Math.max(1, cols.length - 1);
    cols.forEach((l, j) =>
      l.forEach((t, i) => {
        if (vert) {
          t.x = w / 2 + (i - (l.length - 1) / 2) * 208;
          t.y = cols.length === 1 ? h / 2 : 62 + ((h - 124) * j) / (cols.length - 1);
          return;
        }
        t.x = cols.length === 1 ? w / 2 : 141 + j * xgap;
        t.y = h / 2 + (i - (l.length - 1) / 2) * 146 - 6;
      })
    );
    const lines = all
      .flatMap((t) =>
        t.needs.map((k) => {
          const from = byId.get(k),
            x = from.x + 94,
            y = from.y,
            x2 = t.x - 94,
            c = (x2 + x) / 2;
          if (vert) {
            const a = y + 45,
              b = t.y - 45,
              mid = (a + b) / 2;
            return (
              '<path class="' +
              (complete(from.state) ? 'lit' : '') +
              '" d="M' +
              from.x +
              ' ' +
              a +
              'C' +
              from.x +
              ' ' +
              (mid + 12) +
              ' ' +
              t.x +
              ' ' +
              (mid - 12) +
              ' ' +
              t.x +
              ' ' +
              b +
              '"/>'
            );
          }
          return (
            '<path class="' +
            (complete(from.state) ? 'lit' : '') +
            '" d="M' +
            x +
            ' ' +
            y +
            'H' +
            (x + 10) +
            ' C' +
            (c + 10) +
            ' ' +
            y +
            ' ' +
            (c - 10) +
            ' ' +
            t.y +
            ' ' +
            (x2 - 10) +
            ' ' +
            t.y +
            'H' +
            x2 +
            '"/>'
          );
        })
      )
      .join('');
    const cards = all
      .map(
        (t) =>
          '<button data-act="node:' +
          esc(t.id) +
          '" class="node ' +
          (t.id === '@' ? 'root ' : '') +
          (complete(t.state) ? 'pass' : t.state === 'WAITING' ? '' : 'busy') +
          '" style="left:' +
          t.x +
          'px;top:' +
          t.y +
          'px">' +
          (t.needs.length ? '<i class="port in"></i>' : '') +
          (all.some((x) => x.needs.includes(t.id)) ? '<i class="port out"></i>' : '') +
          '<div>' +
          mark(t.agent) +
          '<strong>' +
          esc(names[t.agent] || t.agent || '待分配') +
          '</strong><span title="' +
          esc(label(t.state)) +
          '">' +
          icon(complete(t.state) ? 'tick' : 'time', 14) +
          '</span></div><p>' +
          esc(t.work) +
          '</p></button>'
      )
      .join('');
    return (
      '<div class="canvas"><div class="pan"><div class="space"><div class="drawing" style="width:' +
      w +
      'px;height:' +
      h +
      'px"><svg width="' +
      w +
      '" height="' +
      h +
      '" class="wires">' +
      lines +
      '</svg>' +
      cards +
      '</div></div></div><div class="zoom">' +
      ib('minus', '缩小', 'minus') +
      '<output></output>' +
      ib('plus', '放大', 'plus') +
      ib('fit', '适应画布', 'fit') +
      '</div><div class="legend"><i></i>已通过 <i></i>执行中 <i></i>等待中</div></div>'
    );
  }
  function fit() {
    const pan = $('.pan'),
      g = $('.drawing');
    if (!pan || !g) return;
    const scale =
      Math.max(
        innerWidth <= 650 ? 0.64 : 0.71,
        Math.min(1.25, pan.clientWidth / g.offsetWidth, pan.clientHeight / g.offsetHeight)
      ) * zoom;
    g.style.transform = 'scale(' + scale + ')';
    $('.space').style.width = g.offsetWidth * scale + 'px';
    $('.space').style.height = g.offsetHeight * scale + 'px';
    $('output').textContent = Math.round(zoom * 100) + '%';
  }
  function outputs() {
    return Object.entries(m.tasks)
      .filter(([, t]) => complete(t.state))
      .flatMap(([k, t]) =>
        (t.manifest?.files || []).map((f, i) => ({ ...f, k, i, final: k === m.plan.final }))
      )
      .sort((a, b) => Number(b.final) - Number(a.final));
  }
  function results() {
    const files = outputs(),
      f = files[0];
    return (
      '<aside class="panel"><h2>' +
      icon('box', 20) +
      '交付成果 <em>' +
      files.length +
      '</em></h2><div class="files">' +
      (m.phase === 'DONE' && m.tasks[m.plan?.final]?.review?.report
        ? btn('finalreport', '查看最终报告', 'doc', 'primary')
        : '') +
      (f?.final
        ? '<button class="cover" data-act="file:0">' +
          art +
          '<span>最终交付</span><strong>' +
          esc(f.name) +
          '</strong><small>查看内容 ' +
          icon('right', 16) +
          '</small></button>'
        : '<div class="empty">等待最终验收</div>') +
      files
        .map((x, i) =>
          i === 0 && f.final
            ? ''
            : '<div class="item"><button data-act="file:' +
              i +
              '"><span class="ft ' +
              (x.name.endsWith('csv') ? 'csv' : '') +
              '">' +
              icon(x.name.endsWith('csv') ? 'sheet' : 'doc', 20) +
              '</span><span><strong>' +
              esc(x.name) +
              '</strong><small>' +
              esc(title(x.k)) +
              '</small></span></button>' +
              ib('dl:' + i, '下载 ' + esc(x.name), 'dl') +
              '</div>'
        )
        .join('') +
      '</div></aside>'
    );
  }
  function describe(e) {
    const d = e.data,
      k = e.target,
      t = title(k),
      a = m.tasks[k]?.agent || 'pi';
    if (e.kind === 'state' && d.phase === 'DONE')
      return ['pi', '任务已完成，全部交付物已通过验收', '完成'];
    if (e.kind === 'verifier_repair_started') return ['codex', '正在修复最终成果', '执行'];
    if (e.kind === 'verifier_repaired') return ['codex', '已提交修复版本，等待复测', '提交'];
    if (e.kind === 'controller_recovered') return ['pi', '已从检查点恢复主会话', '恢复'];
    if (e.kind === 'service_restart')
      return ['pi', (d.role === 'serve' ? '主控' : '执行管理器') + '正在重启', '恢复'];
    if (e.kind === 'setup_recovered') return ['pi', t + ' · 原请求尚未发出，已回到队列', '恢复'];
    if (e.kind === 'diagnosed')
      return [
        'pi',
        t + ' · ' + d.reason,
        d.action === 'SELF_CHECK' ? '自查' : d.action === 'WAIT' ? '等待' : '待处理',
      ];
    if (e.kind === 'memory_recall' && d.ids.length)
      return [
        'pi',
        '向 ' + (d.agent || e.target) + ' 提供了 ' + d.ids.length + ' 条候选经验',
        '记忆',
      ];
    if (e.kind === 'controller_session')
      return ['pi', d.method === 'session/new' ? '主控会话已建立' : '主控会话已恢复', '调度'];
    if (e.kind === 'verifier_coverage_retry')
      return ['codex', '验收漏项，已请求原会话核对全部 ' + d.expected + ' 项', '验收'];
    if (e.kind === 'user_message') return ['pi', '你的追问 · ' + d.text, '提问'];
    if (e.kind === 'assistant_reply') return ['pi', d.text || d.error, '主控答复'];
    if (e.kind === 'memory_failed' || e.kind === 'memory_skipped')
      return [
        'pi',
        e.kind === 'memory_failed' ? '经验归档失败' : '检测到敏感内容，本次跳过归档',
        '记忆',
      ];
    if (e.kind === 'compaction') return ['pi', '已保存主会话上下文摘要', '记录'];
    if (e.kind === 'memory_saved') return ['pi', t + ' · 已记录任务经验', '记录'];
    if (e.kind === 'verdict')
      return [
        'codex',
        t +
          ' · ' +
          (d.result === 'PASS'
            ? '验收通过'
            : d.result === 'FAIL'
              ? '验收未通过，等待修正'
              : '需要补充证据'),
        d.result === 'PASS' ? '通过' : '待处理',
      ];
    if (e.kind === 'planner_question') return [m.planner || 'claude', d.question, '待澄清'];
    if (e.kind === 'planner_answer') return ['pi', '已将回答交回规划会话', '规划'];
    if (e.kind === 'worker_question') return [a, t + ' · ' + d.question, '待处理'];
    if (e.kind === 'worker_answer') return ['pi', t + ' · 已回答，继续原任务', '执行'];
    if (e.kind === 'verification_started') return ['codex', t + ' · 开始验收', '验收'];
    if (e.kind === 'execution_evidence')
      return [
        'pi',
        t + ' · 已归集 ' + d.workers + ' 个任务的 ' + d.calls + ' 次工具调用',
        d.gaps.length ? '待处理' : '证据',
      ];
    if (e.kind === 'candidate')
      return [
        a,
        '提交 ' +
          d.files.map((f) => f.name).join('、') +
          (d.attempt > 1 ? ' 第 ' + d.attempt + ' 版' : '') +
          '，等待验收',
        '提交',
      ];
    if (e.kind === 'queued' && d.role === 'worker')
      return [d.agent, (d.body.feedback ? '继续处理' : '开始执行') + '「' + t + '」', '执行'];
    if (e.kind === 'assignment') return ['pi', '已分配 ' + d.length + ' 个子任务', '分配'];
    if (e.kind === 'plan_diagnosis') return ['codex', '计划诊断完成', d.findings.length + ' 项'];
    if (e.kind === 'plan_refined')
      return [m.planner || 'claude', '规划者已定稿，结构校验通过', '定稿'];
    if (e.kind === 'plan_approved') return ['codex', '计划审查通过', '通过'];
    if (e.kind === 'request') return ['pi', d.request, '创建'];
    if (e.kind === 'queued' && d.role === 'planner')
      return [
        d.agent || m.planner || 'claude',
        d.body?.stage === 'refine' ? '根据诊断修订计划' : '制定执行计划',
        '规划',
      ];
    if (
      [
        'exception',
        'needs_attention',
        'allocation_error',
        'control_rejected',
        'delivery_unknown',
        'quiet',
      ].includes(e.kind)
    )
      return [a, d.reason || d.error || d.note || '请核对任务状态', '待处理'];
    if (e.kind === 'progress' || e.kind === 'control')
      return ['pi', d.kind || '定时进度更新', '记录'];
  }
  function logs() {
    const rows = m.events
      .slice()
      .reverse()
      .map((e) => {
        const x = describe(e);
        if (filter === 'raw') return [e, ['pi', e.kind + ' · ' + e.target, '#' + e.id]];
        if (!x || (filter !== 'all' && filter !== x[0] && filter !== x[2])) return;
        return [e, x];
      })
      .filter(Boolean);
    return (
      '<section class="panel logs"><div class="head"><h2>' +
      icon('activity', 20) +
      '活动日志</h2><label>' +
      icon('filter', 16) +
      '<select aria-label="筛选日志" id="filter">' +
      Object.entries({
        all: '全部活动',
        codex: 'Codex',
        claude: 'Claude Code',
        pi: 'Personal Agent',
        待处理: '待处理',
        raw: '原始事件',
      })
        .map(
          ([v, t]) =>
            '<option value="' + v + '" ' + (v === filter ? 'selected' : '') + '>' + t + '</option>'
        )
        .join('') +
      '</select>' +
      icon('down', 14) +
      '</label></div>' +
      (rows
        .slice(0, limit)
        .map(
          ([e, [a, msg, type]]) =>
            '<button class="log" data-act="event:' +
            e.id +
            '"><time>' +
            time(e.time) +
            '</time><span>' +
            mark(a) +
            esc(names[a] || a) +
            '</span><span class="msg">' +
            esc(msg) +
            '</span><span class="tag ' +
            (['通过', '完成'].includes(type) ? 'green' : type === '待处理' ? 'red' : '') +
            '">' +
            esc(type) +
            '</span>' +
            icon('next', 16) +
            '</button>'
        )
        .join('') || '<div class="empty">暂无匹配的活动</div>') +
      (rows.length > limit ? btn('more', '显示更多', 'down', 'more') : '') +
      '</section>'
    );
  }
  function render() {
    top();
    if (page === 'desk') {
      const ts = Object.values(m.tasks);
      main.innerHTML =
        shell() +
        (m.phase === 'CLARIFY' && m.plannerQuestion
          ? '<div class="alert">' +
            esc(m.plannerQuestion.question) +
            ' ' +
            (live ? btn('clarification', '回答规划问题', 'right', 'primary') : '') +
            '</div>'
          : '') +
        (m.error ? '<p class="alert">' + esc(m.error) + '</p>' : '') +
        '<div class="grid"><section class="panel board"><div class="head"><h2>' +
        icon('flow', 20) +
        '任务编排 <small>' +
        ts.filter((t) => complete(t.state)).length +
        ' / ' +
        ts.length +
        ' 已通过</small></h2><div class="segment">' +
        btn('flow', '拓扑图', 'flow', view === 'flow' ? 'chosen' : '') +
        btn('list', '列表', 'list', view === 'list' ? 'chosen' : '') +
        '</div></div>' +
        graph() +
        '</section>' +
        results() +
        '</div>' +
        logs();
      fit();
      return;
    }
    const section = (title, body) =>
      '<section class="hero"><h1>' +
      title +
      '</h1>' +
      btn('new', '新建任务', 'plus', 'primary') +
      '</section>' +
      body;
    if (page === 'history')
      main.innerHTML = section(
        '任务记录',
        '<section class="panel">' +
          [...drafts, ...rows, { title: '金额换算与汇总报告 · 演练', id: 'demo', phase: 'DONE' }]
            .map(
              (x) =>
                '<button class="row" data-act="' +
                (x.phase === 'DRAFT' ? 'draft:' : 'open:') +
                esc(x.id) +
                '">' +
                icon('doc') +
                '<span>' +
                esc(x.title) +
                '</span><small>' +
                (x.started ? date(x.started) : '') +
                '</small>' +
                status(x.phase) +
                icon('next') +
                '</button>'
            )
            .join('') +
          '</section>'
      );
    if (page === 'bot')
      main.innerHTML = section(
        '智能体',
        '<div class="roster">' +
          Object.entries({ pi: { enabled: true, skills: ['编排', '调度', '监督'] }, ...agents })
            .map(
              ([k, a]) =>
                '<div class="panel info">' +
                mark(k) +
                '<h2>' +
                esc(names[k] || k) +
                '</h2><p>' +
                (a.enabled ? '已启用' : '未启用') +
                (a.slots ? ' · ' + a.slots + ' 个并发槽位' : ' · 主控') +
                '</p><p>' +
                esc(a.skills.join(' / ')) +
                '</p></div>'
            )
            .join('') +
          '</div><p>显示配置中的能力和并发限制，实际可用性取决于登录状态与授权。</p>'
      );
    if (page === 'layers') {
      const c = m.experience;
      const states = {
        waiting: '完整任务通过验收后归档',
        off: '未启用归档',
        saving: '主控正在整理本次任务',
        memory_skipped: '检测到敏感内容，已跳过归档',
        memory_failed: '归档失败，请检查活动日志',
        missing: '归档文件不可用',
        invalid: '文件校验失败，已隐藏内容',
        interrupted: '归档未完成，请检查服务状态',
      };
      const recalls = m.events.filter((e) => e.kind === 'memory_recall' && e.data.ids?.length);
      const details = c
        ? field('执行计划', c.high_level_plan) +
          field('验收结论', c.final_answer) +
          (c.reflections.length ? field('可复用经验', c.reflections.join('\n')) : '') +
          '<h2>子任务经验</h2>' +
          c.subtasks
            .map(
              (t) =>
                '<details><summary>' +
                esc(
                  t.task +
                    ' · ' +
                    (names[t.agent] || t.agent) +
                    (t.repaired_by_verifier ? ' · 验收会话修复' : '')
                ) +
                '</summary>' +
                field('任务', t.description) +
                field('步骤', t.steps.join('\n')) +
                field('观察', t.observations) +
                field('验收依据', t.proof) +
                (t.reflection ? field('经验', t.reflection) : '') +
                '</details>'
            )
            .join('')
        : '<p>' +
          esc(m.id === 'demo' ? '演练数据不会写入记忆库' : states[m.memoryStatus] || '未启用归档') +
          '</p>';
      main.innerHTML = section(
        '记忆库',
        '<section class="panel info"><h2>本次交办</h2><p>' +
          esc(m.request) +
          '</p>' +
          details +
          '</section>' +
          '<section class="panel info"><h2>历史记忆</h2><p>' +
          esc(
            recalls
              .map(
                (e) =>
                  e.target +
                  ' · ' +
                  (e.data.agent || '主控') +
                  ' · 提供 ' +
                  e.data.ids.length +
                  (e.data.historical == null ? ' 条候选经验' : ' 条近期描述，' + e.data.historical + ' 个历史任务')
              )
              .join('\n') || '本次尚未加载历史记录'
          ) +
          '</p></section>' +
          '<section class="panel info"><h2>调度 Skill</h2><p>本次交办使用的分配规则</p><pre>' +
          esc(m.memory) +
          '</pre>' +
          btn('desk', '查看任务与日志', 'flow') +
          '</section>'
      );
    }
  }
  function dialog(t, body) {
    modal.innerHTML =
      '<div class="head"><h2>' +
      esc(t) +
      '</h2>' +
      ib('dismiss', '关闭', 'close') +
      '</div><article>' +
      body +
      '</article>';
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function field(t, s) {
    return '<h3>' + t + '</h3><p>' + esc(s) + '</p>';
  }
  function showNode(k) {
    if (k === '@')
      return dialog(
        'Personal Agent · 任务分配',
        field('原始指令', m.request) +
          field('计划目标', m.plan?.goal || '等待规划') +
          Object.entries(m.tasks)
            .map(([id, t]) =>
              field(esc(title(id)) + ' · ' + esc(names[t.agent] || t.agent), t.reason)
            )
            .join('')
      );
    const t = nodes().find((n) => n.id === k),
      r = m.events.filter((e) => e.kind === 'verdict' && e.target === k);
    dialog(
      title(k),
      status(t.state) +
        field('任务要求', m.plan.tasks.find((x) => x.id === k).work) +
        field('分配给 ' + esc(names[t.agent] || t.agent), t.reason) +
        field('直接依赖', t.needs[0] === '@' ? '无' : t.needs.map(title).join('、')) +
        field(
          '验收要求',
          t.checks.concat(k === m.plan.final ? m.plan.acceptance : []).join(' · ')
        ) +
        (t.evidence
          ? field(
              '执行证据',
              t.evidence.workers +
                ' 个任务 · ' +
                t.evidence.calls +
                ' 次工具调用 · ' +
                (t.evidence.gaps.length ? '存在缺口 ' + t.evidence.gaps.join('、') : '已归集') +
                '\n交付版本 ' +
                t.evidence.version.slice(0, 12) +
                ' · 证据摘要 ' +
                t.evidence.digest.slice(0, 12)
            )
          : '') +
        (t.blocker ? field('阻塞原因', t.blocker) : '') +
        r
          .map((e, i) =>
            field(
              '第 ' + (i + 1) + ' 轮 · ' + esc(e.data.result),
              (e.data.goal
                ? '目标判断 ' + e.data.goal.status + ' · ' + e.data.goal.evidence + '\n'
                : '') + e.data.items.map((x) => x.evidence).join(' · ')
            )
          )
          .join('') +
        (live && m.id !== 'demo' && t.question && t.state === 'BLOCKED'
          ? field('待答问题', t.question.question) +
            '<textarea id="instruction" maxlength="5000" placeholder="输入答复后交给原会话继续"></textarea>' +
            btn('answerworker:' + k, '答复执行者', 'right', 'primary')
          : '') +
        (live && m.id !== 'demo' && t.state === 'RUNNING'
          ? '<textarea id="instruction" placeholder="给执行中的智能体补充指令"></textarea>' +
            btn('steer:' + k, '发送指令', 'right', 'primary')
          : '')
    );
  }
  function newTask(d) {
    dialog(
      d ? '编辑任务草稿' : '新建任务',
      '<label for="request">任务目标与交付要求</label><textarea id="request" maxlength="12000" placeholder="描述你想完成的任务、约束和最终成果…">' +
        esc(d?.request || '') +
        '</textarea><p>' +
        (live
          ? '执行将调用已配置的智能体，可能产生模型费用。'
          : offline
            ? '离线版支持在当前浏览器保存草稿。执行任务需启动本地服务。'
            : '当前为只读模式，可将任务保存为本机草稿。运行 ./pa web --live 可启用真实派工。') +
        '</p><div class="actions">' +
        (d ? btn('delete:' + d.id, '删除草稿') : '') +
        btn('save:' + (d?.id || ''), '保存草稿', 'doc', live ? '' : 'primary') +
        (live ? btn('submit:' + (d?.id || ''), '确认执行', 'play', 'primary') : '') +
        '</div>'
    );
    $('#request').focus();
  }
  function stop() {
    clearInterval(playing);
    playing = null;
    if (source) m = source;
  }
  function replay() {
    if (playing) {
      stop();
      render();
      return;
    }
    step = 0;
    const stages = [6, 10, 16, 29, 34, 38, 45, 50, 57, 61];
    function frame() {
      if (modal.open) return;
      const end = stages[step++],
        events = source.events.slice(0, end),
        state = events.at(-1).data;
      if (end === 61) {
        stop();
        render();
        return;
      }
      m = {
        ...source,
        events,
        phase: state.phase,
        plan: end >= 16 ? source.plan : null,
        tasks: {},
        finished: events.at(-1).time,
      };
      for (const [id, s] of Object.entries(state.states))
        m.tasks[id] = { ...source.tasks[id], state: s };
      render();
    }
    playing = setInterval(frame, 1600);
    frame();
  }
  async function action(key, el) {
    const [a, k] = key.split(':');
    if (a === 'dismiss') return modal.close();
    if (['history', 'desk', 'bot', 'layers'].includes(a)) {
      stop();
      page = a;
      if (a === 'history') await index();
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (a === 'open') return openTask(k);
    if (a === 'new' || a === 'draft') return newTask(drafts.find((d) => d.id === k));
    if (a === 'save' || a === 'submit' || a === 'delete') {
      const request = $('#request').value.trim();
      if (!request && a !== 'delete') return notice('请先输入任务目标');
      if (a === 'submit') {
        el.disabled = true;
        try {
          const r = await api('new', { request });
          modal.close();
          await openTask(r.id);
        } finally {
          el.disabled = false;
        }
      }
      drafts = drafts.filter((x) => x.id !== k);
      if (a === 'save')
        drafts.unshift({
          id: k || String(Date.now()),
          request,
          title: request.slice(0, 64),
          phase: 'DRAFT',
          started: Date.now(),
        });
      store('drafts', drafts);
      modal.close();
      if (a !== 'submit') return action('history');
      return;
    }

    if (a === 'finalreport') {
      const final = m.tasks[m.plan.final];
      return dialog(
        '最终交付报告',
        field('Codex 验收结论', final.review.report) +
          (final.repairs?.length
            ? field(
                '修复与复测',
                'Codex 在原验收会话中修复并复测，共 ' + final.repairs.length + ' 轮。'
              )
            : '')
      );
    }
    if (a === 'node' || a === 'details') return showNode(k || '@');
    if (a === 'event') {
      const e = m.events.find((e) => e.id === Number(k));
      return dialog(
        '事件 #' + k + ' · ' + e.kind,
        '<pre>' + esc(JSON.stringify(e.data, null, 2)) + '</pre>'
      );
    }
    if (a === 'options')
      return dialog(
        '工作台设置',
        field('运行模式', offline ? '单文件离线演练' : live ? '已开启真实执行' : '本地只读') +
          '<label><input type="checkbox" id="motion" ' +
          (motion ? 'checked' : '') +
          '> 显示连线动画</label>' +
          field('时间显示', 'Asia/Shanghai · 北京时间')
      );
    if (a === 'profile')
      return dialog(
        '个人工作区',
        field('Personal Agent', '单人工作区 · v1.0.0') +
          field('记录范围', offline ? '本地演练和浏览器内草稿' : '当前服务器任务目录与浏览器内草稿')
      );
    if (a === 'replay') return replay();
    if (a === 'more') {
      limit += 15;
      render();
      return;
    }
    if (a === 'flow' || a === 'list') {
      view = a;
      render();
      return;
    }
    if (['plus', 'minus', 'fit'].includes(a)) {
      zoom = a === 'fit' ? 1 : Math.min(2, Math.max(0.6, zoom + (a === 'plus' ? 0.2 : -0.2)));
      fit();
      return;
    }
    if (a === 'file' || a === 'dl') {
      const f = outputs()[k],
        url = 'file?' + new URLSearchParams({ id: m.id, task: f.k, n: f.i });
      if (a === 'file') {
        const text = offline ? offline.files[f.k][f.i] : (await api(url)).text;
        return dialog(
          f.name,
          '<pre>' +
            esc(text) +
            '</pre>' +
            field('来源', title(f.k) + ' · 已通过验收') +
            btn('dl:' + k, '下载文件', 'dl', 'primary')
        );
      }
      const link = document.createElement('a');
      link.download = f.name;
      link.href = offline
        ? URL.createObjectURL(new Blob([offline.files[f.k][f.i]]))
        : '/api/' + url + '&download=1';
      link.click();
      if (offline) setTimeout(() => URL.revokeObjectURL(link.href), 3000);
      return;
    }
    if (a === 'clarification') {
      const q = m.plannerQuestion;
      return dialog(
        '澄清需求',
        field('已知范围', q.summary) +
          field('为何需要确认', q.reason) +
          '<label for="clarify">' +
          esc(q.question) +
          '</label><textarea id="clarify" maxlength="5000"></textarea>' +
          btn('answerplan:' + q.job, '发送给规划者', 'right', 'primary')
      );
    }
    if (a === 'askcontroller')
      return dialog(
        '询问 Codex 主控',
        '<label for="instruction">查询进度、分配原因或当前阻塞。若要改变任务要求，请在任务节点中补充指令。</label><textarea id="instruction" maxlength="5000"></textarea>' +
          btn('asknow', '发送', 'right', 'primary')
      );
    if (a === 'asknow' || a === 'answerworker') {
      const text = $('#instruction').value.trim();
      if (!text) return notice('请输入内容');
      const body =
        a === 'asknow'
          ? { kind: 'chat', text }
          : { kind: 'answer', task: k, job: m.tasks[k].question.job, text };
      el.disabled = true;
      try {
        await api('action?id=' + encodeURIComponent(m.id), body);
        modal.close();
        notice('已提交，回复将显示在活动日志中');
      } finally {
        el.disabled = false;
      }
      return;
    }
    if (a === 'answerplan') {
      const text = $('#clarify').value.trim();
      if (!text) return notice('请填写回答');
      await api('action?id=' + encodeURIComponent(m.id), { kind: 'clarify', task: k, text });
      modal.close();
      notice('回答已入队');
      return;
    }
    if (a === 'cancel')
      return dialog(
        '取消任务',
        '<p>将取消排队与在途任务，已发生的外部操作无法撤销。</p>' +
          btn('confirm', '确认取消', 'stop', 'primary')
      );
    if (['steer', 'toggle', 'confirm'].includes(a)) {
      await api('action?id=' + encodeURIComponent(m.id), {
        kind:
          a === 'steer' ? 'message' : a === 'confirm' ? 'cancel' : m.paused ? 'resume' : 'pause',
        task: k,
        text: $('#instruction')?.value,
      });
      modal.close();
      notice('指令已入队，请查看活动日志');
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (b) action(b.dataset.act, b).catch((e) => notice(e.message));
    if (e.target === modal) {
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        modal.close();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'motion') {
      motion = e.target.checked;
      store('motion', motion);
      top();
    }
    if (e.target.id === 'filter') {
      filter = e.target.value;
      limit = 6;
      render();
    }
  });
  let vertical = innerWidth <= 650;
  window.addEventListener('resize', () => {
    if (vertical !== innerWidth <= 650 && m && page === 'desk') {
      vertical = innerWidth <= 650;
      render();
    } else fit();
  });
  setInterval(async () => {
    if (
      !['desk', 'layers'].includes(page) ||
      !m ||
      m.id === 'demo' ||
      (ended(m.phase) && m.memoryStatus !== 'saving') ||
      modal.open
    )
      return;
    try {
      const n = seq,
        data = await api('task?id=' + encodeURIComponent(m.id));
      if (
        n === seq &&
        ['desk', 'layers'].includes(page) &&
        !modal.open &&
        (data.events.at(-1)?.id !== m.events.at(-1)?.id ||
          data.phase !== m.phase ||
          data.memoryStatus !== m.memoryStatus)
      ) {
        source = m = data;
        render();
      }
    } catch {
      notice('服务连接中断，正在重试');
    }
  }, 2200);
  index()
    .then(() => openTask(rows[0]?.id || 'demo'))
    .catch((e) => {
      main.textContent = '无法打开任务。' + e.message;
    });
})();
