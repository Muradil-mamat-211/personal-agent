// Dedicated, loopback-only reverse proxy for Tailscale Serve. One login,
// one paired browser, no app credentials or bearer tokens in URLs or logs.
import http from 'node:http';
import { randomInt, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
const cookie = '__Host-pa_device';
const equal = (a, b) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const form = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>配对手机 · Personal Agent</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f5f8ff;font:16px system-ui;color:#18243d;display:grid;place-items:center;min-height:100dvh;padding:20px}main{max-width:400px;padding:28px;background:white;border-radius:24px;box-shadow:0 15px 60px #1244b214}b{color:#165cee}h1{font-size:24px}p{font-size:14px;color:#637088;line-height:1.65}input,button{display:block;width:100%;padding:14px;border-radius:12px;font-size:17px}input{border:1px solid #c9d4ec;letter-spacing:.2em}button{border:0;color:white;background:#165cee;margin-top:18px}</style></head>
<body><main><b>Personal Agent</b><h1>连接这台手机</h1><p>请输入服务器终端上的 8 位一次性配对码。配对后这台设备可以查看任务和提交指令。</p><form method="post" action="/pair"><input aria-label="配对码" name="code" maxlength="8" pattern="[0-9]{8}" inputmode="numeric" autocomplete="one-time-code" required autofocus><button>配对并进入工作台</button></form></main></body></html>`;
export function phoneGateway({ login, host, port, code, now = Date.now }) {
  if (
    !login ||
    !host ||
    !/^\d{8}$/.test(code) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error('配对配置无效');
  const origin = 'https://' + host;
  const expires = now() + 600000;
  let tries = 0,
    session = '',
    until = 0;
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
    );
    const stop = (status, msg) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(msg);
    };
    try {
      if (req.headers.host !== host || req.headers['tailscale-user-login'] !== login)
        return stop(403, '需要配对账号的 Tailscale 私网连接');
      if (
        !['GET', 'POST'].includes(req.method) ||
        !/^\/(?!\/)/.test(req.url) ||
        req.url.includes('\\')
      )
        return stop(400, '无效请求');
      const url = new URL(req.url, origin);
      if (
        url.origin !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.method === 'POST' && req.headers.origin !== origin)
      )
        return stop(403, '请求来源无效');
      const credentials =
        (req.headers.cookie || '')
          .split(/;\s*/)
          .find((x) => x.startsWith(cookie + '='))
          ?.slice(cookie.length + 1) || '';
      const active = session && now() < until && equal(credentials, session);
      if (req.method === 'POST' && url.pathname === '/pair') {
        if (session || tries >= 5 || now() >= expires)
          return stop(410, '配对码已使用、失效或过期，请在服务器重新启动配对。');
        if (req.headers['content-type'] !== 'application/x-www-form-urlencoded')
          return stop(415, '请求类型无效');
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 128) return stop(413, '内容过长');
        }
        if (session || now() >= expires || tries++ >= 5) return stop(410, '配对码不可用');
        if (!equal(new URLSearchParams(raw).get('code') || '', code))
          return stop(403, '配对码错误，请返回重试。');
        session = randomBytes(32).toString('hex');
        until = now() + 86400000 * 14;
        res.writeHead(303, {
          'Set-Cookie':
            cookie + '=' + session + '; Path=/; Max-Age=1209600; Secure; HttpOnly; SameSite=Strict',
          Location: '/',
        });
        return res.end();
      }
      if (!active) {
        if (req.method === 'GET' && url.pathname === '/') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end(form);
        }
        return stop(401, '请先配对');
      }
      const local = '127.0.0.1:' + port;
      const headers = { host: local };
      if (req.method === 'POST') {
        if (
          !['/api/new', '/api/action'].includes(url.pathname) ||
          req.headers['x-pa-ui'] !== '1' ||
          req.headers['content-type'] !== 'application/json'
        )
          return stop(403, '请求无效');
        Object.assign(headers, {
          'content-type': 'application/json',
          'x-pa-ui': '1',
          origin: 'http://' + local,
        });
      } else if (
        ![
          '/',
          '/studio.css',
          '/studio.js',
          '/mark.svg',
          '/manifest.webmanifest',
          '/api/list',
          '/api/thread',
          '/api/experience',
          '/api/file',
        ].includes(url.pathname) &&
        !/^\/fonts\/[a-z0-9-]+\.woff2$/.test(url.pathname)
      )
        return stop(404, '不可用的路径');
      const upstream = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: url.pathname + url.search,
          method: req.method,
          headers,
          timeout: 30000,
        },
        (reply) => {
          if (res.destroyed) {
            reply.destroy();
            return;
          }
          for (const key of [
            'content-type',
            'content-disposition',
            'content-security-policy',
            'cross-origin-resource-policy',
          ])
            if (reply.headers[key]) res.setHeader(key, reply.headers[key]);
          res.statusCode = reply.statusCode;
          reply.on('error', () => res.destroy());
          reply.pipe(res);
        }
      );
      res.once('close', () => upstream.destroy());
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('error', () => {
        if (!res.headersSent && !res.destroyed) stop(502, '工作台暂时不可用');
        else res.destroy();
      });
      req.pipe(upstream);
    } catch {
      if (!res.headersSent) stop(400, '请求失败');
      else res.destroy();
    }
  });
}
export async function pairPhone() {
  const port = Number(process.env.PA_PORT || 3108);
  const run = (...args) =>
    JSON.parse(
      execFileSync('tailscale', args, {
        encoding: 'utf8',
        timeout: 12000,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
    );
  let s;
  try {
    s = run('status', '--json');
  } catch {
    throw Error(
      '先在服务器安装 Tailscale 并登录，再执行 ./pa phone。也可以使用手机 SSH 本地转发 3108。'
    );
  }
  const user = s.User?.[s.Self?.UserID]?.LoginName;
  const dns = s.Self?.DNSName?.replace(/\.$/, '');
  if (
    !user ||
    s.BackendState !== 'Running' ||
    !/^[a-z0-9.-]+\.ts\.net$/i.test(dns) ||
    s.Self.Tags?.length
  )
    throw Error('需要已登录个人账号且未打标签的 Tailscale 节点。');
  const available = await fetch('http://127.0.0.1:' + port + '/api/list', {
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  if (!available?.ok || !(await available.json()).live)
    throw Error('请先在另一终端启动 ./pa start');
  const existing = run('serve', 'status', '--json');
  if (existing?.TCP?.['8443'] || existing?.Web?.[dns + ':8443'])
    throw Error('私网 8443 已有服务，已保留原配置。');
  const code = String(randomInt(100000000)).padStart(8, '0');
  const host = dns + ':8443';
  const gateway = phoneGateway({ port, login: user, host, code });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const child = spawn(
    'tailscale',
    ['serve', '--https=8443', 'http://127.0.0.1:' + gateway.address().port],
    { stdio: 'inherit' }
  );
  const shutdown = () => {
    gateway.close();
    gateway.closeAllConnections();
    child.kill('SIGTERM');
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  try {
    const exit = once(child, 'exit');
    console.log('请用同一账号的 Tailscale 手机打开 https://' + host + '/');
    console.log(await QRCode.toString('https://' + host + '/', { type: 'terminal', small: true }));
    console.log(
      '一次性配对码 ' + code + '，10 分钟内有效。保持终端运行，按 Ctrl+C 断开并撤销配对。'
    );
    const [status] = await exit;
    if (status) process.exitCode = status;
  } finally {
    shutdown();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  pairPhone().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
