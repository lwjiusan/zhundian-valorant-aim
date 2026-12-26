import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { StatsStore } from './stats-store.mjs';

const noon = Date.parse('2026-12-31T12:00:00+08:00');
const minute = 60000, day = 1440 * minute;
const config = { visit: 'v1', browser: 'chrome', run: 's1', look: 'combat', duration: 'deep', dpi: 800, phase: 'coarse' };

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let queries = 0;
  const sql = {
    exec(query, ...args) {
      queries++;
      const rows = db.prepare(query).all(...args);
      return { toArray: () => rows };
    }
  };
  let store = new StatsStore(sql);
  return {
    db,
    get queries() { return queries; },
    count(table) { return db.prepare('SELECT count(*) AS total FROM ' + table).get().total; },
    restart() { store = new StatsStore(sql); },
    record(event, offset = 0, values = {}) {
      store.record({ ...config, event, ...values }, noon + offset);
    },
    view(offset = 0, days = 1, skip = 0) { return store.snapshot(days, skip, noon + offset); }
  };
}

test('a new dashboard has no fictitious history, not even a collection start', t => {
  const s = setup(t);
  const blank = s.view(0, 30);
  assert.equal(blank.daily.length, 30);
  assert.equal(blank.daily[0].date, '2026-12-02');
  assert.equal(blank.daily[29].date, '2026-12-31');
  assert.equal(blank.since, null);
  assert.equal(blank.errorDetails.since, null);
  assert.equal(blank.totalFinished, 0);
  assert(blank.daily.every(row => row.visits === 0));
  s.record('visit', 700);
  assert.equal(s.view(800).since, noon + 700);
});

test('duplicate visits, segment changes, repeated requests and save/resume deduplicate', t => {
  const s = setup(t);
  s.record('visit');
  s.record('visit');
  s.record('start');
  s.record('start');
  s.record('pause');
  assert.equal(s.view().live.playing, 0);
  s.record('resume', minute, { phase: 'fine' });
  s.record('visit', minute, { run: undefined });
  s.record('pulse', minute, { run: undefined });
  const a = s.view(minute);
  assert.equal(a.live.online, 1);
  assert.equal(a.live.playing, 1);
  assert.equal(a.live.fine, 1);
  s.record('leave', 2 * minute, { phase: 'fine' });
  s.record('resume', 3 * minute, { phase: 'validation' });
  s.record('finish', 4 * minute, { eligible: true, sens: 0.345, elapsed: 1320 });
  s.restart();
  s.record('finish', 4 * minute, { eligible: false });
  s.record('resume', 4 * minute);
  s.record('start', 5 * minute, { run: 's2', look: 'classic', duration: 'tune', dpi: 1200 });
  s.record('finish', 6 * minute, { run: 's2', eligible: false, sens: 0.345, elapsed: 1080 });
  const v = s.view(6 * minute);
  assert.deepEqual(v.totals, { visits: 1, startedVisits: 1, starts: 2, finished: 2, completedStarts: 2, unreliable: 1, avgSeconds: 1200 });
  assert.deepEqual(v.breakdown.look, { classic: 1, combat: 1 });
  assert.deepEqual(v.breakdown.duration, { tune: 1, deep: 1 });
  assert.equal(v.breakdown.dpi[800], 1);
  assert.equal(v.breakdown.dpi['其他'], 1);
  assert.equal(v.breakdown.sens['0.300–0.399'], 1);
  assert.equal(v.breakdown.browser.chrome, 1);
  assert.equal(v.totalFinished, 2);
  assert.equal(v.live.playing, 0);
});

test('Shanghai rollover attributes outcomes to finish date and conversion to start date', t => {
  const s = setup(t);
  const midnight = 720 * minute;
  s.record('resume', midnight - 10);
  s.record('finish', midnight, { eligible: true, sens: 0.10 });
  s.record('resume', midnight + 10, { run: 's2' });
  const yesterday = s.view(midnight + 20, 1, 1);
  const today = s.view(midnight + 20);
  assert.deepEqual(yesterday.daily, [{ date: '2026-12-31', visits: 1, starts: 1, finished: 0, completedStarts: 1, unreliable: 0 }]);
  assert.deepEqual(today.daily, [{ date: '2027-01-01', visits: 1, starts: 1, finished: 1, completedStarts: 0, unreliable: 0 }]);
  assert.equal(today.breakdown.sens['0.100–0.199'], 1);
  assert.equal(s.view(midnight + 20, 7).totals.startedVisits, 2);
  assert.equal(s.view(midnight + 20, 7).totals.completedStarts, 1);
});

test('heartbeats stay in memory, live activity expires, inactive estimates recover on resume', t => {
  const s = setup(t);
  s.record('start');
  s.record('start', 0, { run: 's2', visit: 'v2', phase: 'fine', look: 'classic' });
  const before = s.queries;
  for (let i = 1; i <= 35; i++) s.record('pulse', i * minute);
  assert.equal(s.queries, before);
  const active = s.view(35 * minute);
  assert.equal(active.live.online, 1);
  assert.equal(active.live.combat, 1);
  assert.equal(active.breakdown.drop.fine, 1);
  assert.equal(active.breakdown.drop.coarse, 0);
  assert.equal(s.view(37 * minute + 1).live.playing, 0);
  assert.equal(s.view(65 * minute).breakdown.drop.coarse, 0);
  assert.equal(s.view(65 * minute + 1).breakdown.drop.coarse, 1);
  s.record('resume', 66 * minute, { phase: 'validation' });
  s.restart();
  assert.equal(s.view(66 * minute).breakdown.drop.validation, 0);
  assert.equal(s.view(97 * minute).breakdown.drop.validation, 1);
  s.record('finish', 98 * minute, { eligible: false });
  assert.equal(s.view(98 * minute).breakdown.drop.validation, 0);
  assert.equal(s.view(98 * minute).totals.starts, 2);
});

test('count error events by category and browser without creating sessions', t => {
  const s = setup(t);
  for (const error of ['auth', 'load', 'lag', 'capture', 'storage', 'load']) {
    s.record('error', 0, { run: undefined, error, browser: error === 'load' ? 'edge' : 'chrome' });
  }
  const v = s.view();
  assert.deepEqual(v.errors, { auth: 1, load: 2, lag: 1, capture: 1, storage: 1 });
  assert.equal(v.errorsByBrowser.edge, 2);
  assert.equal(v.errorsByBrowser.chrome, 4);
  assert.equal(v.totals.starts, 0);
  assert.deepEqual(v.errorDetails.affected, {load:1, auth:1, either:1});
  assert.deepEqual(v.errorDetails.covered, {load:2, auth:1});
  assert.equal(Object.values(v.errorDetails.reasons).reduce((a,b)=>a+b), 0);
});

test('daily failure deduplication survives restarts and resets at Shanghai midnight', t => {
  const s = setup(t);
  s.record('visit');
  s.record('error', 10, {error:'load', reason:'load_webgl'});
  s.restart();
  s.record('error', 20, {error:'load', reason:'load_webgl'});
  s.record('error', 30, {error:'load', reason:'load_timeout'});
  s.record('error', 40, {error:'auth', reason:'auth_network'});
  s.record('error', 50, {visit:'v2', error:'auth', reason:'auth_response'});
  const first = s.view(60);
  assert.equal(first.errorDetails.since, noon);
  assert.deepEqual(first.errorDetails.affected, {load:1, auth:2, either:2});
  assert.deepEqual(first.errorDetails.covered, {load:3, auth:2});
  assert.equal(first.errorDetails.reasons.load_webgl, 2);
  assert.equal(first.errorDetails.reasons.load_timeout, 1);
  assert.equal(first.errorDetails.reasons.auth_network, 1);
  assert.equal(first.errorDetails.reasons.auth_response, 1);
  assert.equal(s.count('stats_affected'), 2);
  const midnight = 720 * minute;
  assert.deepEqual(s.view(midnight,1,1).errorDetails, first.errorDetails);
  assert.equal(s.count('stats_affected'), 0);
  s.record('error', midnight, {error:'load', reason:'load_module'});
  assert.deepEqual(s.view(midnight).errorDetails.affected, {load:1, auth:0, either:1});
  const week = s.view(midnight,7).errorDetails;
  assert.deepEqual(week.affected, {load:2, auth:2, either:3});
  assert.equal(week.reasons.load_module, 1);
  assert.equal(s.view(31 * day,30).errorDetails.affected.either, 0);
});

test('pre-upgrade daily counters remain usable without inferring any affected visits or causes', t => {
  const s = setup(t);
  s.record('visit');
  s.record('error', 0, {error:'load'});
  const legacy = JSON.parse(s.db.prepare('SELECT counts FROM stats_days').get().counts);
  delete legacy.details;
  s.db.prepare('UPDATE stats_days SET counts=?').run(JSON.stringify(legacy));
  s.db.exec('DROP TABLE stats_affected; DROP TABLE stats_detail_start');
  s.restart();
  const before = s.view(minute);
  assert.equal(before.errorDetails.since, null);
  assert.equal(before.errors.load, 1);
  assert.equal(before.errorDetails.affected.load, 0);
  assert.equal(before.errorDetails.covered.load, 0);
  s.record('error', 2 * minute, {error:'load', reason:'load_image'});
  const updated = s.view(3 * minute);
  assert.equal(updated.since, noon);
  assert.equal(updated.errorDetails.since, noon + 2 * minute);
  assert.equal(updated.totals.visits, 1);
  assert.equal(updated.errors.load, 2);
  assert.equal(updated.errorDetails.covered.load, 1);
  assert.equal(updated.errorDetails.affected.load, 1);
  assert.equal(updated.errorDetails.reasons.load_image, 1);
});

test('daily retention expires temporary IDs, lifetime completions and start time persist', t => {
  const s = setup(t);
  s.record('start');
  s.record('finish', minute, { eligible: true, sens: 0.5 });
  s.restart();
  assert.equal(s.view(29 * day, 30).totals.finished, 1);
  assert.equal(s.count('stats_visits'), 0);
  assert.equal(s.count('stats_runs'), 1);
  const v = s.view(30 * day, 30);
  assert.equal(s.count('stats_days'), 0);
  assert.equal(s.count('stats_runs'), 0);
  assert.equal(v.totals.finished, 0);
  assert.equal(v.since, noon);
  assert.equal(v.totalFinished, 1);
});
