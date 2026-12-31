(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const root = document.getElementById('app');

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
        { value: 'low', name: 'low' },
        { value: 'medium', name: 'medium' },
        { value: 'high', name: 'high' },
        { value: 'xhigh', name: 'xhigh' },
        { value: 'max', name: 'max' },
        { value: 'ultra', name: 'ultra' },
        { value: 'persistent', name: 'persistent' },
      ],
    },
    antigravity: {
      models: [
        { value: 'gemini-helium', name: 'Gemini Helium' },
        { value: 'gemini-4-hydrogen', name: 'Gemini Hydrogen' },
      ],
      efforts: [
        { value: 'low', name: 'low' },
        { value: 'medium', name: 'medium' },
        { value: 'high', name: 'high' },
        { value: 'xhigh', name: 'xhigh' },
      ],
    },
  };

  const persisted = vscode.getState() || {};
  let state = null;
  let skinPref = ['dark', 'light'].includes(persisted.skinPref) ? persisted.skinPref : '';
  let draftRoles = null;
  let activeTab = 'timeline';

  function activeSkin() {
    if (skinPref) return skinPref;
    return document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  }

  function applySkin() {
    document.body.dataset.skin = activeSkin();
  }

  function catFor(aid) {
    return state?.modelCatalog?.[aid] || FALLBACK_CATALOG[aid] || { models: [], efforts: [] };
  }

  function ensureDraftRoles() {
    if (draftRoles) return draftRoles;
    const ep = state?.defaultProfiles || state?.mission?.roleProfiles || {};
    const pAgent = ep.planner?.agent || 'antigravity';
    const def = (aid) => ({
      model: state?.agents?.[aid]?.profile?.model || catFor(aid).models[0]?.value || '',
      effort: state?.agents?.[aid]?.profile?.effort || catFor(aid).efforts[0]?.value || 'low',
    });
    draftRoles = {
      planner: { agent: pAgent, model: ep.planner?.model || def(pAgent).model, effort: ep.planner?.effort || def(pAgent).effort },
      critic: { model: ep.critic?.model || def('codex').model, effort: ep.critic?.effort || def('codex').effort },
      controller: { model: ep.controller?.model || def('codex').model, effort: ep.controller?.effort || def('codex').effort },
      worker: {
        codex: { model: ep.worker?.codex?.model || def('codex').model, effort: ep.worker?.codex?.effort || def('codex').effort },
        ...(state?.agents?.antigravity?.enabled !== false
          ? { antigravity: { model: ep.worker?.antigravity?.model || def('antigravity').model, effort: ep.worker?.antigravity?.effort || def('antigravity').effort } }
          : {}),
      },
      verify: { model: ep.verify?.model || def('codex').model, effort: ep.verify?.effort || def('codex').effort },
      curate: { model: ep.curate?.model || def('codex').model, effort: ep.curate?.effort || def('codex').effort },
    };
    return draftRoles;
  }

  function optHtml(aid, cur, kind) {
    const src = catFor(aid)[kind] || [];
    const list = src.length ? src.map((x) => ({ ...x })) : cur ? [{ value: cur, name: cur }] : [];
    if (cur && !list.some((x) => x.value === cur)) list.unshift({ value: cur, name: cur });
    return list
      .map(
        (x) =>
          `<option value="${esc(x.value)}" ${x.value === cur ? 'selected' : ''}>${esc(x.name || x.value)}</option>`
      )
      .join('');
  }

  function shortModel(m) {
    return String(m || '—').replace(/^gemini-4-/, '').replace(/^gemini-/, '').replace(/^gpt-/, '');
  }
  let selectedTaskId = '';
  let showTools = false;
  let eventFilter = 'all';
  let eventQuery = '';
  let composeTarget = 'chat';
  let composeDraft = '';
  let taskMsgDraft = '';
  let answerDrafts = {};
  let preview = null; // { key, name, text, loading }
  let toast = null;
  let toastTimer = null;

  function esc(v) {
    return String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  function showToast(text, isError) {
    toast = { text, isError: Boolean(isError) };
    if (toastTimer) clearTimeout(toastTimer);
    renderToast();
    toastTimer = setTimeout(() => {
      toast = null;
      renderToast();
    }, 3600);
  }

  function renderToast() {
    const slot = document.getElementById('pa-toast-slot');
    if (!slot) return;
    slot.innerHTML = toast
      ? `<div class="toast ${toast.isError ? 'err' : ''}">${esc(toast.text)}</div>`
      : '';
  }

  function renderInlineMd(rawText) {
    const codeTokens = [];
    let s = esc(rawText).replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.push(`<code>${code}</code>`) - 1;
      return `\u0000CODE${idx}\u0000`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" rel="noopener noreferrer">$1</a>'
    );
    return s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
  }

  // Strictly XSS-safe Markdown renderer: escapes HTML before any formatting.
  function renderMarkdown(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inCode = false;
    let codeBuf = [];
    let inList = null;

    function closeList() {
      if (inList) {
        out.push(`</${inList}>`);
        inList = null;
      }
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().startsWith('```')) {
        closeList();
        if (!inCode) {
          inCode = true;
          codeBuf = [];
        } else {
          out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`);
          inCode = false;
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(line);
        continue;
      }
      if (!line.trim()) {
        closeList();
        continue;
      }
      const hMatch = line.match(/^(#{1,3})\s+(.*)$/);
      if (hMatch) {
        closeList();
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${renderInlineMd(hMatch[2])}</h${lvl}>`);
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        closeList();
        out.push('<hr />');
        continue;
      }
      const bqMatch = line.match(/^>\s?(.*)$/);
      if (bqMatch) {
        closeList();
        out.push(`<blockquote>${renderInlineMd(bqMatch[1])}</blockquote>`);
        continue;
      }
      const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
      if (ulMatch) {
        if (inList !== 'ul') {
          closeList();
          out.push('<ul>');
          inList = 'ul';
        }
        out.push(`<li>${renderInlineMd(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
      if (olMatch) {
        if (inList !== 'ol') {
          closeList();
          out.push('<ol>');
          inList = 'ol';
        }
        out.push(`<li>${renderInlineMd(olMatch[1])}</li>`);
        continue;
      }
      closeList();
      out.push(`<p>${renderInlineMd(line)}</p>`);
    }
    if (inCode) out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`);
    closeList();
    return out.join('\n');
  }

  function renderStepper(steps) {
    return (steps || [])
      .map((s, idx) => {
        const cls = s.status === 'done' ? 'done' : s.status === 'active' ? 'active' : '';
        const mark = s.status === 'done' ? '✓' : s.status === 'active' ? '●' : '○';
        return `${idx > 0 ? '<span class="step-arrow">→</span>' : ''}<span class="step ${cls}">${mark} ${esc(s.label)}</span>`;
      })
      .join('');
  }

  function renderBanners(m) {
    const html = [];
    if (m.error) {
      html.push(`
        <div class="banner error">
          <div class="banner-head"><span>任务异常</span></div>
          <div>${esc(m.error)}</div>
        </div>
      `);
    }
    if (m.diagnosis && m.diagnosis.reason) {
      html.push(`
        <div class="banner">
          <div class="banner-head"><span>系统诊断</span></div>
          <div>${esc(m.diagnosis.reason)}</div>
        </div>
      `);
    }
    for (const q of m.questions || []) {
      const key = `${q.kind}:${q.target}:${q.job}`;
      const val = answerDrafts[key] || '';
      html.push(`
        <div class="banner">
          <div class="banner-head">
            <span>需要回答 · ${esc(q.label)}</span>
            <span class="pill warn">${esc(q.agentLabel)}</span>
          </div>
          <div style="white-space:pre-wrap;">${esc(q.question)}</div>
          <div class="q-row">
            <input id="pq-${esc(key)}" data-qkey="${esc(key)}" value="${esc(val)}" placeholder="输入回答后提交…" />
            <button type="button" class="primary" data-answer-key="${esc(key)}" data-qkind="${esc(q.kind)}" data-qtarget="${esc(q.target)}" data-qjob="${esc(String(q.job))}" ${state.canWrite ? '' : 'disabled'}>提交回答</button>
          </div>
        </div>
      `);
    }
    return html.join('');
  }

  function renderTimeline(m) {
    const items = m.timeline || [];
    const filtered = showTools ? items : items.filter((e) => e.category !== 'tool');
    const out = [];

    out.push(`
      <div class="card">
        <div class="card-head">
          <span class="card-title">原始需求</span>
          <span class="card-time">${esc(m.startedText)}</span>
        </div>
        <div class="event-body">${esc(m.request)}</div>
      </div>
    `);

    const toolCount = items.filter((e) => e.category === 'tool').length;
    out.push(`
      <div class="timeline-toolbar">
        <span class="card-time">展示 ${filtered.length} 条关键记录${toolCount ? `（工具事件 ${toolCount} 条）` : ''}</span>
        ${
          toolCount
            ? `<button type="button" class="secondary" data-cmd="toggleTools">${showTools ? '隐藏工具调用' : '显示工具调用'}</button>`
            : ''
        }
      </div>
    `);

    if (!filtered.length) {
      out.push('<div class="empty">暂无更多执行记录，任务启动后会自动刷新。</div>');
    } else {
      for (const e of filtered) {
        if (e.category === 'tool') {
          out.push(`
            <div class="event-card tool">
              <span class="card-time">${esc(e.timeText)}</span>
              <strong> ${esc(e.title)}</strong>
              ${e.body ? ` · ${esc(e.body)}` : ''}
            </div>
          `);
          continue;
        }
        let extra = '';
        if (Array.isArray(e.verdictItems) && e.verdictItems.length) {
          extra =
            '<ul class="verdict-items">' +
            e.verdictItems
              .map(
                (v) =>
                  `<li class="verdict-item"><span class="pill ${v.status === 'PASS' ? 'good' : v.status === 'FAIL' ? 'bad' : 'warn'}">${esc(v.status)}</span> ${esc(v.evidence)}</li>`
              )
              .join('') +
            '</ul>';
        }
        if (Array.isArray(e.rows) && e.rows.length) {
          extra =
            '<ul class="verdict-items">' +
            e.rows
              .map(
                (r) =>
                  `<li class="verdict-item"><strong>${esc(r.task)}</strong> → ${esc(r.agent)}${r.reason ? `：${esc(r.reason)}` : ''}</li>`
              )
              .join('') +
            '</ul>';
        }
        out.push(`
          <div class="event-card ${esc(e.tone || '')}">
            <div class="card-head">
              <span class="card-title">${esc(e.title)}</span>
              <span class="card-time">${esc(e.target ? e.target + ' · ' : '')}${esc(e.timeText)}</span>
            </div>
            ${e.body ? `<div class="event-body">${esc(e.body)}</div>` : ''}
            ${extra}
          </div>
        `);
      }
    }
    return out.join('');
  }

  function renderDag(m) {
    const dag = m.dag || { nodes: [], edges: [], width: 0, height: 0 };
    if (!dag.nodes.length) {
      return '<div class="empty">当前尚未生成可执行计划，规划定稿后将自动展示依赖关系图。</div>';
    }
    if (!selectedTaskId || !dag.nodes.some((n) => n.id === selectedTaskId)) {
      selectedTaskId = m.plan?.final || dag.nodes[0].id;
    }

    const edgeSvg = dag.edges
      .map((e) => {
        const dx = Math.max(24, Math.round((e.x2 - e.x1) * 0.5));
        return `<path class="dag-edge" d="M ${e.x1} ${e.y1} C ${e.x1 + dx} ${e.y1}, ${e.x2 - dx} ${e.y2}, ${e.x2} ${e.y2}" marker-end="url(#pa-arrow)" />`;
      })
      .join('');

    const nodeSvg = dag.nodes
      .map((n) => {
        const selCls = n.id === selectedTaskId ? 'selected' : '';
        const star = n.isFinal ? ' ★' : '';
        return `
          <g class="dag-node ${esc(n.tone)} ${selCls}" data-task-node="${esc(n.id)}" transform="translate(${n.x},${n.y})">
            <rect class="node-bg" width="${n.width}" height="${n.height}" rx="10" ry="10" />
            <text class="node-id" x="12" y="25">${esc(n.id + star)}</text>
            <text class="node-meta" x="12" y="45">${esc(n.agentLabel)} · ${esc(n.stateLabel)}</text>
            <text class="node-meta" x="12" y="62">${n.attempt ? '第 ' + n.attempt + ' 轮' : '未开始'}${n.hasQuestion ? ' · 待答' : ''}</text>
          </g>
        `;
      })
      .join('');

    const out = [];
    if (m.plan?.goal) {
      out.push(`
        <div class="card">
          <div class="card-head"><span class="card-title">规划目标</span><span class="card-time">修订 ${Number(m.revision || 0)}</span></div>
          <div class="event-body">${esc(m.plan.goal)}</div>
        </div>
      `);
    }

    out.push(`
      <div class="dag-wrap">
        <svg class="dag-svg" width="${dag.width}" height="${dag.height}" viewBox="0 0 ${dag.width} ${dag.height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <marker id="pa-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,1 L7,4 L0,7 z" fill="var(--fg-dim)" />
            </marker>
          </defs>
          ${edgeSvg}
          ${nodeSvg}
        </svg>
      </div>
    `);

    const detail = (m.taskDetails || []).find((t) => t.id === selectedTaskId);
    if (detail) {
      out.push(`
        <div class="card">
          <div class="card-head">
            <span class="card-title">${esc(detail.id)}${detail.isFinal ? ' ★ 最终交付' : ''}</span>
            <span class="pill ${esc(detail.tone)}">${esc(detail.stateLabel)}</span>
          </div>
          ${detail.work ? `<div class="event-body" style="margin-bottom:8px;">${esc(detail.work)}</div>` : ''}
          <div class="kv-grid">
            <div class="kv"><label>执行者</label>${esc(detail.agentLabel)}</div>
            <div class="kv"><label>轮次 / 自查</label>${Number(detail.attempt || 0)} 轮 / ${Number(detail.selfChecks || 0)} 次</div>
            <div class="kv"><label>依赖上游</label>${detail.needs.length ? esc(detail.needs.join(', ')) : '无'}</div>
            <div class="kv"><label>预期产物</label>${detail.outputs.length ? esc(detail.outputs.join(', ')) : '—'}</div>
          </div>
          ${detail.requires.length ? `<div style="margin:6px 0;"><span class="card-time">能力要求：</span><span class="tag-list">${detail.requires.map((r) => `<span class="tag">${esc(r)}</span>`).join('')}</span></div>` : ''}
          ${detail.reason ? `<div class="kv" style="margin-top:6px;"><label>分配理由</label>${esc(detail.reason)}</div>` : ''}
          ${detail.blocker ? `<div class="kv" style="margin-top:6px;border-color:var(--pa-warn);"><label>阻塞说明</label>${esc(detail.blocker)}</div>` : ''}
          ${detail.handoffSummary ? `<div class="kv" style="margin-top:6px;"><label>交接摘要</label>${esc(detail.handoffSummary)}</div>` : ''}
          ${
            state.canWrite && detail.state === 'RUNNING'
              ? `<div class="q-row" style="margin-top:10px;">
                   <input id="pa-task-msg" value="${esc(taskMsgDraft)}" placeholder="向运行中的 ${esc(detail.id)} 追加指令（下一可用边界接收）…" />
                   <button type="button" class="primary" data-send-task="${esc(detail.id)}">发送指令</button>
                 </div>`
              : ''
          }
        </div>
      `);
    }

    if (Array.isArray(m.findings) && m.findings.length) {
      out.push(`
        <div class="card">
          <div class="card-head"><span class="card-title">审查意见 (E1–E6)</span><span class="pill warn">${m.findings.length} 项</span></div>
          <ul class="verdict-items">
            ${m.findings.map((f) => `<li class="verdict-item">${esc(typeof f === 'string' ? f : JSON.stringify(f))}</li>`).join('')}
          </ul>
        </div>
      `);
    }

    return out.join('');
  }

  function renderArtifacts(m) {
    const arts = m.artifacts || [];
    if (!arts.length) {
      return '<div class="empty">目前尚无已验收（PASSED）的文件产物。</div>';
    }
    const out = [];
    for (const a of arts) {
      const key = `${a.taskId}:${a.index}`;
      out.push(`
        <div class="card">
          <div class="artifact-row">
            <div class="artifact-meta">
              <div class="artifact-name">${esc(a.name)} ${a.isFinal ? '<span class="pill good">最终交付</span>' : ''}</div>
              <div class="artifact-sub">
                <span>来源：${esc(a.taskId)}</span>
                <span>执行者：${esc(a.agentLabel)}</span>
                <span>第 ${a.attempt} 轮</span>
                ${a.sha256 ? `<span>SHA-256: ${esc(a.sha256.slice(0, 10))}</span>` : ''}
              </div>
            </div>
            <div class="top-actions">
              <button type="button" class="secondary" data-preview="${esc(key)}" data-task="${esc(a.taskId)}" data-idx="${a.index}" data-name="${esc(a.name)}">预览</button>
              <button type="button" class="primary" data-art-open="${esc(key)}">在编辑器打开</button>
              <button type="button" class="secondary" data-art-diff="${esc(key)}">对比工作区</button>
              <button type="button" class="secondary" data-art-save="${esc(key)}">保存…</button>
            </div>
          </div>
          ${
            preview && preview.key === key
              ? `<div style="margin-top:10px;">
                   <div class="card-head">
                     <span class="card-time">${preview.loading ? '正在读取…' : `预览：${preview.name}`}</span>
                     <button type="button" class="secondary" data-cmd="closePreview">关闭预览</button>
                   </div>
                   <pre class="code-preview">${esc(preview.text)}</pre>
                 </div>`
              : ''
          }
        </div>
      `);
    }
    return out.join('');
  }

  function renderReport(m) {
    return `
      <div class="card">
        <div class="card-head">
          <span class="card-title">任务报告摘要</span>
          <div class="top-actions">
            <button type="button" class="secondary" data-cmd="copyReport">复制 Markdown</button>
            <button type="button" class="secondary" data-cmd="openReportEditor">作为文档打开</button>
          </div>
        </div>
        <div class="md">${renderMarkdown(m.reportMarkdown || '')}</div>
      </div>
    `;
  }

  function renderMemory(m) {
    const out = [];
    out.push(`
      <div class="card">
        <div class="card-head">
          <span class="card-title">经验与编排记忆</span>
          <span class="pill ${m.memoryStatus === 'memory_saved' ? 'good' : 'dim'}">${esc(m.memoryLabel)}</span>
        </div>
        ${
          m.experience
            ? `<pre class="code-preview" style="max-height:220px;">${esc(JSON.stringify(m.experience, null, 2))}</pre>`
            : '<div class="card-time">当前暂无可展示的归档经验正文。</div>'
        }
        ${
          m.orchestrationNote
            ? `<details style="margin-top:10px;"><summary>查看编排偏好说明</summary><pre class="code-preview" style="max-height:220px;margin-top:6px;">${esc(m.orchestrationNote)}</pre></details>`
            : ''
        }
      </div>
    `);

    const chips = [
      ['all', '全部'],
      ['chat', '对话'],
      ['verify', '验收'],
      ['control', '控制'],
      ['tool', '工具'],
      ['error', '异常'],
    ];
    const q = eventQuery.trim().toLowerCase();
    const rawEvents = (m.rawEvents || []).filter((e) => {
      if (eventFilter !== 'all' && e.category !== eventFilter) return false;
      if (q && !`${e.kind} ${e.target} ${e.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });

    out.push(`
      <div class="card">
        <div class="card-head"><span class="card-title">事件日志 (${rawEvents.length})</span></div>
        <div class="filter-bar">
          ${chips.map(([k, lbl]) => `<button type="button" class="chip ${eventFilter === k ? 'active' : ''}" data-filter="${k}">${lbl}</button>`).join('')}
          <input id="pa-event-query" value="${esc(eventQuery)}" placeholder="搜索事件类型、子任务或关键词…" />
        </div>
        ${
          rawEvents.length
            ? rawEvents
                .slice(-120)
                .reverse()
                .map(
                  (e) =>
                    `<div class="verdict-item" style="margin-bottom:5px;">
                      <span class="card-time">#${e.id} · ${esc(e.timeText)} · <strong>${esc(e.kind)}</strong>${e.target ? ` (${esc(e.target)})` : ''}</span>
                      <div style="font-size:11.5px;margin-top:2px;word-break:break-word;">${esc(e.summary)}</div>
                    </div>`
                )
                .join('')
            : '<div class="empty">没有匹配的事件记录。</div>'
        }
      </div>
    `);
    return out.join('');
  }

  function renderModelsTab(m) {
    const frozen = m.roleProfiles || null;
    const rp = ensureDraftRoles();
    const enabledAgents = Object.entries(state.agents || {})
      .filter(([, a]) => a.enabled)
      .map(([id]) => id);
    const agentOpts = enabledAgents.length ? enabledAgents : ['antigravity', 'codex'];
    const rowsDef = [
      { key: 'planner', label: '规划者 Planner', agentSelect: true, agent: rp.planner.agent, val: rp.planner },
      { key: 'critic', label: '独立审查 Critic', agent: 'codex', val: rp.critic },
      { key: 'controller', label: '主控枢纽 Controller', agent: 'codex', val: rp.controller },
      ...Object.keys(rp.worker || {}).map((aid) => ({
        key: 'worker.' + aid,
        label: `执行 Worker (${aid})`,
        agent: aid,
        val: rp.worker[aid],
      })),
      { key: 'verify', label: '独立验收 Verify', agent: 'codex', val: rp.verify },
      { key: 'curate', label: '经验沉淀 Curate', agent: 'codex', val: rp.curate },
    ];
    return `
      ${
        frozen
          ? `<div class="card">
               <div class="card-head"><span class="card-title">当前任务已冻结的模型快照</span><span class="pill dim">${esc(m.id)}</span></div>
               <div class="kv-grid">
                 ${[
                   ['规划', frozen.planner],
                   ['审查', frozen.critic],
                   ['主控', frozen.controller],
                   ['执行·Codex', frozen.worker?.codex],
                   ['执行·Antigravity', frozen.worker?.antigravity],
                   ['验收', frozen.verify],
                   ['沉淀', frozen.curate],
                 ]
                   .filter(([, p]) => p && p.model)
                   .map(([lbl, p]) => `<div class="kv"><label>${esc(lbl)}</label>${esc(p.model)} · ${esc(p.effort || '')}</div>`)
                   .join('')}
               </div>
             </div>`
          : ''
      }
      <div class="card">
        <div class="card-head">
          <span class="card-title">默认模型路由（新任务生效）</span>
          <div class="top-actions">
            <button type="button" class="secondary" data-cmd="probeModels">重新探测 ACP</button>
            <button type="button" class="primary" data-cmd="saveModels" ${state.live ? '' : 'disabled'}>保存为默认</button>
          </div>
        </div>
        <div class="mr-table">
          <div class="mr-row mr-head"><span>环节</span><span>执行者</span><span>模型</span><span>推理档位</span></div>
          ${rowsDef
            .map(
              (r) => `
              <div class="mr-row">
                <strong>${esc(r.label)}</strong>
                ${
                  r.agentSelect
                    ? `<select class="mr-select" data-mr-role="${esc(r.key)}" data-mr-field="agent">${agentOpts
                        .map((a) => `<option value="${esc(a)}" ${a === r.agent ? 'selected' : ''}>${esc(a)}</option>`)
                        .join('')}</select>`
                    : `<div class="mr-static">${esc(r.agent)}</div>`
                }
                <select class="mr-select" data-mr-role="${esc(r.key)}" data-mr-field="model">${optHtml(r.agent, r.val?.model, 'models')}</select>
                <select class="mr-select" data-mr-role="${esc(r.key)}" data-mr-field="effort">${optHtml(r.agent, r.val?.effort, 'efforts')}</select>
              </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function render() {
    applySkin();
    if (!state) return;

    const focusEl = document.activeElement;
    const focusId = focusEl ? focusEl.id : '';
    const selStart = focusEl && typeof focusEl.selectionStart === 'number' ? focusEl.selectionStart : null;
    const selEnd = focusEl && typeof focusEl.selectionEnd === 'number' ? focusEl.selectionEnd : null;
    const scrollY = window.scrollY;

    const m = state.mission;
    const runningTasks = (m.taskDetails || []).filter((t) => t.state === 'RUNNING');
    if (composeTarget !== 'chat' && !runningTasks.some((t) => t.id === composeTarget)) {
      composeTarget = 'chat';
    }

    const tabs = [
      ['timeline', '对话与动态', (m.timeline || []).length],
      ['dag', '任务 DAG', (m.dag?.nodes || []).length],
      ['models', '模型路由', 0],
      ['artifacts', '产物', (m.artifacts || []).length],
      ['report', '报告', 0],
      ['memory', '日志', (m.rawEvents || []).length],
    ];

    let bodyHtml = '';
    if (activeTab === 'timeline') bodyHtml = renderTimeline(m);
    else if (activeTab === 'dag') bodyHtml = renderDag(m);
    else if (activeTab === 'models') bodyHtml = renderModelsTab(m);
    else if (activeTab === 'artifacts') bodyHtml = renderArtifacts(m);
    else if (activeTab === 'report') bodyHtml = renderReport(m);
    else bodyHtml = renderMemory(m);

    const skin = activeSkin();
    const rp = m.roleProfiles || ensureDraftRoles();

    root.innerHTML = `
      <div id="pa-toast-slot"></div>
      <div class="shell">
        <header class="topbar">
          <div class="top-row">
            <div class="title-group">
              <img class="logo" src="${esc(state.logoUri)}" alt="PA" />
              <div style="min-width:0;">
                <h1>${esc(m.title)}</h1>
                <div class="sub-meta">
                  <span class="pill ${esc(m.tone)}">${esc(m.stateLabel)}</span>
                  <span>${esc(m.id)}</span>
                  <span>${m.completed}/${m.total}</span>
                  <span>${esc(m.duration)}</span>
                  ${!state.live ? '<span class="pill warn">只读</span>' : ''}
                </div>
              </div>
            </div>
            <div class="top-actions">
              <button type="button" class="secondary" data-toggle-skin="1">${skin === 'dark' ? 'Light' : 'Dark'}</button>
              ${
                state.canWrite
                  ? `<button type="button" class="secondary" data-action="${m.paused ? 'resume' : 'pause'}">${m.paused ? '恢复' : '暂停'}</button>
                     <button type="button" class="danger" data-action="cancel">取消</button>`
                  : ''
              }
              <button type="button" class="secondary" data-cmd="refresh">刷新</button>
              <button type="button" class="secondary" data-cmd="openWeb">网页</button>
              ${m.id !== 'demo' ? '<button type="button" class="secondary" data-cmd="openTerminal">终端</button>' : ''}
            </div>
          </div>
          <div class="stepper">${renderStepper(m.steps)}</div>
          <nav class="tabs">
            ${tabs
              .map(
                ([id, label, count]) =>
                  `<button type="button" class="tab-btn ${activeTab === id ? 'active' : ''}" data-tab="${id}">${label}${count ? `<span class="tab-count">${count}</span>` : ''}</button>`
              )
              .join('')}
          </nav>
        </header>
        <main class="main-pane">
          <div class="main">
            ${renderBanners(m)}
            ${bodyHtml}
          </div>
        </main>
        ${
          state.canWrite
            ? `<footer class="composer">
                 <div class="composer-inner">
                   <div class="composer-bar">
                     <div class="composer-targets">
                       <span class="card-time">目标：</span>
                       <select id="pa-compose-target">
                         <option value="chat" ${composeTarget === 'chat' ? 'selected' : ''}>主控会话</option>
                         ${runningTasks.map((t) => `<option value="${esc(t.id)}" ${composeTarget === t.id ? 'selected' : ''}>子任务 ${esc(t.id)}</option>`).join('')}
                       </select>
                     </div>
                     <span class="card-time">Ctrl+Enter / Cmd+Enter</span>
                   </div>
                   <div class="composer-input-row">
                     <textarea id="pa-panel-compose" placeholder="${composeTarget === 'chat' ? '向主控追问进展、阻塞点或决策依据…' : `向子任务 ${composeTarget} 追加要求…`}" maxlength="5000">${esc(composeDraft)}</textarea>
                     <button type="button" class="primary" id="pa-panel-send" data-cmd="sendCompose" ${composeDraft.trim() ? '' : 'disabled'}>发送</button>
                   </div>
                 </div>
               </footer>`
            : ''
        }
        <footer class="statusbar">
          <span>${esc(m.id)} · ${state.live ? '实时' : '只读'}</span>
          <span>规划 ${esc(shortModel(rp.planner?.model))} · 主控 ${esc(shortModel(rp.controller?.model))} · 验收 ${esc(shortModel(rp.verify?.model))}</span>
        </footer>
      </div>
    `;
    renderToast();
    window.scrollTo(0, scrollY);

    if (focusId) {
      const nextEl = document.getElementById(focusId);
      if (nextEl) {
        nextEl.focus();
        if (selStart !== null && selEnd !== null && typeof nextEl.setSelectionRange === 'function') {
          try {
            nextEl.setSelectionRange(selStart, selEnd);
          } catch {}
        }
      }
    }
  }

  function submitCompose() {
    const text = composeDraft.trim();
    if (!text || !state?.canWrite) return;
    if (composeTarget === 'chat') {
      vscode.postMessage({ type: 'action', kind: 'chat', text });
    } else {
      vscode.postMessage({ type: 'action', kind: 'message', task: composeTarget, text });
    }
  }

  root.addEventListener('click', (e) => {
    const node = e.target.closest('[data-task-node]');
    if (node) {
      selectedTaskId = node.dataset.taskNode;
      render();
      return;
    }
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.toggleSkin) {
      skinPref = activeSkin() === 'dark' ? 'light' : 'dark';
      vscode.setState({ skinPref });
      render();
      return;
    }
    if (btn.dataset.tab) {
      activeTab = btn.dataset.tab;
      render();
      return;
    }
    if (btn.dataset.filter) {
      eventFilter = btn.dataset.filter;
      render();
      return;
    }
    if (btn.dataset.action) {
      vscode.postMessage({ type: 'action', kind: btn.dataset.action });
      return;
    }
    if (btn.dataset.answerKey) {
      const key = btn.dataset.answerKey;
      const text = (answerDrafts[key] || '').trim();
      if (!text) return showToast('请输入回答内容', true);
      vscode.postMessage({
        type: 'answer',
        kind: btn.dataset.qkind,
        target: btn.dataset.qtarget,
        job: Number(btn.dataset.qjob),
        text,
        answerKey: key,
      });
      return;
    }
    if (btn.dataset.sendTask) {
      const text = taskMsgDraft.trim();
      if (!text) return showToast('请输入追加指令', true);
      vscode.postMessage({ type: 'action', kind: 'message', task: btn.dataset.sendTask, text });
      return;
    }
    if (btn.dataset.preview) {
      preview = {
        key: btn.dataset.preview,
        name: btn.dataset.name,
        text: '',
        loading: true,
      };
      render();
      vscode.postMessage({
        type: 'previewArtifact',
        key: btn.dataset.preview,
        taskId: btn.dataset.task,
        index: Number(btn.dataset.idx),
        name: btn.dataset.name,
      });
      return;
    }
    if (btn.dataset.artOpen) {
      vscode.postMessage({ type: 'artifactAction', action: 'open', key: btn.dataset.artOpen });
      return;
    }
    if (btn.dataset.artDiff) {
      vscode.postMessage({ type: 'artifactAction', action: 'diff', key: btn.dataset.artDiff });
      return;
    }
    if (btn.dataset.artSave) {
      vscode.postMessage({ type: 'artifactAction', action: 'save', key: btn.dataset.artSave });
      return;
    }
    if (btn.dataset.cmd === 'closePreview') {
      preview = null;
      render();
      return;
    }
    if (btn.dataset.cmd === 'toggleTools') {
      showTools = !showTools;
      render();
      return;
    }
    if (btn.dataset.cmd === 'sendCompose') {
      submitCompose();
      return;
    }
    if (btn.dataset.cmd === 'probeModels') {
      vscode.postMessage({ type: 'probeModels' });
      return;
    }
    if (btn.dataset.cmd === 'saveModels') {
      const rp = ensureDraftRoles();
      vscode.postMessage({ type: 'saveModels', roleProfiles: rp, planner: rp.planner.agent });
      return;
    }
    if (btn.dataset.cmd) {
      vscode.postMessage({ type: 'command', command: btn.dataset.cmd });
    }
  });

  root.addEventListener('change', (e) => {
    if (e.target.id === 'pa-compose-target') {
      composeTarget = e.target.value;
      render();
      return;
    }
    if (e.target.dataset && e.target.dataset.mrRole) {
      const rp = ensureDraftRoles();
      const key = e.target.dataset.mrRole;
      const field = e.target.dataset.mrField;
      if (key.startsWith('worker.')) {
        const aid = key.slice(7);
        if (!rp.worker[aid]) rp.worker[aid] = {};
        rp.worker[aid][field] = e.target.value;
      } else {
        rp[key][field] = e.target.value;
        if (key === 'planner' && field === 'agent') {
          const cat = catFor(e.target.value);
          rp.planner.model = state?.agents?.[e.target.value]?.profile?.model || cat.models[0]?.value || '';
          rp.planner.effort = state?.agents?.[e.target.value]?.profile?.effort || cat.efforts[0]?.value || 'low';
        }
      }
      render();
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.id === 'pa-panel-compose') {
      composeDraft = e.target.value;
      const sendBtn = document.getElementById('pa-panel-send');
      if (sendBtn) sendBtn.disabled = !composeDraft.trim();
      return;
    }
    if (e.target.id === 'pa-task-msg') {
      taskMsgDraft = e.target.value;
      return;
    }
    if (e.target.id === 'pa-event-query') {
      eventQuery = e.target.value;
      render();
      return;
    }
    if (e.target.dataset && e.target.dataset.qkey) {
      answerDrafts[e.target.dataset.qkey] = e.target.value;
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.target.id === 'pa-panel-compose' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitCompose();
    }
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'state') {
      state = msg.payload;
      if (msg.focusTab) activeTab = msg.focusTab;
      if (msg.focusTaskId) selectedTaskId = msg.focusTaskId;
      render();
    } else if (msg.type === 'previewData') {
      if (preview && preview.key === msg.key) {
        preview.loading = false;
        preview.text = msg.text;
        render();
      }
    } else if (msg.type === 'clearCompose') {
      composeDraft = '';
      render();
    } else if (msg.type === 'clearTaskMsg') {
      taskMsgDraft = '';
      render();
    } else if (msg.type === 'clearAnswer') {
      delete answerDrafts[msg.answerKey];
      render();
    } else if (msg.type === 'toast') {
      showToast(msg.text, msg.isError);
    }
  });

  applySkin();
  vscode.postMessage({ type: 'ready' });
})();
