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

test('legacy two-day periods are preserved before the weekly transition', async t => {
  let now = Date.parse('2026-12-14T03:59:58Z');
  t.mock.method(Date, 'now', () => now);
  const env = environment();
  const { current, next } = await getCodes(env);
  assert.match(current.code, /^\d{4}$/);
  assert.notEqual(current.code, next.code);
  assert.match(current.validity, /12月13日 12:00.*12月15日 12:00/);
  assert.equal((await post(env, 'admin', null)).status, 401);
  assert.equal((await post(env, 'session', settings)).status, 401);
  assert.equal((await post(env, 'verify', { code: current.code }, { Origin: 'https://example.com' })).status, 403);
  now = Date.parse('2026-12-14T04:00:00Z');
  assert.equal((await getCodes(env)).current.code, current.code);
  now = Date.parse('2026-12-15T03:59:58Z');
  const verify = await post(env, 'verify', { code: current.code });
  assert.equal(verify.status, 200);
  assert.match(verify.headers.get('Set-Cookie'), /Max-Age=2; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const cookie = verify.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await post(env, 'session', settings, { Cookie: cookie + 'a' })).status, 401);
  for (const duration of ['deep', 'tune']) {
    for (const [options, expected] of [[{}, false], [{combat: false}, false], [{combat: true}, true], [{mode: 'flat', combat: true}, false]]) {
      const response = await post(env, 'session', { ...settings, duration, ...options }, { Cookie: cookie });
      const session = await response.json();
      assert.equal(response.status, 200);
      assert.equal(session.config.combat, expected);
      assert.equal(session.plan.filter(segment => segment.phase === 'coarse').length, duration === 'deep' ? 10 : 6);
    }
  }
  now = Date.parse('2026-12-15T04:00:00Z');
  assert.equal((await getCodes(env)).current.code, next.code);
  assert.equal((await post(env, 'session', settings, { Cookie: cookie })).status, 401);
  assert.equal((await post(env, 'verify', { code: current.code })).status, 401);
  assert.equal((await post(env, 'verify', { code: next.code })).headers.get('Set-Cookie').includes('Max-Age=172800'), true);
  now = Date.parse('2026-12-16T04:00:00Z');
  const secondDay = await getCodes(env);
  assert.equal(secondDay.current.code, next.code);
  assert.match(secondDay.current.validity, /12月15日 12:00.*12月17日 12:00/);
  now = Date.parse('2026-12-17T04:00:00Z');
  assert.equal((await getCodes(env)).current.code, secondDay.next.code);
});

test('Dec 27 keeps the existing code and grants through Sunday noon, then rolls weekly', async t => {
  const start = Date.parse('2026-12-27T12:00:00+08:00');
  const day = 86400000;
  const end = start + 7 * day;
  let time = start - 1;
  t.mock.method(Date, 'now', () => time);
  const env = environment();
  const previous = await getCodes(env);
  time = start;
  const { current, next } = await getCodes(env);
  assert.equal(current.code, '2949', 'pre-change code for the test-only secret');
  assert.equal(previous.next.code, current.code);
  assert.match(current.validity, /12月27日 12:00.*1月3日 12:00/);
  assert.match(next.validity, /1月3日 12:00.*1月10日 12:00/);
  assert.notEqual(current.code, next.code);
  const verify = await post(env, 'verify', { code: current.code });
  assert.equal((await verify.json()).expiresAt, end);
  assert.match(verify.headers.get('Set-Cookie'), /Max-Age=604800;/);
  const cookie = verify.headers.get('Set-Cookie').split(';')[0];
  time = start + 2 * day - 1000;
  const renewed = await post(env, 'session', settings, { Cookie: cookie });
  assert.equal(renewed.status, 200);
  assert.ok(renewed.headers.get('Set-Cookie').startsWith(cookie + '; Max-Age=432001;'));
  for (let i = 2; i <= 6; i++) {
    time = start + i * day;
    assert.equal((await getCodes(env)).current.code, current.code);
    const session = await post(env, 'session', settings, { Cookie: cookie });
    assert.equal(session.status, 200);
    assert.equal(session.headers.has('Set-Cookie'), false);
  }
  time = end - 1000;
  assert.equal((await post(env, 'verify', { code: next.code })).status, 401);
  assert.match((await post(env, 'verify', { code: current.code })).headers.get('Set-Cookie'), /Max-Age=1;/);
  time = end;
  assert.deepEqual((await getCodes(env)).current, next);
  assert.equal((await post(env, 'session', settings, { Cookie: cookie })).status, 401);
  assert.equal((await post(env, 'verify', { code: current.code })).status, 401);
  const valid = await post(env, 'verify', { code: next.code });
  assert.equal((await valid.json()).expiresAt, end + 7 * day);
  const following = (await getCodes(env)).next;
  time = end + 7 * day;
  assert.deepEqual((await getCodes(env)).current, following);
});

test('weekly mail skips old rollover dates and retries only until accepted', async t => {
  let time = Date.parse('2026-12-29T04:00:00Z');
  t.mock.method(Date, 'now', () => time);
  let attempts = 0;
  const sent = [];
  const env = environment(async mail => {
    if (++attempts === 1) throw Error('retry');
    sent.push(mail);
  });
  const trigger = () => worker.scheduled({ scheduledTime: time }, env);
  const sunday = Date.parse('2027-01-03T04:00:00Z');
  for (; time < sunday; time += 86400000) await trigger();
  assert.equal(attempts, 0);
  await assert.rejects(trigger());
  time += 600000;
  await trigger();
  time += 1200000;
  await trigger();
  assert.equal(attempts, 2);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].text.includes((await getCodes(env)).current.message));
  for (let i = 1; i < 7; i++) {
    time = sunday + i * 86400000;
    await trigger();
  }
  assert.equal(sent.length, 1);
  time = sunday + 7 * 86400000;
  await trigger();
  assert.equal(sent.length, 2);
  assert.ok(sent[1].text.includes((await getCodes(env)).current.message));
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
  await worker.scheduled({ scheduledTime: time }, env);
  assert.equal(attempts, 0, 'the extension day does not send');
  time = Date.parse('2026-12-15T04:00:00Z');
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
  time = Date.parse('2026-12-16T04:00:00Z');
  await worker.scheduled({ scheduledTime: time }, env);
  assert.equal(attempts, 2, 'the second day of a period does not send');
  time = Date.parse('2026-12-17T04:00:00Z');
  await worker.scheduled({ scheduledTime: time }, env);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].text.includes((await getCodes(env)).current.message));
});
