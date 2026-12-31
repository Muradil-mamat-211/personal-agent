import { phoneGateway } from '../src/phone.js';
import http from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
const host = 'pa.example.ts.net:8443',
  origin = 'https://' + host,
  login = 'user@example.org';
const code = '01924752';
async function fixture(t) {
  const observed = [];
  let time = 0;
  const listen = async (server) => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    return server.address().port;
  };
  const port = await listen(
    http.createServer(async (req, res) => {
      let body = '';
      for await (const part of req) body += part;
      observed.push({ url: req.url, headers: req.headers, body });
      res.setHeader('set-cookie', 'leak=abc');
      res.end('ok');
    })
  );
  const gateway = await listen(phoneGateway({ login, host, code, port, now: () => time }));
  const request = (path = '/', headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: gateway,
          path,
          method: body ? 'POST' : 'GET',
          headers: { host, 'tailscale-user-login': login, ...headers },
        },
        async (res) => {
          let content = '';
          for await (const part of res) content += part;
          resolve({ status: res.statusCode, headers: res.headers, content });
        }
      );
      req.on('error', reject);
      req.end(body);
    });
  const pair = (pin = code, extra = {}) =>
    request(
      '/pair',
      { origin, 'content-type': 'application/x-www-form-urlencoded', ...extra },
      'code=' + pin
    );
  return { request, pair, observed, advance: (n) => (time += n), port };
}
test('mobile pairing binds identity, browser and origin, and limits exposed endpoints', async (t) => {
  const { request, pair, observed, advance, port } = await fixture(t);
  assert.equal((await request('/', { 'tailscale-user-login': 'other' })).status, 403);
  assert.equal((await request('/', { host: 'localhost' })).status, 403);
  assert.equal((await request('/api/list')).status, 401);
  const form = await request('/');
  assert.equal(form.content.includes(code), false);
  // A no-referrer form POST can carry Origin: null in a real browser.
  assert.equal(form.headers['referrer-policy'], 'same-origin');
  assert.equal((await pair(code, { origin: 'null' })).status, 403);
  assert.equal((await pair(code, { origin: 'https://example.com' })).status, 403);
  assert.equal((await pair('11111111')).status, 403);
  const auth = await pair();
  assert.equal(auth.status, 303);
  assert.match(auth.headers['set-cookie'][0], /Secure; HttpOnly; SameSite=Strict/);
  const cookie = auth.headers['set-cookie'][0].split(';')[0];
  assert.equal((await pair()).status, 410);
  assert.equal((await request('/api/task?id=demo', { cookie })).status, 404);
  assert.equal(
    (await request('/api/list', { cookie, 'tailscale-user-login': 'other' })).status,
    403
  );
  assert.equal(observed.length, 0);
  const response = await request('/api/list', { cookie });
  assert.equal(response.content, 'ok');
  assert.equal(response.headers['set-cookie'], undefined);
  const h = { cookie, origin, 'content-type': 'application/json', 'x-pa-ui': '1' };
  assert.equal(
    (await request('/api/action?id=run', { ...h, origin: 'https://invalid.example' }, '{}')).status,
    403
  );
  assert.equal((await request('/api/new', { ...h, 'x-pa-ui': '' }, '{}')).status, 403);
  assert.equal((await request('/api/new', h, '{"request":"test"}')).content, 'ok');
  assert.equal(observed.length, 2);
  assert.equal(observed[1].headers.origin, 'http://127.0.0.1:' + port);
  assert.equal(observed[1].body, '{"request":"test"}');
  assert.equal(observed[1].headers.cookie, undefined);
  assert.equal(observed[1].headers['tailscale-user-login'], undefined);
  advance(14 * 86400 * 1000);
  assert.equal((await request('/api/list', { cookie })).status, 401);
});
test('pairing code expires after ten minutes and locks on five failed attempts', async (t) => {
  const first = await fixture(t);
  first.advance(600000);
  assert.equal((await first.pair()).status, 410);
  const second = await fixture(t);
  for (let i = 0; i < 5; i++) assert.equal((await second.pair('12345678')).status, 403);
  assert.equal((await second.pair()).status, 410);
});
