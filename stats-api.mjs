import { FAILURE_REASONS, StatsStore } from './stats-store.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const EVENTS = ['visit', 'pulse', 'start', 'resume', 'pause', 'leave', 'finish', 'error'];
const PROBLEMS = ['load','auth','capture','storage','lag'];
const DAY = 86400000;
const dayOf = t => Math.floor((t + 8*3600000) / DAY);
const daysBefore = t => new Date((dayOf(t)-29)*DAY).toISOString().slice(0,10);

export async function ticketFor(session, secret, sign) {
  const { duration, combat, dpi } = session.config;
  const day = dayOf(Date.now());
  const binding = [day, session.id, duration, combat ? 'combat' : 'classic', dpi].join(':');
  return day + '.' + await sign(secret, 'stats-session:' + binding);
}

// Construct the record explicitly. Payloads cannot set a date or write raw event details.
export async function cleanEvent(raw, secret, sign, matches) {
  if (!raw || !EVENTS.includes(raw.event) || typeof raw.visit !== 'string' || !UUID.test(raw.visit)) return null;
  const browser = ['chrome','edge','firefox','safari'].includes(raw.browser) ? raw.browser : 'other';
  const data = { event:raw.event, browser, visit:(await sign(secret, 'stats-visit:' + raw.visit)).slice(0,32) };
  if (raw.event === 'error') {
    if (!PROBLEMS.includes(raw.error)) return null;
    data.error = raw.error;
    if (FAILURE_REASONS[data.error]?.includes(raw.reason)) data.reason = raw.reason;
    return data;
  }
  if (raw.event === 'visit' || (raw.event === 'pulse' && !raw.run)) return data;
  const {run, phase, duration, look, dpi, ticket, elapsed, eligible, sens} = raw;
  if (typeof run !== 'string' || !UUID.test(run) || !['coarse','fine','validation','other'].includes(phase)
    || !['deep','tune'].includes(duration) || !['combat','classic'].includes(look)
    || !Number.isInteger(dpi) || dpi < 100 || dpi > 32000
    || typeof ticket !== 'string' || !/^\d{5}\.[a-f0-9]{64}$/.test(ticket)) return null;
  const [day, mac] = ticket.split('.');
  const age = dayOf(Date.now()) - Number(day);
  if (age < 0 || age >= 30) return null;
  const expected = await sign(secret, 'stats-session:' + [day,run,duration,look,dpi].join(':'));
  if (!matches(mac, expected)) return null;
  Object.assign(data, {phase, duration, look, dpi, run:(await sign(secret, 'stats-run:' + run)).slice(0,32)});
  if (raw.event === 'finish') {
    if (typeof eligible !== 'boolean' || !Number.isInteger(elapsed) || elapsed < 0 || elapsed > 1440) return null;
    Object.assign(data, {eligible, elapsed});
    if (eligible && Number.isFinite(sens) && sens >= 0.001 && sens <= 10) data.sens = Math.round(sens*1000)/1000;
  }
  return data;
}

const respond = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export function statsRequest(env, path, body) {
  const store = env.ACCESS_STATE.get(env.ACCESS_STATE.idFromName('private-stats:v1'));
  return store.fetch('https://internal/stats/'+path,{method:'POST',body:JSON.stringify(body)});
}

// Optional owner-only, dated Cloudflare snapshot. Never infer missing days or mix
// Worker requests with visits, or forward unrecognized configuration fields.
function workerHistory(env, now) {
  try {
    const source = JSON.parse(env.ADMIN_WORKER_HISTORY || 'null');
    const {asOf, daily} = source;
    if (!Number.isSafeInteger(asOf) || !Array.isArray(daily)) return null;
    const first = daysBefore(now);
    const rows = daily.filter(r => /^\d{4}-\d\d-\d\d$/.test(r.date) && r.date >= first &&
      Number.isSafeInteger(r.requests) && Number.isSafeInteger(r.errors)).slice(-30)
      .map(({date,requests,errors}) => ({date,requests,errors}));
    return rows.length ? {asOf, daily:rows} : null;
  } catch { return null; }
}

export async function handleStatsState(request, instance) {
  const path = new URL(request.url).pathname;
  const payload = await request.json();
  const now = Date.now();
  const storage = instance.state.storage;
  if (path === '/stats/record') {
    // The transient budget key expires each minute. No IP addresses go to SQLite.
    const minute = Math.floor(now / 60000);
    if (instance.minute !== minute) {
      instance.minute = minute;
      instance.budgets = new Map();
    }
    const {bucket, data} = payload;
    const budget = (instance.budgets.get(bucket) || 0) + 1;
    if (budget > 120 || instance.budgets.size > 30000) return respond({ok:false},429);
    instance.budgets.set(bucket,budget);
    try {
      instance.stats ??= new StatsStore(storage.sql);
      storage.transactionSync(()=>instance.stats.record(data,now));
      return new Response(null,{status:204});
    } catch {
      instance.stats = null;
      return respond({ok:false},503);
    }
  }
  if (path !== '/stats/snapshot') return respond({ok:false},404);
  try {
    instance.stats ??= new StatsStore(storage.sql);
    const stats = storage.transactionSync(()=>instance.stats.snapshot(payload.days,payload.offset,now));
    return respond({...stats, now, history:workerHistory(instance.env, now)});
  } catch {
    instance.stats = null;
    return respond({error:'暂时无法读取统计。'},503);
  }
}
