import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker, { AccessState } from './worker.mjs';

const site = 'https://example.test';
const foreign = 'https://another.example.test';
const startTime = Date.parse('2026-12-26T09:00:00+08:00');
const login = '/api/admin/login', logout = '/api/admin/logout';
const report = '/api/admin/report', event = '/api/stats/event';

// Only substitute the Durable Object runtime. Exercise real Worker and DO
// routes with per-object storage, a clock, and ephemeral test credentials.
function setup(t) {
  let now = startTime;
  t.mock.method(Date, 'now', () => now);
  const objects = new Map();
  function makeObject() {
    const values = new Map();
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    const storage = {
      get: name => structuredClone(values.get(name)),
      put: (name, value) => values.set(name, structuredClone(value)),
      delete: name => values.delete(name),
      transaction: fn => fn(storage),
      setAlarm() {},
      sql: { exec(query, ...args) {
        const rows = db.prepare(query).all(...args);
        return { toArray: () => rows };
      } },
      transactionSync(fn) {
        db.exec('BEGIN');
        try {
          const value = fn();
          db.exec('COMMIT');
          return value;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
    };
    const instance = new AccessState({ storage }, env);
    return { fetch: (url, init) => instance.fetch(new Request(url, init)) };
  }
  const env = {
    PASSCODE_ADMIN_KEY: crypto.randomUUID(), PASSCODE_SECRET: crypto.randomUUID(),
    ACCESS_STATE: {
      idFromName: name => name,
      get(id) {
        if (!objects.has(id)) objects.set(id, makeObject());
        return objects.get(id);
      }
    }
  };
  const owner = { Authorization: 'Bearer ' + env.PASSCODE_ADMIN_KEY };
  const get = (path, headers = {}) => worker.fetch(new Request(site + path, { headers }), env);
  const post = (path, body, headers = {}) => worker.fetch(new Request(site + path, {
    method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  }), env);
  const grant = async response => {
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    return { Cookie: response.headers.get('set-cookie').split(';')[0] };
  };
  const adminCookie = async () => grant(await post(login, {}, owner));
  async function playerCookie() {
    const codes = await post('/api/access/admin', {}, owner);
    const { current: { code } } = await codes.json();
    const player = await grant(await post('/api/access/verify', { code }));
    return { player, code };
  }
  return { env, owner, get, post, playerCookie, adminCookie, advance: ms => { now += ms; } };
}

test('dashboard and aggregate data require an owner session even for a verified player', async t => {
  const { env, get, post, owner, playerCookie, adminCookie } = setup(t);
  const { player, code } = await playerCookie();
  const denied = await post(login, {}, { Authorization: 'Bearer ' + code });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.has('set-cookie'), false);
  for (const headers of [{}, player]) {
    const page = await get('/admin', headers);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('cache-control'), /no-store/);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    const html = await page.text();
    assert.match(html, /id="login"/);
    assert.doesNotMatch(html, /id="online"/);
    assert.equal((await get(report, headers)).status, 401);
  }
  assert.equal((await get(report, owner)).status, 401);
  const admin = await adminCookie();
  const page = await get('/admin/', admin);
  const html = await page.text();
  assert.match(html, /id="online"/);
  assert(!html.includes(env.PASSCODE_ADMIN_KEY));
  assert.match(page.headers.get('cache-control'), /no-store/);
  const snapshot = await get(report, admin);
  assert.equal(snapshot.status, 200);
  assert.match(snapshot.headers.get('cache-control'), /no-store/);
  assert.equal((await snapshot.json()).since, null);
  assert.equal((await post(logout, {}, admin)).status, 200);
  assert.equal((await get(report, admin)).status, 401);
  assert.match(await (await get('/admin', admin)).text(), /id="login"/);
});

test('HTTPS, method and origin checks reject cross-site reads and writes', async t => {
  const { env, owner, get, post, adminCookie } = setup(t);
  assert.equal((await worker.fetch(new Request('http://example.test/admin'), env)).status, 403);
  assert.equal((await get(login, owner)).status, 403);
  assert.equal((await post(login, {}, { ...owner, Origin: foreign })).status, 403);
  const noOrigin = new Request(site + login, { method: 'POST', headers: owner });
  assert.equal((await worker.fetch(noOrigin, env)).status, 403);
  const admin = await adminCookie();
  const wrongOrigin = { ...admin, Origin: foreign };
  assert.equal((await get(report, wrongOrigin)).status, 403);
  assert.equal((await post(logout, {}, wrongOrigin)).status, 403);
  assert.equal((await post(event, { event: 'visit', visit: crypto.randomUUID() }, wrongOrigin)).status, 403);
  assert.equal((await get(report + '?period=31', admin)).status, 400);
  assert.equal((await get(report, { ...admin, Origin: site })).status, 200);
});

test('real session tickets bind run, duration, target and DPI; only de-identified aggregates leave the store', async t => {
  const { get, post, env, playerCookie, adminCookie, advance } = setup(t);
  const admin = await adminCookie();
  const { player } = await playerCookie();
  const config = { duration: 'deep', mode: 'fps', combat: true, dpi: 800 };
  const session = await post('/api/access/session', config, player);
  assert.equal(session.status, 200);
  const { id: run, statsTicket: ticket } = await session.json();
  assert(ticket && run);
  const visit = crypto.randomUUID();
  const base = { visit, browser: 'edge' };
  const start = { ...base, event: 'start', run, ticket, phase: 'coarse', look: 'combat', duration: 'deep', dpi: 800 };
  const snapshot = async period => (await get(report + '?period=' + period, admin)).json();
  const emit = async data => assert.equal((await post(event, data)).status, 204);
  for (const changes of [
    { ticket: undefined }, { ticket: ticket.slice(0, -1) + (ticket.endsWith('0') ? '1' : '0') },
    { run: crypto.randomUUID() }, { duration: 'tune' }, { look: 'classic' }, { dpi: 1600 },
    { phase: 'other-value' }, { event: 'finish', elapsed: -1, eligible: true }
  ]) assert.equal((await post(event, { ...start, ...changes })).status, 400);
  assert.equal((await snapshot('today')).since, null);
  await emit({ ...base, event: 'visit' });
  await emit(start);
  const live = (await snapshot('today')).live;
  assert.equal(live.online, 1);
  assert.equal(live.combat, 1);
  assert.equal(live.coarse, 1);
  await emit({ ...start, event: 'pause' });
  assert.equal((await snapshot('today')).live.playing, 0);
  await emit({ ...start, event: 'resume', phase: 'validation' });
  await emit({ ...base, event: 'error', error: 'lag', detail: 'ignored raw text' });
  const end = { ...start, event: 'finish', phase: 'validation', elapsed: 1320, eligible: true, sens: 0.345 };
  await emit(end);
  await emit(end);
  const result = await snapshot('30');
  assert.equal(result.daily.length, 30);
  assert.equal(result.daily.at(-1).date, '2026-12-26');
  assert.equal(result.totals.visits, 1);
  assert.equal(result.totals.starts, 1);
  assert.equal(result.totals.finished, 1);
  assert.equal(result.totals.avgSeconds, 1320);
  assert.equal(result.live.playing, 0);
  assert.equal(result.errors.lag, 1);
  assert.equal(result.errorsByBrowser.edge, 1);
  assert.equal(result.breakdown.sens['0.300–0.399'], 1);
  for (const privateValue of [ticket, run, visit, env.PASSCODE_ADMIN_KEY, env.PASSCODE_SECRET, 'ignored raw text']) {
    assert(!JSON.stringify(result).includes(privateValue));
  }
  assert.equal((await snapshot('yesterday')).totals.starts, 0);
  advance(30 * 86400000);
  assert.equal((await post(event, start)).status, 400);
});

test('privacy opt-outs, invalid events and an optional historical snapshot never invent player tests', async t => {
  const { get, post, env, adminCookie } = setup(t);
  const admin = await adminCookie();
  const visit = { event: 'visit', visit: crypto.randomUUID() };
  for (const headers of [{ DNT: '1' }, { 'Sec-GPC': '1' }]) {
    assert.equal((await post(event, visit, headers)).status, 204);
  }
  for (const data of [null, {}, { ...visit, event: 'unknown' }, { ...visit, visit: 'not a UUID' },
    { ...visit, event: 'error', error: 'unrecognized' }, { ...visit, payload: 'a'.repeat(4096) }]) {
    assert.equal((await post(event, data)).status, 400);
  }
  assert.equal((await post(event, visit, { 'Content-Type': 'text/plain' })).status, 400);
  const row = { date: '2026-12-25', requests: 300, errors: 2 };
  env.ADMIN_WORKER_HISTORY = JSON.stringify({
    asOf: startTime, daily: [{ ...row, unexpected: 'omit' }, { ...row, date: '2026-10-01' }]
  });
  const result = await (await get(report + '?period=7', admin)).json();
  assert.equal(result.daily.length, 7);
  assert.deepEqual(result.history, { asOf: startTime, daily: [row] });
  assert.equal(result.since, null);
  assert.equal(result.totals.visits, 0);
  assert.equal(result.totals.starts, 0);
});

test('only the owner receives failure counts, whitelisted reasons and daily deduplicated impact', async t => {
  const { get, post, adminCookie } = setup(t);
  const admin = await adminCookie();
  const detail = { event:'error', visit:crypto.randomUUID(), browser:'edge', error:'load' };
  const page = await (await get('/admin', admin)).text();
  assert.match(page, /id="load-errors"/);
  assert.match(page, /id="auth-errors"/);
  assert.doesNotMatch(await (await get('/admin')).text(), /id="load-errors"/);
  assert.equal((await post(event, {...detail, reason:'load_image'}, {DNT:'1'})).status, 204);
  for (const reason of ['load_image','load_image','auth_timeout',null,'private URL',{},'__proto__']) {
    assert.equal((await post(event, {...detail, reason})).status, 204);
  }
  assert.equal((await post(event, {...detail,error:'auth',reason:'auth_http'})).status, 204);
  assert.equal((await post(event, {...detail,error:'lag',reason:'load_timeout'})).status, 204);
  assert.equal((await get(report)).status, 401);
  const snapshot = await (await get(report, admin)).json();
  const { affected, covered, reasons, since } = snapshot.errorDetails;
  assert.equal(since, startTime);
  assert.equal(snapshot.errors.load, 7);
  assert.equal(snapshot.errors.auth, 1);
  assert.deepEqual(affected, {load:1, auth:1, either:1});
  assert.deepEqual(covered, {load:7, auth:1});
  assert.equal(reasons.load_image, 2);
  assert.equal(reasons.auth_http, 1);
  assert.equal(Object.values(reasons).reduce((a,b)=>a+b), 3);
  assert(!JSON.stringify(snapshot).includes(detail.visit));
  assert.doesNotMatch(JSON.stringify(snapshot), /private URL|__proto__/);
});
