import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { AccessState } from './worker.mjs';

const site = 'https://wa.laiborui.top';
const secret = 'test-only-secret-012345678901234567890';
const admin = 'test-only-admin-012345678901234567890';
const settings = { dpi: 800, mode: 'fps', sound: true, duration: 'deep', originalSens: .340 };

function environment(send = async () => {}) {
  const instances = new Map();
  const env = {
    PASSCODE_SECRET: secret, PASSCODE_ADMIN_KEY: admin,
    PASSCODE_EMAIL_TO: 'test@example.com', PASSCODE_EMAIL_FROM: 'test@example.net',
    EMAIL: { send },
    ACCESS_STATE: {
      idFromName: name => name,
      get(id) {
        if (!instances.has(id)) {
          const entries = new Map();
          const storage = {
            get: key => entries.get(key),
            put: (key, value) => entries.set(key, value),
            delete: key => entries.delete(key),
            setAlarm() {},
            transaction: fn => fn(storage)
          };
          instances.set(id, new AccessState({ storage, blockConcurrencyWhile: fn => fn() }, env));
        }
        return { fetch: (url, init) => instances.get(id).fetch(new Request(url, init)) };
      }
    }
  };
  return env;
}
function post(env, action, data, headers = {}) {
  return worker.fetch(new Request(site + '/api/access/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  }), env);
}
function getCodes(env) {
  return post(env, 'admin', null, { Authorization: 'Bearer ' + admin }).then(response => {
    assert.equal(response.status, 200);
    return response.json();
  });
}

test('noon rollover, session authorization and private management', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-14T03:59:58Z'));
  const env = environment();
  const { current, next } = await getCodes(env);
  assert.match(current.code, /^\d{4}$/);
  assert.notEqual(current.code, next.code);
  assert.match(current.validity, /12月13日 12:00.*12月14日 12:00/);
  assert.equal((await post(env, 'admin', null)).status, 401);
  assert.equal((await post(env, 'session', settings)).status, 401);
  assert.equal((await post(env, 'verify', { code: current.code }, { Origin: 'https://example.com' })).status, 403);
  const verify = await post(env, 'verify', { code: current.code });
  assert.equal(verify.status, 200);
  assert.match(verify.headers.get('Set-Cookie'), /Max-Age=2; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const cookie = verify.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await post(env, 'session', settings, { Cookie: cookie + 'a' })).status, 401);
  for (const duration of ['deep', 'tune']) {
    const response = await post(env, 'session', { ...settings, duration }, { Cookie: cookie });
    const session = await response.json();
    assert.equal(response.status, 200);
    assert.equal(session.plan.filter(segment => segment.phase === 'coarse').length, duration === 'deep' ? 10 : 6);
  }
  t.mock.restoreAll();
  t.mock.method(Date, 'now', () => Date.parse('2026-12-14T04:00:00Z'));
  assert.equal((await getCodes(env)).current.code, next.code);
  assert.equal((await post(env, 'session', settings, { Cookie: cookie })).status, 401);
  assert.equal((await post(env, 'verify', { code: current.code })).status, 401);
  assert.equal((await post(env, 'verify', { code: next.code })).status, 200);
});

test('fifth failed attempt blocks verification for ten minutes', async t => {
  let time = Date.parse('2026-12-14T05:00:00Z');
  t.mock.method(Date, 'now', () => time);
  const env = environment();
  const { current } = await getCodes(env);
  const wrong = current.code === '0000' ? '0001' : '0000';
  for (let count = 0; count < 4; count++) {
    assert.equal((await post(env, 'verify', { code: wrong })).status, 401);
  }
  const blocked = await post(env, 'verify', { code: wrong });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('Retry-After'), '600');
  assert.equal((await post(env, 'verify', { code: current.code })).status, 429);
  time += 10 * 60 * 1000;
  assert.equal((await post(env, 'verify', { code: current.code })).status, 200);
});

test('mail retries failed send and skips further sends after acceptance', async t => {
  let time = Date.parse('2026-12-14T04:00:00Z');
  t.mock.method(Date, 'now', () => time);
  const sent = [];
  let attempts = 0;
  const env = environment(async message => {
    if (++attempts === 1) throw Error('temporary mail service failure');
    sent.push(message);
  });
  await assert.rejects(worker.scheduled({ scheduledTime: time }, env));
  const { current } = await getCodes(env);
  time += 10 * 60 * 1000;
  await worker.scheduled({ scheduledTime: time }, env);
  time += 20 * 60 * 1000;
  await worker.scheduled({ scheduledTime: time }, env);
  assert.equal(attempts, 2);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, env.PASSCODE_EMAIL_TO);
  assert.ok(sent[0].text.includes(current.message));
});
