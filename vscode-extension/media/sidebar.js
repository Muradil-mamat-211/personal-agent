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
        { value: 'gemini-helium', name: 'Helium' },
        { value: 'gemini-4-hydrogen', name: 'Hydrogen' },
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
  let mode = persisted.mode === 'chat' ? 'chat' : 'new';
  let skinPref = ['dark', 'light'].includes(persisted.skinPref) ? persisted.skinPref : '';
  let snowOn = persisted.snowOn !== undefined ? Boolean(persisted.snowOn) : true;
  let showModels = Boolean(persisted.showModels);
  let draftRoles = persisted.draftRoles || null;
  let draftNew = typeof persisted.draftNew === 'string' ? persisted.draftNew : '';
  let draftChat = typeof persisted.draftChat === 'string' ? persisted.draftChat : '';
  let answerDrafts =
    persisted.answerDrafts && typeof persisted.answerDrafts === 'object'
      ? persisted.answerDrafts
      : {};
  let state = null;
  let toast = null;
  let toastTimer = null;

  function activeSkin() {
    if (skinPref) return skinPref;
    return document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  }

  function applySkin() {
    document.body.dataset.skin = activeSkin();
  }

  function saveState() {
    vscode.setState({ mode, skinPref, snowOn, showModels, draftRoles, draftNew, draftChat, answerDrafts });
  }

  function esc(v) {
    return String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  function catFor(aid) {
    return state?.modelCatalog?.[aid] || FALLBACK_CATALOG[aid] || { models: [], efforts: [] };
  }

  function ensureRoles() {
    if (draftRoles) return draftRoles;
    const ep = state?.effectiveProfiles || {};
    const pAgent = ep.planner?.agent || state?.planner || 'antigravity';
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

  function showToast(text, isError) {
    toast = { text, isError: Boolean(isError) };
    if (toastTimer) clearTimeout(toastTimer);
    renderToast();
    toastTimer = setTimeout(() => {
      toast = null;
      renderToast();
    }, 3400);
  }

  function renderToast() {
    const slot = document.getElementById('toast-slot');
    if (!slot) return;
    slot.innerHTML = toast
      ? `<div class="toast ${toast.isError ? 'err' : ''}">${esc(toast.text)}</div>`
      : '';
  }

  function render() {
    applySkin();
    if (!state) return;

    const focusEl = document.activeElement;
    const focusId = focusEl ? focusEl.id : '';
    const selStart =
      focusEl && typeof focusEl.selectionStart === 'number' ? focusEl.selectionStart : null;
    const selEnd =
      focusEl && typeof focusEl.selectionEnd === 'number' ? focusEl.selectionEnd : null;

    const dotCls = !state.connected ? '' : state.live ? 'ok' : 'ro';
    const connText = !state.connected ? '离线' : state.live ? '实时' : '只读';
    const skin = activeSkin();
    const sel = state.selected;
    const canChat = Boolean(
      state.connected && state.live && sel && sel.id !== 'demo' && !sel.ended
    );
    const activeMode = mode === 'chat' && canChat ? 'chat' : 'new';
    const currentDraft = activeMode === 'chat' ? draftChat : draftNew;
    const rp = ensureRoles();

    const parts = [];
    parts.push(`<div class="stack">`);

    // Sparkling M monogram header (blank title, matching Web Studio)
    parts.push(`
      <div class="card">
        <div class="brand-row">
          <img class="brand-logo m-sparkle-img" src="${esc(state.logoUri)}" alt="M" />
          <div class="brand-meta">
            <span class="conn"><span class="dot ${dotCls}"></span>${esc(connText)} · 并行 ${Number(state.parallel || 2)}</span>
          </div>
          <div class="header-tools">
            <button type="button" class="icon-btn ${snowOn ? 'on' : ''}" data-toggle-snow="1" title="切换飘雪动效">❄</button>
            <button type="button" class="icon-btn" data-toggle-skin="1" title="切换 Dark / Light">${skin === 'dark' ? '☀' : '☾'}</button>
            <button type="button" class="icon-btn" data-cmd="openWeb" title="在浏览器打开">网页</button>
          </div>
        </div>
        <div class="quick-nav">
          <button type="button" class="secondary" data-cmd="openStudio">打开完整工坊</button>
          <button type="button" class="secondary" data-cmd="openSkills">Skills 偏好</button>
        </div>
        <div class="meta-foot">
          <button type="button" class="url-btn" data-cmd="configureServerUrl" title="点击切换服务地址">${esc(state.serverUrl)}</button>
          <span class="conn">${Number(state.activeCount || 0)} 进行中</span>
        </div>
      </div>
    `);

    if (!state.connected) {
      parts.push(`
        <div class="notice error">
          <div>${esc(state.lastError || '无法连接到本地工作台')}</div>
          <div class="notice-actions">
            <button type="button" class="primary" data-cmd="startServer">启动工作台</button>
            <button type="button" class="secondary" data-cmd="refresh">重试</button>
            <button type="button" class="secondary" data-cmd="openDemo">示例</button>
          </div>
        </div>
      `);
    } else if (!state.live) {
      parts.push(`
        <div class="notice">
          只读模式。切换到 3108 或运行 <code>./pa start</code> 开启创建与控制。
          <div class="notice-actions">
            <button type="button" class="secondary" data-cmd="configureServerUrl">切换地址</button>
            <button type="button" class="secondary" data-cmd="startServer">启动实时版</button>
          </div>
        </div>
      `);
    }

    parts.push(`<div id="toast-slot"></div>`);

    // Composer + Per-Part Model Drawer
    const roleRows = [
      ['planner', '规划', rp.planner.agent, rp.planner],
      ['critic', '审查', 'codex', rp.critic],
      ['controller', '主控', 'codex', rp.controller],
      ['worker.codex', '执行·C', 'codex', rp.worker.codex],
      ...(rp.worker.antigravity
        ? [['worker.antigravity', '执行·A', 'antigravity', rp.worker.antigravity]]
        : []),
      ['verify', '验收', 'codex', rp.verify],
      ['curate', '沉淀', 'codex', rp.curate],
    ];

    parts.push(`
      <div class="card compose-box">
        <div class="mode-tabs">
          <button type="button" data-mode="new" class="${activeMode === 'new' ? 'active' : ''}">新建交办</button>
          <button type="button" data-mode="chat" class="${activeMode === 'chat' ? 'active' : ''}" ${canChat ? '' : 'disabled'}>追问主控</button>
        </div>
        <textarea id="pa-compose-input" placeholder="${esc(activeMode === 'chat' ? `追问「${sel ? sel.title : ''}」的主控…` : '描述任务目标、约束与期望交付物…')}" maxlength="${activeMode === 'chat' ? 5000 : 12000}">${esc(currentDraft)}</textarea>
        ${
          activeMode === 'new'
            ? `<button type="button" class="mr-toggle" data-toggle-models="1">
                 <span>模型路由 · ${esc(shortModel(rp.planner.model))} / ${esc(shortModel(rp.controller.model))}</span>
                 <span>${showModels ? '收起 ▲' : '配置 ▼'}</span>
               </button>
               ${
                 showModels
                   ? `<div class="mr-drawer">
                        ${roleRows
                          .map(
                            ([k, lbl, aid, v]) => `
                            <div class="mr-item">
                              <label>${esc(lbl)}</label>
                              <select data-mr-role="${esc(k)}" data-mr-field="model">${optHtml(aid, v?.model, 'models')}</select>
                              <select data-mr-role="${esc(k)}" data-mr-field="effort">${optHtml(aid, v?.effort, 'efforts')}</select>
                            </div>`
                          )
                          .join('')}
                        <div class="mr-foot">
                          <button type="button" class="secondary" data-cmd="probeModels">探测 ACP</button>
                          <button type="button" class="primary" data-cmd="saveModels" ${state.live ? '' : 'disabled'}>保存默认</button>
                        </div>
                      </div>`
                   : ''
               }`
            : ''
        }
        <div class="compose-tools">
          <div class="tool-left">
            <button type="button" class="chip-btn" data-cmd="insertSelection">附带选区</button>
            <button type="button" class="chip-btn" data-cmd="newTaskWithWorkspace">快照</button>
          </div>
          <button type="button" class="primary" id="pa-submit-btn" data-cmd="submit" ${state.connected && state.live && currentDraft.trim() ? '' : 'disabled'}>
            ${activeMode === 'chat' ? '发送' : '创建'}
          </button>
        </div>
        <div class="hint">Ctrl+Enter / Cmd+Enter 发送</div>
      </div>
    `);

    if (sel && Array.isArray(sel.questions) && sel.questions.length) {
      parts.push(`<div class="notice">`);
      parts.push(`<div class="section-title" style="color:var(--warn);">待回复 (${sel.questions.length})</div>`);
      for (const q of sel.questions) {
        const key = `${sel.id}:${q.kind}:${q.target}:${q.job}`;
        parts.push(`
          <div class="q-item">
            <div class="meta-line"><strong>${esc(q.label)}</strong><span>${esc(q.agentLabel)}</span></div>
            <div class="q-text">${esc(q.question)}</div>
            <input class="q-input" id="ans-${esc(key)}" data-qkey="${esc(key)}" placeholder="输入回答…" value="${esc(answerDrafts[key] || '')}" />
            <div class="notice-actions">
              <button type="button" class="primary" data-answer-key="${esc(key)}" data-qkind="${esc(q.kind)}" data-qtarget="${esc(q.target)}" data-qjob="${esc(String(q.job))}" data-mid="${esc(sel.id)}" ${state.live ? '' : 'disabled'}>提交</button>
            </div>
          </div>
        `);
      }
      parts.push(`</div>`);
    }

    if (sel) {
      const canControl = Boolean(state.connected && state.live && sel.id !== 'demo' && !sel.ended);
      parts.push(`
        <div class="card">
          <div class="section-head">
            <span class="section-title">当前任务</span>
            <span class="pill ${esc(sel.tone)}">${esc(sel.stateLabel)}</span>
          </div>
          <div class="mission-title">${esc(sel.title)}</div>
          <div class="progress-track">
            <div class="progress-fill ${sel.tone === 'good' ? 'good' : ''}" style="width:${Number(sel.percent || 0)}%"></div>
          </div>
          <div class="meta-line">
            <span>${Number(sel.completed || 0)}/${Number(sel.total || 0)} 通过</span>
            <span>${esc(sel.duration)}</span>
          </div>
          <div class="btn-row">
            <button type="button" class="secondary" data-open="${esc(sel.id)}">打开面板</button>
            ${
              canControl
                ? `<button type="button" class="secondary" data-action="${sel.paused ? 'resume' : 'pause'}" data-mid="${esc(sel.id)}">${sel.paused ? '恢复' : '暂停'}</button>
                   <button type="button" class="danger" data-action="cancel" data-mid="${esc(sel.id)}">取消</button>`
                : ''
            }
          </div>
        </div>
      `);
    }

    if (Array.isArray(state.crew) && state.crew.length) {
      parts.push(`
        <div class="card">
          <div class="section-head">
            <span class="section-title">智能体</span>
            <button type="button" class="url-btn" data-cmd="runDoctor">doctor</button>
          </div>
          <div class="crew-grid">
            ${state.crew
              .map(
                (a) =>
                  `<span class="crew-pill" title="${esc(a.tooltip)}"><span class="dot ${a.enabled ? 'ok' : ''}"></span>${esc(a.label)}${a.isPlanner ? '*' : ''}</span>`
              )
              .join('')}
          </div>
        </div>
      `);
    }

    if (Array.isArray(state.recent) && state.recent.length) {
      parts.push(`
        <div class="card">
          <div class="section-head">
            <span class="section-title">任务</span>
            <span class="conn">${state.recent.length}</span>
          </div>
          <div class="recent-list">
            ${state.recent
              .map(
                (r) => `
                <button type="button" class="recent-item ${r.id === state.selectedId ? 'selected' : ''}" data-select="${esc(r.id)}">
                  <span class="rec-name">${esc(r.title)}</span>
                  <span class="pill ${esc(r.tone)}">${esc(r.stateLabel)}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>
      `);
    }

    parts.push(`<canvas id="sb-snow" aria-hidden="true"></canvas></div>`);
    root.innerHTML = parts.join('');
    document.body.classList.toggle('no-snow', !snowOn);
    if (snowOn) startSbSnow();
    renderToast();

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
    const canChat = Boolean(
      state?.connected &&
        state?.live &&
        state?.selected &&
        state.selected.id !== 'demo' &&
        !state.selected.ended
    );
    const activeMode = mode === 'chat' && canChat ? 'chat' : 'new';
    const text = (activeMode === 'chat' ? draftChat : draftNew).trim();
    if (!text) return;
    if (activeMode === 'chat') {
      vscode.postMessage({ type: 'chat', missionId: state.selected.id, text });
    } else {
      vscode.postMessage({ type: 'createMission', text, roleProfiles: ensureRoles() });
    }
  }

  root.addEventListener('change', (e) => {
    const el = e.target;
    if (!el?.dataset?.mrRole) return;
    const rp = ensureRoles();
    const key = el.dataset.mrRole;
    const field = el.dataset.mrField;
    if (key.startsWith('worker.')) {
      const aid = key.slice(7);
      if (!rp.worker[aid]) rp.worker[aid] = {};
      rp.worker[aid][field] = el.value;
    } else {
      rp[key][field] = el.value;
    }
    saveState();
    render();
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.toggleSnow) {
      snowOn = !snowOn;
      saveState();
      render();
      return;
    }
    if (btn.dataset.toggleSkin) {
      skinPref = activeSkin() === 'dark' ? 'light' : 'dark';
      saveState();
      render();
      return;
    }
    if (btn.dataset.toggleModels) {
      showModels = !showModels;
      saveState();
      render();
      return;
    }
    if (btn.dataset.mode) {
      mode = btn.dataset.mode;
      saveState();
      render();
      return;
    }
    if (btn.dataset.select) {
      vscode.postMessage({ type: 'select', missionId: btn.dataset.select });
      return;
    }
    if (btn.dataset.open) {
      vscode.postMessage({ type: 'openMission', missionId: btn.dataset.open });
      return;
    }
    if (btn.dataset.action) {
      vscode.postMessage({ type: 'action', missionId: btn.dataset.mid, kind: btn.dataset.action });
      return;
    }
    if (btn.dataset.answerKey) {
      const key = btn.dataset.answerKey;
      const text = (answerDrafts[key] || '').trim();
      if (!text) return showToast('请输入回答内容', true);
      vscode.postMessage({
        type: 'answer',
        missionId: btn.dataset.mid,
        kind: btn.dataset.qkind,
        target: btn.dataset.qtarget,
        job: Number(btn.dataset.qjob),
        text,
        answerKey: key,
      });
      return;
    }
    if (btn.dataset.cmd === 'submit') return submitCompose();
    if (btn.dataset.cmd === 'probeModels') {
      vscode.postMessage({ type: 'probeModels' });
      return;
    }
    if (btn.dataset.cmd === 'saveModels') {
      const rp = ensureRoles();
      vscode.postMessage({ type: 'saveModels', roleProfiles: rp, planner: rp.planner.agent });
      return;
    }
    if (btn.dataset.cmd) vscode.postMessage({ type: 'command', command: btn.dataset.cmd });
  });

  root.addEventListener('input', (e) => {
    if (e.target.id === 'pa-compose-input') {
      const canChat = Boolean(
        state?.connected &&
          state?.live &&
          state?.selected &&
          state.selected.id !== 'demo' &&
          !state.selected.ended
      );
      const activeMode = mode === 'chat' && canChat ? 'chat' : 'new';
      if (activeMode === 'chat') draftChat = e.target.value;
      else draftNew = e.target.value;
      saveState();
      const submitBtn = document.getElementById('pa-submit-btn');
      if (submitBtn) {
        submitBtn.disabled = !(state?.connected && state?.live && e.target.value.trim());
      }
      return;
    }
    if (e.target.dataset && e.target.dataset.qkey) {
      answerDrafts[e.target.dataset.qkey] = e.target.value;
      saveState();
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.target.id === 'pa-compose-input' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitCompose();
    }
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'state') {
      state = msg.payload;
      if (msg.payload.effectiveProfiles && !persisted.draftRoles) {
        draftRoles = null;
      }
      render();
    } else if (msg.type === 'appendDraft') {
      if (msg.mode === 'chat') {
        mode = 'chat';
        draftChat = draftChat ? `${draftChat.trimEnd()}\n\n${msg.text}` : msg.text;
      } else {
        mode = 'new';
        draftNew = draftNew ? `${draftNew.trimEnd()}\n\n${msg.text}` : msg.text;
      }
      saveState();
      render();
      document.getElementById('pa-compose-input')?.focus();
    } else if (msg.type === 'clearDraft') {
      if (msg.mode === 'chat') draftChat = '';
      else draftNew = '';
      saveState();
      render();
    } else if (msg.type === 'clearAnswer') {
      delete answerDrafts[msg.answerKey];
      saveState();
      render();
    } else if (msg.type === 'toast') {
      showToast(msg.text, msg.isError);
    }
  });

  let sbSnowRaf = 0;
  let sbFlakes = [];
  let sbSprites = { dark: [], light: [] };

  function buildSbFlake(kind, isDark) {
    const size = 40;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2;
    const main = isDark ? '242,248,255' : '102,148,198';
    const glow = isDark ? '186,222,255' : '142,182,224';
    if (kind === 0) {
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.85);
      grad.addColorStop(0, `rgba(${main},0.9)`);
      grad.addColorStop(0.35, `rgba(${glow},0.42)`);
      grad.addColorStop(1, `rgba(${glow},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(mid, mid, mid * 0.85, 0, Math.PI * 2);
      g.fill();
    } else {
      g.translate(mid, mid);
      g.strokeStyle = `rgba(${main},0.9)`;
      g.lineCap = 'round';
      for (let a = 0; a < 6; a++) {
        g.save();
        g.rotate((a * Math.PI) / 3);
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -14);
        g.stroke();
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(-3.8, -8);
        g.lineTo(0, -11.4);
        g.lineTo(3.8, -8);
        g.stroke();
        g.restore();
      }
    }
    return c;
  }

  function startSbSnow() {
    const canvas = document.getElementById('sb-snow');
    if (!canvas || !snowOn) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!sbSprites.dark.length) {
      sbSprites.dark = [0, 1].map((k) => buildSbFlake(k, true));
      sbSprites.light = [0, 1].map((k) => buildSbFlake(k, false));
    }
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;
    if (!sbFlakes.length) {
      for (let i = 0; i < 16; i++) {
        const z = 0.4 + Math.random() * 0.6;
        const kind = i % 3 === 0 ? 1 : 0;
        sbFlakes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          z,
          kind,
          size: kind === 0 ? 8 + z * 9 : 11 + z * 10,
          vy: 0.25 + z * 0.55,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 0.016,
          a: (kind === 0 ? 0.28 : 0.45) + z * 0.3,
        });
      }
    }
    if (sbSnowRaf) return;
    const step = () => {
      if (!snowOn) {
        sbSnowRaf = 0;
        return;
      }
      const c = document.getElementById('sb-snow');
      if (c && !document.hidden) {
        const cx = c.getContext?.('2d');
        const cw = window.innerWidth, ch = window.innerHeight;
        if (c.width !== cw || c.height !== ch) {
          c.width = cw;
          c.height = ch;
        }
        if (cx) {
          cx.clearRect(0, 0, cw, ch);
          const sprites = activeSkin() === 'dark' ? sbSprites.dark : sbSprites.light;
          for (const f of sbFlakes) {
            f.phase += 0.012;
            f.rot += f.rotSpeed;
            f.y += f.vy;
            f.x += Math.sin(f.phase) * 0.28 * f.z;
            if (f.y > ch + f.size) { f.y = -f.size; f.x = Math.random() * cw; }
            if (f.x < -f.size) f.x = cw + f.size;
            if (f.x > cw + f.size) f.x = -f.size;
            cx.save();
            cx.globalAlpha = f.a;
            cx.translate(f.x, f.y);
            if (f.kind === 1) cx.rotate(f.rot);
            cx.drawImage(sprites[f.kind], -f.size / 2, -f.size / 2, f.size, f.size);
            cx.restore();
          }
        }
      }
      sbSnowRaf = requestAnimationFrame(step);
    };
    sbSnowRaf = requestAnimationFrame(step);
  }

  applySkin();
  vscode.postMessage({ type: 'ready' });
})();
