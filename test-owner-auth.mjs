import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginOwner, logoutOwner, isOwner, handleOwnerState } from './owner-auth.mjs';
import { AccessState } from './worker.mjs';

const origin = 'https://example.test';
const admin = crypto.randomUUID();
const sampleIp = '192.0.2.5';

function environment() {
  const objects = new Map();
  const env = {
    PASSCODE_ADMIN_KEY: admin,
    ACCESS_STATE: {
      idFromName: id => id,
      get(id) {
        if (!objects.has(id)) {
          const values = new Map();
          const storage = {
            get: name => structuredClone(values.get(name)),
            put: (name, value) => values.set(name, structuredClone(value)),
            delete: name => values.delete(name),
            transaction: fn => fn(storage),
            setAlarm() {}
          };
          const state = { storage };
          const limiter = new AccessState(state, env);
          objects.set(id, {
            values,
            fetch(url, options) {
              const request = new Request(url, options);
              if (new URL(url).pathname === '/attempt') return limiter.fetch(request);
              return handleOwnerState(request, state);
            }
          });
        }
        return objects.get(id);
      }
    }
  };
  return { env, stored: () => JSON.stringify([...objects].map(([name, obj]) => [name, ...obj.values])) };
}

const req = (headers = {}) => new Request(origin + '/api/admin/login', {
  method: 'POST', headers: { Origin: origin, ...headers }
});
const login = (env, key = admin, ip = sampleIp) => loginOwner(req({
  Authorization: 'Bearer ' + key, 'CF-Connecting-IP': ip
}), env);
const check = (env, cookie) => isOwner(req({ Cookie: cookie }), env);
const getCookie = response => response.headers.get('Set-Cookie').split(';')[0];

test('only the private admin key issues a revocable cookie, never a group code or existing test grant', async () => {
  const { env, stored } = environment();
  assert.equal((await loginOwner(req(), env)).status, 401);
  assert.equal((await login(env, '1234')).status, 401);
  assert.equal((await login(env, admin + '-invalid')).status, 401);
  assert.equal(await check(env, '__Host-zhundian-pass=example'), false);
  const response = await login(env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('Set-Cookie'), /^__Host-zhundian-owner=[a-f0-9]{64}; Max-Age=14400; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  const cookie = getCookie(response);
  const token = cookie.split('=')[1];
  const body = await response.text();
  for (const value of [admin, sampleIp, token]) {
    assert(!stored().includes(value));
    assert(!body.includes(value));
  }
  assert.equal(await check(env, 'other=1; ' + cookie), true);
  assert.equal(await check(env, cookie + '; ' + cookie), false);
  assert.equal(await check(env, cookie.slice(0, -1)), false);
  const other = getCookie(await login(env));
  assert.notEqual(cookie, other);
  const logout = await logoutOwner(req({ Cookie: cookie }), env);
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(await check(env, cookie), false);
  assert.equal(await check(env, other), true);
  env.PASSCODE_ADMIN_KEY = crypto.randomUUID();
  assert.equal(await check(env, other), false);
});

test('server enforces 4 hours without sliding renewal and a maximum of four sessions', async t => {
  const { env } = environment();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const cookies = [];
  for (let i = 0; i < 5; i++) cookies.push(getCookie(await login(env)));
  assert.equal(await check(env, cookies[0]), false);
  now += 4 * 3600 * 1000 - 1;
  for (const cookie of cookies.slice(1)) assert.equal(await check(env, cookie), true);
  now += 1;
  assert.equal(await check(env, cookies[4]), false);
});

test('failed login lockout uses an isolated per-IP limiter', async t => {
  const { env } = environment();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 4; i++) assert.equal((await login(env, 'wrong')).status, 401);
  const denied = await login(env, 'wrong');
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get('Retry-After'), '600');
  assert.equal((await login(env)).status, 429);
  assert.equal((await login(env, admin, '192.0.2.6')).status, 200);
  now += 600 * 1000;
  assert.equal((await login(env)).status, 200);
});

test('missing key or failing storage denies login, session use, and logout confirmation', async () => {
  const { env } = environment();
  const cookie = getCookie(await login(env));
  for (const bad of [
    { ...env, PASSCODE_ADMIN_KEY: '1234' },
    { ...env, ACCESS_STATE: { idFromName() { throw Error('private details'); } } }
  ]) {
    const loginResponse = await login(bad);
    assert.equal(loginResponse.status, 503);
    assert.equal(loginResponse.headers.get('Set-Cookie'), null);
    assert(!(await loginResponse.text()).includes('private details'));
    assert.equal(await check(bad, cookie), false);
    assert.equal((await logoutOwner(req({ Cookie: cookie }), bad)).status, 503);
  }
});
