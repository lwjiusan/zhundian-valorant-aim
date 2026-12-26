// One SQLite-backed Durable Object, with calls serialized by transactionSync.
// Input IDs are opaque, short-lived IDs. Only daily counters leave this store.
const DAY = 86400000;
const ONLINE = 120000;
const IDLE = 30 * 60000;
const dayOf = now => Math.floor((now + 8 * 3600000) / DAY);
const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10);
const phases = () => ({ coarse: 0, fine: 0, validation: 0, other: 0 });
const browsers = () => ({ chrome: 0, edge: 0, firefox: 0, safari: 0, other: 0 });
const sensBins = ['<0.100', '0.100–0.199', '0.200–0.299', '0.300–0.399', '0.400–0.499', '≥0.500'];
export const FAILURE_REASONS = {
  load: ['load_timeout','load_webgl','load_module','load_image','load_render','load_unknown'],
  auth: ['auth_timeout','auth_network','auth_http','auth_response']
};
const failureBit = {load:1, auth:2};

function emptyDetails() {
  return {
    affected: { load: 0, auth: 0, either: 0 },
    covered: { load: 0, auth: 0 },
    reasons: Object.fromEntries(Object.values(FAILURE_REASONS).flat().map(key => [key, 0]))
  };
}

// Existing days retain their original totals. Do not infer affected visits or
// causes from events that arrived before per-visit counting was introduced.
function parseCounts(raw) {
  const counts = JSON.parse(raw);
  counts.details ??= emptyDetails();
  return counts;
}

function empty() {
  return {
    visits: 0, startedVisits: 0, starts: 0, finished: 0, completedStarts: 0, unreliable: 0,
    seconds: 0, timed: 0,
    look: { combat: 0, classic: 0 }, duration: { deep: 0, tune: 0 },
    dpi: { 400: 0, 800: 0, 1600: 0, 3200: 0, 其他: 0 },
    sens: Object.fromEntries(sensBins.map(label => [label, 0])),
    browser: browsers(), open: phases(),
    errors: { auth: 0, load: 0, capture: 0, lag: 0, storage: 0 },
    errorsByBrowser: browsers(), details: emptyDetails()
  };
}

function add(total, row) {
  for (const key of Object.keys(total)) {
    if (typeof total[key] === 'number') total[key] += row[key];
    else add(total[key], row[key]);
  }
}

// Most recent at the end, so cleanup is proportional to expired entries only.
function touch(map, key, value) {
  map.delete(key);
  map.set(key, value);
}
function expire(map, cutoff) {
  for (const [id, entry] of map) {
    if (entry.seen >= cutoff) break;
    map.delete(id);
  }
}

export class StatsStore {
  constructor(sql) {
    this.sql = sql;
    this.online = new Map();
    this.recent = new Map();
    sql.exec('CREATE TABLE IF NOT EXISTS stats_global (id INTEGER PRIMARY KEY, since INTEGER, finished INTEGER, today INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS stats_days (day INTEGER PRIMARY KEY, counts TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS stats_visits (id TEXT PRIMARY KEY, started INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS stats_affected (id TEXT PRIMARY KEY, flags INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS stats_detail_start (id INTEGER PRIMARY KEY, since INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS stats_runs (id TEXT PRIMARY KEY, day INTEGER, phase TEXT, seen INTEGER)');
    sql.exec('CREATE INDEX IF NOT EXISTS stats_retention ON stats_runs(day)');
    sql.exec('CREATE INDEX IF NOT EXISTS stats_recent ON stats_runs(seen) WHERE phase IS NOT NULL');
  }

  // Never set the first collection time when the owner opens an empty dashboard.
  prepare(day, now, writing) {
    if (writing && !this.detailsStarted) {
      this.sql.exec('INSERT OR IGNORE INTO stats_detail_start VALUES(1, ?)', now);
      this.detailsStarted = true;
    }
    if (this.day === day) return;
    const sql = this.sql;
    const [info] = sql.exec('SELECT today FROM stats_global WHERE id=1').toArray();
    if (!info) {
      if (!writing) return;
      sql.exec('INSERT INTO stats_global VALUES(1, ?, 0, ?)', now, day);
    } else if (info.today < day) {
      sql.exec('DELETE FROM stats_visits');
      sql.exec('DELETE FROM stats_affected');
      sql.exec('DELETE FROM stats_runs WHERE day < ?', day - 29);
      sql.exec('DELETE FROM stats_days WHERE day < ?', day - 29);
      sql.exec('UPDATE stats_global SET today=? WHERE id=1', day);
    }
    if (this.day === undefined) {
      // Restore recent activity for the dropout estimate after an object restart.
      // Do not assume these visitors are still online until their next pulse.
      const rows = sql.exec('SELECT id, day, phase, seen FROM stats_runs WHERE phase IS NOT NULL AND seen >= ? ORDER BY seen', now - IDLE);
      for (const row of rows.toArray()) this.recent.set(row.id, row);
    }
    this.day = day;
  }

  load(day) {
    const [row] = this.sql.exec('SELECT counts FROM stats_days WHERE day=?', day).toArray();
    return row ? parseCounts(row.counts) : empty();
  }

  save(day, totals) {
    this.sql.exec('INSERT INTO stats_days VALUES(?, ?) ON CONFLICT(day) DO UPDATE SET counts=excluded.counts',
      day, JSON.stringify(totals));
  }

  visit(data, counts, started) {
    const [row] = this.sql.exec('SELECT started FROM stats_visits WHERE id=?', data.visit).toArray();
    if (!row) {
      this.sql.exec('INSERT INTO stats_visits VALUES(?, ?)', data.visit, Number(started));
      counts.visits++;
      counts.browser[data.browser]++;
    } else if (started && !row.started) {
      this.sql.exec('UPDATE stats_visits SET started=1 WHERE id=?', data.visit);
    } else return false;
    if (started) counts.startedVisits++;
    return true;
  }

  failure({visit, error, reason}, details) {
    const bit = failureBit[error];
    if (!bit) return;
    details.covered[error]++;
    if (FAILURE_REASONS[error].includes(reason)) details.reasons[reason]++;
    // One row per affected visit per Shanghai day. A repeated failure adds
    // to its event counter without writing another row or storing a timeline.
    const [prior] = this.sql.exec('SELECT flags FROM stats_affected WHERE id=?', visit).toArray();
    if (prior && (prior.flags & bit)) return;
    if (!prior) details.affected.either++;
    details.affected[error]++;
    this.sql.exec('INSERT INTO stats_affected VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET flags=excluded.flags',
      visit, (prior?.flags ?? 0) | bit);
  }

  record(data, now = Date.now()) {
    const { event, visit, run } = data;
    const day = dayOf(now);
    this.prepare(day, now, event !== 'pulse');
    expire(this.online, now - ONLINE);
    expire(this.recent, now - IDLE);
    touch(this.online, visit, { seen: now });
    if (event === 'pulse') {
      const active = this.recent.get(run);
      if (active) touch(this.recent, run, { ...active, seen: now, look: data.look });
      return;
    }
    if (event === 'visit') {
      const counts = this.load(day);
      if (this.visit(data, counts, false)) this.save(day, counts);
      return;
    }
    if (event === 'error') {
      const counts = this.load(day);
      counts.errors[data.error]++;
      counts.errorsByBrowser[data.browser]++;
      this.failure(data, counts.details);
      this.save(day, counts);
      return;
    }
    if (!run) return;
    const [row] = this.sql.exec('SELECT day, phase, seen FROM stats_runs WHERE id=?', run).toArray();
    if (row && !row.phase) return; // Finished. Ignore replays, including delayed start/resume.
    const playing = event === 'start' || event === 'resume';
    const phase = data.phase || row?.phase || 'other';
    const startDay = row?.day ?? day;
    if (!row) {
      if (!playing) return;
      const counts = this.load(day);
      this.visit(data, counts, true);
      counts.starts++;
      counts.open[phase]++;
      counts.look[data.look]++;
      counts.duration[data.duration]++;
      counts.dpi[Object.hasOwn(counts.dpi, data.dpi) ? data.dpi : '其他']++;
      this.sql.exec('INSERT INTO stats_runs VALUES(?, ?, ?, ?)', run, day, phase, now);
      this.save(day, counts);
    } else if (event === 'finish') {
      // Cohort completion belongs to the start day, output to the finish day.
      const cohort = this.load(startDay);
      cohort.completedStarts++;
      cohort.open[row.phase]--;
      if (day !== startDay) this.save(startDay, cohort);
      const counts = day === startDay ? cohort : this.load(day);
      counts.finished++;
      if (!data.eligible) counts.unreliable++;
      else if (Number.isFinite(data.sens)) counts.sens[sensBins[Math.min(5, Math.floor(data.sens * 10))]]++;
      if (data.elapsed > 0) {
        counts.seconds += data.elapsed;
        counts.timed++;
      }
      this.sql.exec('UPDATE stats_runs SET phase=NULL, seen=NULL WHERE id=?', run);
      this.sql.exec('UPDATE stats_global SET finished=finished+1 WHERE id=1');
      this.save(day, counts);
      this.recent.delete(run);
      return;
    } else {
      if (phase !== row.phase) {
        const counts = this.load(startDay);
        counts.open[row.phase]--;
        counts.open[phase]++;
        this.save(startDay, counts);
      }
      // No writes per heartbeat, shot, or repeated press of the pause key.
      if (phase !== row.phase || event === 'leave' || now - row.seen >= 300000) {
        this.sql.exec('UPDATE stats_runs SET phase=?, seen=? WHERE id=?', phase, now, run);
      }
    }
    touch(this.recent, run, { day: startDay, phase, seen: now, look: playing ? data.look : undefined });
  }

  snapshot(days = 1, offset = 0, now = Date.now()) {
    const today = dayOf(now);
    this.prepare(today, now, false);
    const last = today - offset;
    const first = last + 1 - days;
    const [info] = this.sql.exec('SELECT since, finished, (SELECT since FROM stats_detail_start WHERE id=1) AS detailSince FROM stats_global WHERE id=1').toArray();
    // Serve the fixed trend and the selected range from one consistent read.
    const rows = this.sql.exec('SELECT day, counts FROM stats_days WHERE day BETWEEN ? AND ?', today-29, today).toArray();
    const byDay = new Map(rows.map(r => [r.day, parseCounts(r.counts)]));
    const series = [];
    const sum = empty();
    for (let day = today-29; day <= today; day++) {
      const row = byDay.get(day);
      if (row && day >= first && day <= last) add(sum, row);
      const { visits=0, starts=0, finished=0, completedStarts=0, unreliable=0 } = row || {};
      series.push({ date: dateOf(day), visits, starts, finished, completedStarts, unreliable });
    }
    const daily = series.slice(30-offset-days,30-offset);
    expire(this.online, now - ONLINE);
    expire(this.recent, now - IDLE);
    const live = { online: this.online.size, playing: 0, combat: 0, classic: 0, ...phases() };
    // Dropouts = all unfinished starts minus those still active in the last 30 minutes.
    for (const state of this.recent.values()) {
      if (state.day >= first && state.day <= last) sum.open[state.phase]--;
      if (state.look && state.seen >= now - ONLINE) {
        live.playing++;
        live[state.look]++;
        live[state.phase]++;
      }
    }
    const { visits, startedVisits, starts, finished, completedStarts, unreliable, look, duration,
      dpi, sens, browser, open, errors, errorsByBrowser } = sum;
    const avgSeconds = sum.timed ? Math.round(sum.seconds / sum.timed) : 0;
    return {
      since: info?.since ?? null, totalFinished: info?.finished ?? 0, live, daily,
      ...(days === 30 ? {} : {series}),
      totals: { visits, startedVisits, starts, finished, completedStarts, unreliable, avgSeconds },
      breakdown: { look, duration, dpi, sens, browser, drop: open }, errors, errorsByBrowser,
      errorDetails: { since: info?.detailSince ?? null, ...sum.details }
    };
  }
}
