import protocol from './dist/protocol.js';
import { handleOwnerState, isOwner, loginOwner, logoutOwner } from './owner-auth.mjs';
import { cleanEvent, handleStatsState, statsRequest, ticketFor } from './stats-api.mjs';
import { adminPage } from './admin-page.mjs';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const NOON_UTC = 4 * HOUR;
const TWO_DAYS = 2 * DAY;
const WEEK = 7 * DAY;
const TWO_DAY_START = Date.UTC(2026, 11, 15) + NOON_UTC;
const TWO_DAY_NUMBER = Math.floor((TWO_DAY_START - NOON_UTC) / DAY) - 1;
// Extend the Dec 27 period in place, keeping its code, browser grants and mail deduplication key.
const WEEKLY_START = Date.UTC(2026, 11, 27) + NOON_UTC;
const WEEKLY_NUMBER = TWO_DAY_NUMBER + (WEEKLY_START - TWO_DAY_START) / TWO_DAYS;
const LOCK_MS = 10 * 60 * 1000;
const COOKIE = '__Host-zhundian-pass';
const encoder = new TextEncoder();

function periodAt(now) {
  const weekly = now >= WEEKLY_START;
  const duration = weekly ? WEEK : TWO_DAYS;
  const epoch = weekly ? WEEKLY_START : TWO_DAY_START;
  const offset = Math.floor((now - epoch) / duration);
  const start = epoch + offset * duration;
  return { number: (weekly ? WEEKLY_NUMBER : TWO_DAY_NUMBER) + offset, start, end: start + duration };
}

async function sign(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function matches(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function passcode(secret, period) {
  // Alternate the last digit's parity so two consecutive periods cannot share a code.
  const hash = await sign(secret, 'passcode:' + period.number);
  const value = (Number.parseInt(hash.slice(0, 12), 16) % 5000) * 2 + (period.number & 1);
  return String(value).padStart(4, '0');
}

function json(value, status = 200, headers = {}) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) return null;
  try {
    if (!request.body) return null;
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let length = 0;
    let text = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      length += value.byteLength;
      if (length > 4096) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}

function localDate(time) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric'
  }).format(time);
}

async function codeDetails(secret, period) {
  const code = await passcode(secret, period);
  const validity = localDate(period.start) + ' 12:00 至 ' + localDate(period.end) + ' 12:00（北京时间）';
  const message = [
    '🎯 准点｜免费测试口令',
    '本期口令 ' + code,
    '有效期 ' + validity,
    '准点 https://wa.laiborui.top/',
    '验证一次即可在本期内不限次数开测。'
  ].join('\n');
  return { code, validity, message };
}

function grantCookie(token, maxAge) {
  return { 'Set-Cookie': COOKIE + '=' + token + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Strict' };
}

async function verifyCode(request, env) {
  const data = await readJson(request);
  if (typeof data?.code !== 'string' || !/^[0-9]{4}$/.test(data.code)) {
    return json({ error: '请输入四位数字。' }, 400);
  }

  const now = Date.now();
  const period = periodAt(now);
  const valid = matches(data.code, await passcode(env.PASSCODE_SECRET, period));
  const address = request.headers.get('CF-Connecting-IP') || 'local';
  const bucket = await sign(env.PASSCODE_SECRET, 'attempts:' + address);
  const limiter = env.ACCESS_STATE.get(env.ACCESS_STATE.idFromName(bucket));
  const limit = await limiter.fetch('https://internal/attempt', {
    method: 'POST', body: JSON.stringify({ valid })
  });
  if (limit.status === 429) return limit;
  if (!limit.ok) return json({ error: '暂时无法验证，请稍后试一次。' }, 503);
  if (!valid || periodAt(Date.now()).number !== period.number) {
    return json({ error: '口令无效，请确认是否为本期口令。' }, 401);
  }

  const grant = period.number + '.' + crypto.randomUUID();
  const token = grant + '.' + await sign(env.PASSCODE_SECRET, 'session:' + grant);
  const maxAge = Math.floor((period.end - Date.now()) / 1000);
  if (maxAge <= 0) return json({ error: '口令正在换期，请输入新一期口令。' }, 401);
  return json({ expiresAt: period.end }, 200, grantCookie(token, maxAge));
}

async function createSession(request, env) {
  const period = periodAt(Date.now());
  const cookie = (request.headers.get('Cookie') || '').split(/;\s*/)
    .find(value => value.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
  const [number, nonce, mac] = cookie.split('.');
  if (number !== String(period.number) || !/^[0-9a-f-]{36}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(mac)) {
    return json({ error: '请输入本期口令。' }, 401);
  }
  const expected = await sign(env.PASSCODE_SECRET, 'session:' + number + '.' + nonce);
  if (!matches(mac, expected) || periodAt(Date.now()).number !== period.number) {
    return json({ error: '请输入本期口令。' }, 401);
  }

  const input = await readJson(request);
  if (!input || !['deep', 'tune'].includes(input.duration) || !['fps', 'flat'].includes(input.mode)
    || !Number.isInteger(input.dpi) || input.dpi < 100 || input.dpi > 32000) {
    return json({ error: '请检查测试设置。' }, 400);
  }
  if (input.duration === 'tune') {
    try {
      protocol.tuneSettings(input.originalSens);
    } catch (error) {
      return json({ error: error.message }, 400);
    }
  }
  const config = {
    duration: input.duration, mode: input.mode, dpi: input.dpi, sound: Boolean(input.sound),
    combat: input.mode === 'fps' && input.combat === true,
    cal: input.cal ?? null, originalSens: input.originalSens,
    crosshairCode: typeof input.crosshairCode === 'string' ? input.crosshairCode : undefined
  };
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const session = protocol.create(config, seed, crypto.randomUUID(), new Date().toISOString());
  // A measurement failure must not block a player from starting a test.
  try { session.statsTicket = await ticketFor(session,env.PASSCODE_SECRET,sign); } catch {}
  // Refresh still-valid two-day cookies on the first session before their original expiry.
  const now = Date.now();
  if (period.start === WEEKLY_START && now < WEEKLY_START + TWO_DAYS) {
    const token = [number, nonce, mac].join('.');
    return json(session, 200, grantCookie(token, Math.floor((period.end - now) / 1000)));
  }
  return json(session);
}

async function getAdminCodes(request, env) {
  const key = env.PASSCODE_ADMIN_KEY;
  if (typeof key !== 'string' || key.length < 32) return json({ error: '管理员访问尚未配置。' }, 503);
  const auth = request.headers.get('Authorization') || '';
  if (!matches(auth, 'Bearer ' + key)) return json({ error: '管理密钥无效。' }, 401);

  const now = Date.now();
  const period = periodAt(now);
  const [current, next] = await Promise.all([
    codeDetails(env.PASSCODE_SECRET, period),
    codeDetails(env.PASSCODE_SECRET, periodAt(period.end))
  ]);
  return json({ current, next });
}

export class AccessState {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/owner/')) return handleOwnerState(request,this.state);
    if (path.startsWith('/stats/')) return handleStatsState(request,this);
    if (path === '/notify') {
      const { time } = await request.json();
      return this.state.blockConcurrencyWhile(() => this.notify(time));
    }

    const { valid } = await request.json();
    const storage = this.state.storage;
    const now = Date.now();
    const wait = await storage.transaction(async transaction => {
      const previous = await transaction.get('attempts');
      if (previous?.blockedUntil > now) return previous.blockedUntil - now;
      if (valid) {
        await transaction.delete('attempts');
        return 0;
      }
      const failures = previous?.windowEnd > now ? previous.failures + 1 : 1;
      const blockedUntil = failures >= 5 ? now + LOCK_MS : 0;
      const windowEnd = failures === 1 ? now + LOCK_MS : previous.windowEnd;
      await transaction.put('attempts', { failures, blockedUntil, windowEnd });
      await transaction.setAlarm(Math.max(windowEnd, blockedUntil));
      return blockedUntil ? LOCK_MS : 0;
    });
    return wait ? json({ error: '尝试次数过多，请稍后再试。' }, 429, {
      'Retry-After': String(Math.ceil(wait / 1000))
    }) : json({ ok: true });
  }

  async alarm() {
    const storage = this.state.storage;
    await storage.transaction(async transaction => {
      const entry = await transaction.get('attempts');
      if (!entry) return;
      const expires = Math.max(entry.windowEnd, entry.blockedUntil);
      if (expires > Date.now()) await transaction.setAlarm(expires);
      else await transaction.delete('attempts');
    });
  }

  async notify(time) {
    const { state, env } = this;
    const period = periodAt(time);
    if (periodAt(Date.now()).number !== period.number) return json({ skipped: true });
    if (await state.storage.get('sentPeriod') === period.number) return json({ skipped: true });
    if (!env.PASSCODE_EMAIL_FROM || !env.PASSCODE_EMAIL_TO || !env.EMAIL || !(env.PASSCODE_SECRET?.length >= 32)) {
      return json({ error: 'Email is not configured.' }, 503);
    }

    const details = await codeDetails(env.PASSCODE_SECRET, period);
    try {
      await env.EMAIL.send({
        from: env.PASSCODE_EMAIL_FROM,
        to: env.PASSCODE_EMAIL_TO,
        subject: '准点｜' + localDate(period.start) + '口令',
        text: '你可以复制下方消息到抖音粉丝群。\n\n' + details.message
      });
      await state.storage.put('sentPeriod', period.number);
      return json({ sent: true });
    } catch {
      return json({ error: 'Email delivery request failed.' }, 502);
    }
  }
}

async function adminRoute(request, env, url) {
  const {pathname} = url;
  const onDevice = ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  if (!onDevice && url.protocol !== 'https:') return json({error:'请使用 HTTPS 访问。'},403);
  const preview = onDevice && env.LOCAL_STATS_PREVIEW === '1';
  if (pathname === '/admin' || pathname === '/admin/') {
    if (request.method !== 'GET') return json({error:'请求方式无效。'},405);
    return adminPage(await isOwner(request,env),preview);
  }
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return json({error:'请求来源无效。'},403);
  if (pathname === '/api/admin/report' && request.method === 'GET') {
    if (!await isOwner(request,env)) return json({error:'请重新登录。'},401);
    const period = url.searchParams.get('period') || 'today';
    if (!['today','yesterday','7','30'].includes(period)) return json({error:'日期范围无效。'},400);
    return statsRequest(env,'snapshot',{days:Number(period) || 1,offset:period === 'yesterday' ? 1 : 0});
  }
  if (request.method !== 'POST' || origin !== url.origin) return json({error:'请求来源或方式无效。'},403);
  if (pathname === '/api/admin/login') return loginOwner(request,env);
  if (pathname === '/api/admin/logout') return logoutOwner(request,env);
  return json({error:'未找到接口。'},404);
}

async function receiveStats(request,env,url) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return json({ok:false},403);
  if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') return new Response(null,{status:204});
  if (!(env.PASSCODE_SECRET?.length >= 32)) return json({ok:false},503);
  const data = await cleanEvent(await readJson(request), env.PASSCODE_SECRET, sign, matches);
  if (!data) return json({ok:false},400);
  const bucket = await sign(env.PASSCODE_SECRET, 'stats-limit:' + Math.floor(Date.now()/60000) + ':' +
    (request.headers.get('CF-Connecting-IP') || 'local'));
  return statsRequest(env,'record',{data,bucket:bucket.slice(0,24)});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname.startsWith('/api/admin/')) {
        return await adminRoute(request,env,url);
      }
      if (url.pathname === '/api/stats/event') return await receiveStats(request,env,url);
    } catch {
      return json({error:'统计服务暂不可用。'},503);
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!['/api/access/verify', '/api/access/session', '/api/access/admin'].includes(url.pathname)) {
      return json({ error: '未找到接口。' }, 404);
    }
    const origin = request.headers.get('Origin');
    if (request.method !== 'POST' || (origin && origin !== url.origin)) {
      return json({ error: '请求方式无效。' }, 403);
    }
    if (!(env.PASSCODE_SECRET?.length >= 32)) {
      return json({ error: '测试验证服务暂不可用。' }, 503);
    }
    if (url.pathname === '/api/access/admin') return getAdminCodes(request, env);
    if (url.pathname === '/api/access/verify') return verifyCode(request, env);
    return createSession(request, env);
  },

  async scheduled(event, env) {
    const { start } = periodAt(event.scheduledTime);
    // Ignore off-day triggers, including callbacks from the previous schedule.
    if (start < TWO_DAY_START || event.scheduledTime >= start + HOUR) return;
    const notifier = env.ACCESS_STATE.get(env.ACCESS_STATE.idFromName('daily-email'));
    const result = await notifier.fetch('https://internal/notify', {
      method: 'POST', body: JSON.stringify({ time: event.scheduledTime })
    });
    if (!result.ok) throw Error('准点口令邮件发送未成功，HTTP ' + result.status);
  }
};
