'use strict';
const { randomBytes } = require('node:crypto');

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * Validate and normalize the configured Personal Agent server URL.
 * Matches src/web.js security model: loopback HTTP(S) only.
 */
function normalizeServerUrl(raw) {
  const value = String(raw || '').trim() || 'http://127.0.0.1:3108';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`无效的服务地址：${value}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`服务地址仅支持 http 或 https 协议：${value}`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`出于安全考虑，当前仅允许连接本机地址（127.0.0.1 或 localhost）：${parsed.hostname}`);
  }
  return parsed.origin;
}

function createRequestId() {
  return randomBytes(16).toString('hex');
}

class PersonalAgentApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'PersonalAgentApiError';
    this.status = status;
  }
}

class PersonalAgentClient {
  constructor(serverUrl, options = {}) {
    this.setServerUrl(serverUrl);
    this.timeoutMs = Number(options.timeoutMs || 13000);
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
  }

  setServerUrl(serverUrl) {
    this.baseUrl = normalizeServerUrl(serverUrl);
  }

  async _request(pathname, { method = 'GET', body, signal, responseType = 'json' } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw new PersonalAgentApiError('请求已取消', 0);
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    const headers = {};
    let payload;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      headers['X-PA-UI'] = '1';
      headers.Origin = this.baseUrl;
      payload = JSON.stringify(body ?? {});
    }
    let res;
    try {
      res = await this.fetchImpl(this.baseUrl + pathname, {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });
    } catch (err) {
      if (signal?.aborted) {
        throw new PersonalAgentApiError('请求已取消', 0);
      }
      if (err?.name === 'AbortError') {
        throw new PersonalAgentApiError(`连接 ${this.baseUrl} 超时`, 0);
      }
      throw new PersonalAgentApiError(`无法连接到 ${this.baseUrl}，请确认 ./pa start 已启动`, 0);
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }

    if (!res.ok) {
      let msg = `请求失败（HTTP ${res.status}）`;
      try {
        const data = await res.json();
        if (data && typeof data.error === 'string') msg = data.error;
      } catch {
        // Ignore non-JSON error body.
      }
      throw new PersonalAgentApiError(msg, res.status);
    }

    if (responseType === 'buffer') {
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    }
    return res.json();
  }

  async list(signal) {
    const data = await this._request('/api/list', { signal });
    return {
      rows: Array.isArray(data?.rows) ? data.rows : [],
      live: Boolean(data?.live),
      agents: data?.agents && typeof data.agents === 'object' ? data.agents : {},
      planner: typeof data?.planner === 'string' ? data.planner : 'antigravity',
      parallel: Number(data?.parallel || 2),
      roleProfiles: data?.roleProfiles || {},
      effectiveProfiles: data?.effectiveProfiles || null,
    };
  }

  async getUsage(refresh = false, signal) {
    const suffix = refresh ? '?refresh=1' : '';
    return this._request(`/api/usage${suffix}`, { signal });
  }

  async getModels(refresh = false, signal) {
    const suffix = refresh ? '?refresh=1' : '';
    return this._request(`/api/models${suffix}`, { signal });
  }

  async saveModels(roleProfiles, planner, signal) {
    return this._request('/api/models', {
      method: 'POST',
      body: { roleProfiles, ...(planner ? { planner } : {}) },
      signal,
    });
  }

  async getSkills(signal) {
    return this._request('/api/skills', { signal });
  }

  async saveSkill(id, content, signal) {
    return this._request('/api/skills', {
      method: 'POST',
      body: { id, content },
      signal,
    });
  }

  async deleteSkill(id, signal) {
    return this._request('/api/skills', {
      method: 'POST',
      body: { action: 'delete', id },
      signal,
    });
  }

  async saveTeamSkills(agents, signal) {
    return this._request('/api/team-skills', {
      method: 'POST',
      body: { agents },
      signal,
    });
  }

  async proxyApi(rawPath, body, signal) {
    const allowed = new Set([
      '/api/list',
      '/api/usage',
      '/api/models',
      '/api/skills',
      '/api/team-skills',
      '/api/task',
      '/api/thread',
      '/api/experience',
      '/api/file',
      '/api/new',
      '/api/action',
    ]);
    const parsed = new URL(String(rawPath || ''), this.baseUrl);
    if (parsed.origin !== this.baseUrl || !allowed.has(parsed.pathname)) {
      throw new PersonalAgentApiError(`不允许代理的接口：${rawPath}`, 403);
    }
    return this._request(parsed.pathname + parsed.search, {
      method: body !== undefined ? 'POST' : 'GET',
      body,
      signal,
    });
  }

  async getTask(id, signal) {
    const q = new URLSearchParams({ id });
    return this._request(`/api/task?${q.toString()}`, { signal });
  }

  async getThread(id, cursor, signal) {
    const params = { id };
    if (cursor) params.cursor = cursor;
    const q = new URLSearchParams(params);
    return this._request(`/api/thread?${q.toString()}`, { signal });
  }

  async getExperience(id, signal) {
    const q = new URLSearchParams({ id });
    return this._request(`/api/experience?${q.toString()}`, { signal });
  }

  async getFileText(id, task, n, signal) {
    const q = new URLSearchParams({ id, task, n: String(n) });
    const data = await this._request(`/api/file?${q.toString()}`, { signal });
    return typeof data?.text === 'string' ? data.text : '';
  }

  async downloadFile(id, task, n, signal) {
    const q = new URLSearchParams({ id, task, n: String(n), download: '1' });
    return this._request(`/api/file?${q.toString()}`, { signal, responseType: 'buffer' });
  }

  async createMission(requestText, requestId = createRequestId(), signal, roleProfiles) {
    const request = String(requestText || '').trim();
    if (!request) throw new PersonalAgentApiError('请填写任务描述', 400);
    if (request.length > 12000) throw new PersonalAgentApiError('任务描述最多 12000 字', 400);
    return this._request('/api/new', {
      method: 'POST',
      body: {
        request,
        requestId,
        ...(roleProfiles ? { roleProfiles } : {}),
      },
      signal,
    });
  }

  async action(id, payload, requestId = createRequestId(), signal) {
    const body = { ...payload, requestId };
    return this._request(`/api/action?${new URLSearchParams({ id }).toString()}`, {
      method: 'POST',
      body,
      signal,
    });
  }

  fileUrl(id, task, n, download = false) {
    const params = { id, task, n: String(n) };
    if (download) params.download = '1';
    return `${this.baseUrl}/api/file?${new URLSearchParams(params).toString()}`;
  }

  missionUrl(id) {
    if (!id) return this.baseUrl;
    return `${this.baseUrl}/#${encodeURIComponent(id)}`;
  }
}

module.exports = {
  normalizeServerUrl,
  createRequestId,
  PersonalAgentApiError,
  PersonalAgentClient,
};
