// Optional, first-party usage statistics. An unavailable endpoint must never
// prevent a test, change its timing, or cause a retry during a segment.
(() => {
  'use strict';

  const preference = 'zhundian-stats-off';
  const visitKey = 'zhundian-visit';
  const idleLimit = 30 * 60 * 1000;
  const reasons = {
    load: ['load_timeout','load_webgl','load_module','load_image','load_render','load_unknown'],
    auth: ['auth_timeout','auth_network','auth_http','auth_response']
  };
  const dnt = navigator.globalPrivacyControl === true ||
    [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack].some(v => v === '1' || v === 'yes');
  const settings = document.getElementById('stats-settings');
  const toggle = document.getElementById('stats-toggle');
  const status = document.getElementById('stats-status');
  const ua = navigator.userAgent || '';
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'edge'
    : /Firefox\/|FxiOS\//.test(ua) ? 'firefox'
    : /Chrome\/|CriOS\//.test(ua) ? 'chrome'
    : /Safari\//.test(ua) ? 'safari' : 'other';
  let enabled = false;
  let lastAction = Date.now();
  let current = null;
  let clock = null;

  function updateControl() {
    let message;
    try {
      enabled = !dnt && !!window.crypto?.randomUUID && localStorage.getItem(preference) !== '1';
    } catch {
      enabled = false;
      message = '浏览器不允许保存偏好，已停用匿名统计。';
    }
    if (dnt) message = '已按浏览器的隐私设置停用匿名统计。';
    else if (!window.crypto?.randomUUID) message = '此浏览器不支持临时访次编号，未开启统计。';
    if (!enabled) {
      current = clock = null;
      try { localStorage.removeItem(visitKey); } catch {}
    }
    settings.textContent = '匿名统计 · ' + (enabled ? '已开启' : '已关闭');
    settings.hidden = false;
    toggle.hidden = !!message;
    toggle.textContent = enabled ? '关闭匿名统计' : '开启匿名统计';
    status.textContent = message || (enabled ? '可随时关闭，不影响测试和报告。' : '已在当前浏览器关闭，不影响测试和报告。');
  }

  function post(event, visit, fields) {
    fetch('/api/stats/event', {
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store', keepalive: true, referrerPolicy: 'origin',
      body: JSON.stringify({event, visit, browser, ...fields})
    }).catch(() => {});
  }

  function emit(event, fields) {
    if (!enabled) return;
    try {
      // Share the short-lived visit with other tabs. Don't renew idle tabs
      // indefinitely or count an open but abandoned homepage as online.
      const now = Date.now();
      if (event === 'pulse' && (document.hidden || (!clock && now - lastAction >= idleLimit))) return;
      if (event !== 'pulse' || clock) lastAction = now;
      const stored = localStorage.getItem(visitKey);
      let prior;
      try { prior = JSON.parse(stored); } catch {}
      const valid = prior && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(prior.id) &&
        Number.isFinite(prior.at) && prior.at <= now && now - prior.at < idleLimit;
      const id = valid ? prior.id : crypto.randomUUID();
      const at = valid ? Math.max(lastAction, prior.at) : now;
      if (!valid || prior.at !== at) localStorage.setItem(visitKey, JSON.stringify({id, at}));
      if (!valid && event !== 'visit') post('visit', id);
      post(event, id, fields);
    } catch {
      // Private browsing and blocked requests must leave the test usable.
    }
  }

  function snapshot() {
    if (clock) current.elapsed = clock();
    return current;
  }

  function leave() {
    if (current) emit('leave', snapshot());
    current = clock = null;
  }

  window.ZhundianStats = {
    begin(session, segment, first) {
      if (!enabled || !session?.statsTicket || !segment || segment.seg.phase === 'rest') return;
      const {duration, combat, dpi} = session.config;
      if (duration !== 'deep' && duration !== 'tune') return;
      const phase = { coarse: 'coarse', fine: 'fine', validate: 'validation' }[segment.seg.phase] || 'other';
      const before = session.records.reduce((sum, r) => sum + (r.phase === 'rest' ? 0 : r.duration), 0);
      // Select only these fields. Never serialize a session, a segment,
      // raw input, crosshair settings, credentials, or an exception message.
      current = {run: session.id, ticket: session.statsTicket, phase, duration, look: combat ? 'combat' : 'classic', dpi};
      clock = () => Math.floor(before + segment.elapsed);
      emit(first ? 'start' : 'resume', snapshot());
    },
    pause() {
      if (!clock) return;
      emit('pause', snapshot());
      clock = null;
    },
    leave,
    finish(eligible, sens) {
      if (!current) return;
      const result = {...snapshot(), eligible: !!eligible};
      if (eligible && Number.isFinite(sens)) result.sens = sens;
      emit('finish', result);
      current = clock = null;
    },
    error(error, reason) {
      if (!['auth', 'load', 'capture', 'lag', 'storage'].includes(error)) return;
      // No exception text, resource URLs or codes leave the browser.
      emit('error', reasons[error]?.includes(reason) ? {error, reason} : {error});
    }
  };

  settings.onclick = () => document.getElementById('stats-dialog').showModal();
  toggle.onclick = () => {
    try {
      localStorage.setItem(preference, enabled ? '1' : '0');
    } catch {
      enabled = false;
      current = clock = null;
      settings.textContent = '匿名统计 · 已关闭';
      status.textContent = '偏好保存失败，本页已停止统计。';
      toggle.hidden = true;
      return;
    }
    updateControl();
    if (enabled) emit('visit');
  };
  window.addEventListener('storage', e => {
    if (e.key === preference || e.key === null) updateControl();
  });
  const activity = () => {
    if (!enabled) return;
    if (Date.now() - lastAction >= idleLimit) emit('visit');
    lastAction = Date.now();
  };
  document.addEventListener('pointerdown', activity, {passive: true});
  document.addEventListener('keydown', activity, {passive: true});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      updateControl();
      lastAction = Date.now();
      emit('pulse', clock ? snapshot() : undefined);
    }
  });
  window.addEventListener('pagehide', e => {
    if (!e.persisted) leave();
  });
  updateControl();
  if (!document.hidden) emit('visit');
  setInterval(() => emit('pulse', clock ? snapshot() : undefined), 60_000);
})();
