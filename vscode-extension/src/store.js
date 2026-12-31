'use strict';
const EventEmitter = require('node:events');
const {
  isEnded,
  effectiveState,
  collectQuestions,
  shortTitle,
} = require('./format');

class MissionStore extends EventEmitter {
  /**
   * @param {import('./api').PersonalAgentClient} client
   * @param {{ pollIntervalMs?: number, notifications?: boolean }} options
   */
  constructor(client, options = {}) {
    super();
    this.client = client;
    this.pollIntervalMs = Math.max(1000, Number(options.pollIntervalMs || 3000));
    this.notificationsEnabled = options.notifications !== false;

    this.connected = false;
    this.lastError = '';
    this.live = false;
    this.agents = {};
    this.planner = 'antigravity';
    this.parallel = 2;
    this.modelCatalog = {};
    this.effectiveProfiles = null;
    this.rows = [];
    this.selectedId = '';
    this.missions = new Map(); // id -> full mission object (from /api/task)
    this.cursors = new Map(); // id -> last thread cursor
    this.legacyThreadUnsupported = false;

    this._timer = null;
    this._disposed = false;
    this._generation = 0;
    this._inFlight = null;
    this._activePollAbort = null;
    this._seeded = false;
    this._seededMissions = new Set();
    this._seenPhase = new Map(); // id -> last phase
    this._seenAttention = new Set(); // `${id}:${kind}:${target}:${job}`
    this._lastListDigest = '';
  }

  updateConfig({ serverUrl, pollIntervalMs, notifications }) {
    let urlChanged = false;
    if (serverUrl !== undefined) {
      const prev = this.client.baseUrl;
      this.client.setServerUrl(serverUrl);
      urlChanged = this.client.baseUrl !== prev;
    }
    if (pollIntervalMs !== undefined) {
      this.pollIntervalMs = Math.max(1000, Math.min(30000, Number(pollIntervalMs) || 3000));
    }
    if (notifications !== undefined) {
      this.notificationsEnabled = Boolean(notifications);
    }
    if (urlChanged) {
      this._generation += 1;
      if (this._activePollAbort) {
        this._activePollAbort.abort();
        this._activePollAbort = null;
      }
      this.rows = [];
      this.missions.clear();
      this.cursors.clear();
      this.selectedId = '';
      this.legacyThreadUnsupported = false;
      this._seeded = false;
      this._seededMissions.clear();
      this._seenPhase.clear();
      this._seenAttention.clear();
      this._lastListDigest = '';
      this.connected = false;
      this.lastError = '';
      this.emit('change', { reason: 'config' });
    }
    this._schedule(urlChanged ? 0 : this._nextDelay());
  }

  start() {
    if (this._disposed) return;
    this.refresh({ forceDetail: true });
  }

  dispose() {
    this._disposed = true;
    this._generation += 1;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this._activePollAbort) {
      this._activePollAbort.abort();
      this._activePollAbort = null;
    }
    this.removeAllListeners();
  }

  selectMission(id) {
    if (!id || id === this.selectedId) return;
    this.selectedId = id;
    this.emit('change', { reason: 'select', id });
    this.loadMission(id, { forceFull: true }).catch(() => {});
  }

  getSelectedMission() {
    if (!this.selectedId) return null;
    return this.missions.get(this.selectedId) || this.rows.find((r) => r.id === this.selectedId) || null;
  }

  getSelectedSummary() {
    if (!this.selectedId) return null;
    return this.rows.find((r) => r.id === this.selectedId) || this.missions.get(this.selectedId) || null;
  }

  getActiveMissions() {
    return this.rows.filter((r) => !isEnded(r.phase));
  }

  getPendingQuestionCount() {
    return this.rows.reduce((sum, r) => {
      if (isEnded(r.phase)) return sum;
      return sum + Number(r.questionCount || (r.phase === 'CLARIFY' ? 1 : 0));
    }, 0);
  }

  _nextDelay() {
    const hasActive = this.rows.some((r) => !isEnded(r.phase));
    if (!this.connected) return Math.min(10000, this.pollIntervalMs * 2);
    return hasActive ? this.pollIntervalMs : Math.max(this.pollIntervalMs * 3, 9000);
  }

  _schedule(delayMs) {
    if (this._disposed) return;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this.refresh();
    }, delayMs);
    if (typeof this._timer.unref === 'function') this._timer.unref();
  }

  async refresh({ forceDetail = false } = {}) {
    if (this._disposed) return;
    if (this._inFlight) {
      if (forceDetail) return this._inFlight;
      return;
    }
    const gen = this._generation;
    const abort = new AbortController();
    this._activePollAbort = abort;

    this._inFlight = (async () => {
      try {
        const list = await this.client.list(abort.signal);
        if (this._disposed || gen !== this._generation) return;

        const wasDisconnected = !this.connected;
        this.connected = true;
        this.lastError = '';
        this.live = list.live;
        this.agents = list.agents;
        this.planner = list.planner;
        this.parallel = list.parallel;
        if (list.effectiveProfiles) this.effectiveProfiles = list.effectiveProfiles;
        this.rows = list.rows;
        if (wasDisconnected && typeof this.client.getModels === 'function') {
          this.loadModels(false).catch(() => {});
        }

        // Auto-select first active mission, or most recent mission, or demo.
        if (
          !this.selectedId ||
          (this.selectedId !== 'demo' && !this.rows.some((r) => r.id === this.selectedId))
        ) {
          const active = this.rows.find((r) => !isEnded(r.phase));
          this.selectedId = active?.id || this.rows[0]?.id || 'demo';
        }

        const listDigest = JSON.stringify({
          live: this.live,
          planner: this.planner,
          parallel: this.parallel,
          agents: this.agents,
          rows: this.rows.map((r) => [
            r.id,
            r.phase,
            Boolean(r.paused),
            r.questionCount || 0,
            r.completed || 0,
            r.total || 0,
            r.finished || 0,
          ]),
        });
        const listChanged = wasDisconnected || listDigest !== this._lastListDigest;
        this._lastListDigest = listDigest;

        this._checkNotifications(this.rows);

        let detailChanged = false;
        const idsToLoad = new Set();
        if (this.selectedId) idsToLoad.add(this.selectedId);
        // Keep active missions reasonably fresh for question/status alerts.
        for (const r of this.rows) {
          if (!isEnded(r.phase) && idsToLoad.size < 4) idsToLoad.add(r.id);
        }
        for (const id of idsToLoad) {
          if (this._disposed || gen !== this._generation) return;
          const summary = this.rows.find((r) => r.id === id);
          const existing = this.missions.get(id);
          const shouldLoad =
            forceDetail ||
            !existing ||
            (id !== 'demo' && summary && !isEnded(summary.phase)) ||
            (id !== 'demo' && summary && existing.phase !== summary.phase) ||
            (id !== 'demo' && summary && existing.memoryStatus === 'saving');
          if (shouldLoad) {
            try {
              const changed = await this.loadMission(id, {
                forceFull: forceDetail || !existing,
                signal: abort.signal,
                silent: true,
              });
              if (changed) detailChanged = true;
            } catch {
              // Individual mission load failure shouldn't drop connection status.
            }
          }
        }

        if (listChanged || detailChanged) {
          this.emit('change', { reason: 'poll' });
        }
      } catch (err) {
        if (this._disposed || gen !== this._generation) return;
        const changed = this.connected || this.lastError !== err.message;
        this.connected = false;
        this.lastError = err.message || '连接失败';
        if (changed) this.emit('change', { reason: 'error', error: this.lastError });
      } finally {
        if (this._activePollAbort === abort) this._activePollAbort = null;
        this._inFlight = null;
        this._schedule(this._nextDelay());
      }
    })();

    return this._inFlight;
  }

  async loadMission(id, { forceFull = false, signal, silent = false } = {}) {
    if (!id) return null;
    const gen = this._generation;
    const existing = this.missions.get(id);

    // For active polling after initial full load, check /api/thread cursor first
    // to avoid repeatedly pulling large /api/task payloads when nothing changed.
    if (!forceFull && existing && id !== 'demo' && !this.legacyThreadUnsupported) {
      const prevCursor = this.cursors.get(id) || null;
      try {
        const snap = await this.client.getThread(id, prevCursor, signal);
        if (this._disposed || gen !== this._generation) return false;
        if (!snap?.mission && snap?.cursor && snap.cursor === prevCursor) {
          return false;
        }
        if (snap?.cursor) this.cursors.set(id, snap.cursor);
      } catch (err) {
        if (err?.status === 404) {
          this.legacyThreadUnsupported = true;
        } else if (signal?.aborted) {
          throw err;
        }
      }
    }

    const full = await this.client.getTask(id, signal);
    if (this._disposed || gen !== this._generation) return false;
    const prevStamp = existing
      ? `${existing.phase}|${existing.paused}|${existing.memoryStatus}|${existing.events?.at(-1)?.id ?? 0}|${existing.events?.length ?? 0}|${existing.stage ?? ''}`
      : '';
    const nextStamp = `${full.phase}|${full.paused}|${full.memoryStatus}|${full.events?.at(-1)?.id ?? 0}|${full.events?.length ?? 0}|${full.stage ?? ''}`;
    this.missions.set(id, full);

    this._checkMissionQuestions(full);

    const changed = prevStamp !== nextStamp;
    if (!silent && changed) {
      this.emit('change', { reason: 'mission', id });
    }
    if (silent) return changed;
    return full;
  }

  _checkNotifications(rows) {
    if (!this._seeded) {
      for (const r of rows) {
        this._seenPhase.set(r.id, r.phase);
      }
      this._seeded = true;
      return;
    }
    for (const r of rows) {
      const prev = this._seenPhase.get(r.id);
      this._seenPhase.set(r.id, r.phase);
      if (!prev || prev === r.phase) continue;
      if (!this.notificationsEnabled) continue;

      const label = shortTitle(r.title, 30);
      if (r.phase === 'DONE') {
        this.emit('notify', {
          level: 'info',
          id: r.id,
          kind: 'done',
          message: `任务已完成：${label}`,
        });
      } else if (r.phase === 'EXPIRED' || r.phase === 'CANCELLED') {
        this.emit('notify', {
          level: 'warn',
          id: r.id,
          kind: r.phase.toLowerCase(),
          message: `任务${r.phase === 'EXPIRED' ? '已超时' : '已取消'}：${label}`,
        });
      } else if (r.phase === 'BLOCKED') {
        this.emit('notify', {
          level: 'warn',
          id: r.id,
          kind: 'blocked',
          message: `任务需要处理：${label}`,
        });
      }
    }
  }

  _checkMissionQuestions(mission) {
    if (!mission || mission.id === 'demo') return;
    const qs = collectQuestions(mission);
    if (!this._seededMissions.has(mission.id)) {
      this._seededMissions.add(mission.id);
      for (const q of qs) {
        this._seenAttention.add(`${mission.id}:${q.kind}:${q.target}:${q.job}`);
      }
      return;
    }
    for (const q of qs) {
      const key = `${mission.id}:${q.kind}:${q.target}:${q.job}`;
      if (this._seenAttention.has(key)) continue;
      this._seenAttention.add(key);
      if (!this.notificationsEnabled) continue;
      this.emit('notify', {
        level: 'warn',
        id: mission.id,
        kind: 'question',
        question: q,
        message: `${q.label}：${shortTitle(q.question, 42)}`,
      });
    }
  }

  getSnapshot() {
    const selected = this.getSelectedMission();
    return {
      connected: this.connected,
      lastError: this.lastError,
      serverUrl: this.client.baseUrl,
      live: this.live,
      planner: this.planner,
      parallel: this.parallel,
      agents: this.agents,
      modelCatalog: this.modelCatalog,
      effectiveProfiles: this.effectiveProfiles,
      rows: this.rows,
      selectedId: this.selectedId,
      selectedState: selected ? effectiveState(selected) : '',
      activeCount: this.getActiveMissions().length,
      pendingQuestions: this.getPendingQuestionCount(),
    };
  }

  async loadModels(refresh = false) {
    if (typeof this.client.getModels !== 'function') return null;
    try {
      const data = await this.client.getModels(refresh);
      if (data?.catalog) this.modelCatalog = data.catalog;
      if (data?.effectiveProfiles) this.effectiveProfiles = data.effectiveProfiles;
      if (data?.planner) this.planner = data.planner;
      if (data?.agents) this.agents = data.agents;
      this.emit('change', { reason: 'models' });
      return data;
    } catch {
      return null;
    }
  }

  async saveModels(roleProfiles, planner) {
    const data = await this.client.saveModels(roleProfiles, planner);
    if (data?.catalog) this.modelCatalog = data.catalog;
    if (data?.effectiveProfiles) this.effectiveProfiles = data.effectiveProfiles;
    if (data?.planner) this.planner = data.planner;
    if (data?.agents) this.agents = data.agents;
    this.emit('change', { reason: 'models' });
    return data;
  }
}

module.exports = { MissionStore };
