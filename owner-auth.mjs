const COOKIE = '__Host-zhundian-owner';
const TTL_SECONDS = 4 * 60 * 60;
const MAX_SESSIONS = 4;
const SESSION_STORE = 'admin:owner-sessions:v1';
const encoder = new TextEncoder();

function reply(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function unavailable() {
  return reply({ error: '管理服务暂不可用，请稍后重试。' }, 503);
}

function cookie(value, seconds) {
  return { 'Set-Cookie': COOKIE + '=' + value + '; Max-Age=' + seconds + '; Path=/; Secure; HttpOnly; SameSite=Strict' };
}

function readSession(request) {
  const entries = (request.headers.get('Cookie') || '').split(/;\s*/).filter(x => x.startsWith(COOKIE + '='));
  const value = entries.length === 1 ? entries[0].slice(COOKIE.length + 1) : '';
  return /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}

function ownerKey(env) {
  const secret = env.PASSCODE_ADMIN_KEY;
  if (typeof secret !== 'string' || secret.length < 32) throw Error('Missing admin key');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function hash(key, purpose, value) {
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(purpose + ':' + value)));
}

function internal(env, bucket, path, body) {
  return env.ACCESS_STATE.get(env.ACCESS_STATE.idFromName(bucket)).fetch('https://internal/' + path, {
    method: 'POST', body: JSON.stringify(body)
  });
}

// An opaque random token stays in the browser. Even the private object never
// receives that token. Rotating the admin key invalidates existing cookies.
async function sessionOp(env, key, action, token) {
  const digest = await hash(key, 'owner-session', token);
  const response = await internal(env, SESSION_STORE, 'owner/' + action, { digest });
  if (!response.ok) throw Error('Session service unavailable');
  return response.json();
}

// Worker checks POST and exact same-origin Origin before login and logout.
export async function loginOwner(request, env) {
  try {
    const key = await ownerKey(env);
    const auth = request.headers.get('Authorization') || '';
    // WebCrypto verifies the comparison without a prefix-dependent string check.
    const expected = await crypto.subtle.sign('HMAC', key, encoder.encode('login:Bearer ' + env.PASSCODE_ADMIN_KEY));
    const valid = await crypto.subtle.verify('HMAC', key, expected, encoder.encode('login:' + auth));
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const bucket = 'admin:attempts:' + await hash(key, 'owner-attempt', ip);
    const limit = await internal(env, bucket, 'attempt', { valid });
    if (limit.status === 429) {
      return reply({ error: '尝试次数过多，请稍后再试。' }, 429, { 'Retry-After': limit.headers.get('Retry-After') || '600' });
    }
    if (!limit.ok || (await limit.json()).ok !== true) return unavailable();
    if (!valid) return reply({ error: '管理密钥无效。' }, 401);

    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const result = await sessionOp(env, key, 'create', token);
    if (result.ok !== true || !(result.expiresAt > Date.now())) return unavailable();
    return reply(result, 200, cookie(token, TTL_SECONDS));
  } catch {
    return unavailable();
  }
}

export async function isOwner(request, env) {
  const token = readSession(request);
  if (!token) return false;
  try {
    const result = await sessionOp(env, await ownerKey(env), 'check', token);
    return result.ok === true;
  } catch {
    return false;
  }
}

export async function logoutOwner(request, env) {
  try {
    const token = readSession(request);
    if (token && (await sessionOp(env, await ownerKey(env), 'revoke', token)).ok !== true) return unavailable();
    return reply({ ok: true }, 200, cookie('', 0));
  } catch {
    return unavailable();
  }
}

// Only reachable through the private ACCESS_STATE binding. Keep one small
// record, pruning expired entries on writes, never extending expiry on reads.
export async function handleOwnerState(request, state) {
  const path = new URL(request.url).pathname;
  if (request.method !== 'POST' || !['/owner/create', '/owner/check', '/owner/revoke'].includes(path)) {
    return reply({ error: '请求无效。' }, 403);
  }
  try {
    const { digest } = await request.json();
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return reply({ error: '请求无效。' }, 400);
    const storage = state.storage;
    if (path === '/owner/check') {
      const sessions = await storage.get('sessions') || [];
      return reply({ ok: sessions.some(s => s.digest === digest && s.expiresAt > Date.now()) });
    }
    const result = await storage.transaction(async tx => {
      const stored = await tx.get('sessions') || [];
      const now = Date.now();
      const sessions = stored.filter(s => s.expiresAt > now && s.digest !== digest);
      if (path === '/owner/create') {
        const expiresAt = now + TTL_SECONDS * 1000;
        sessions.push({ digest, expiresAt });
        await tx.put('sessions', sessions.slice(-MAX_SESSIONS));
        return { ok: true, expiresAt };
      }
      if (sessions.length) await tx.put('sessions', sessions);
      else await tx.delete('sessions');
      return { ok: true };
    });
    return reply(result);
  } catch {
    return unavailable();
  }
}
