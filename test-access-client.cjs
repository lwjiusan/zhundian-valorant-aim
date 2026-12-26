const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('./dist/access.js'), 'utf8');
const settings = { duration: 'deep', mode: 'fps', dpi: 800 };
const allowed = () => Response.json({id:'run1', config:settings, plan:[{}]});
const verified = () => Response.json({expiresAt:Date.now() + 60000});
const ask = () => Response.json({error:'请输入本期口令。'}, {status:401});
const busy = () => new Response('', {status:503});
const failed = () => { throw TypeError('offline'); };
const unreadable = () => new Response('bad json');
const timeout = ({signal}, timer) => new Promise((_, reject) => {
  signal.onabort = () => reject(Error('timeout'));
  timer();
});
const tick = () => new Promise(resolve => setImmediate(resolve));

function client(...responses) {
  const nodes = {}, calls = [], entries = [], errors = [], reports = [], waits = [];
  const document = {getElementById(id) {return nodes[id] ||= {};}};
  const window = { ZhundianStats: {error(...args) {reports.push(args);}} };
  let timer, current = true;
  vm.runInNewContext(source, {
    document, window, AbortController,
    setTimeout(fn, ms) {
      if (ms === 10000) timer = fn;
      else {
        waits.push(ms);
        queueMicrotask(fn);
      }
    },
    clearTimeout() { timer = null; },
    fetch(url, options) {
      calls.push({url, options});
      return responses.shift()(options, timer);
    }
  });
  const field = nodes['passcode-input'], form = nodes['passcode-form'], dialog = nodes['passcode-dialog'];
  Object.assign(dialog, {showModal() {this.open = true;}, close() {this.open = false; this.onclose?.();}});
  Object.assign(field, {focus() {}, select() {}});
  form.reportValidity = () => true;
  const start = nodes['prepare-start'];
  start.textContent = '进入靶场';
  return {
    calls, entries, errors, reports, waits, dialog, start,
    paths: () => calls.map(c => c.url.slice('/api/access/'.length)),
    message: () => nodes['passcode-error'].textContent,
    go: () => window.ZhundianAccess.start(settings, s => entries.push(s), e => errors.push(e.message), () => current),
    submit(code) {
      if (code) {field.value = code; field.oninput();}
      return form.onsubmit({preventDefault() {}});
    },
    cancel: () => nodes['passcode-cancel'].onclick(),
    invalidate: () => {current = false;}
  };
}

test('session recovers without false reports and restores the button', async () => {
  const c = client(failed, busy, allowed);
  await c.go();
  assert.deepEqual(c.paths(), ['session','session','session']);
  assert(c.calls.every(({options}) => options.redirect === 'error' && options.cache === 'no-store'));
  assert.deepEqual(c.waits, [450,1100]);
  assert.equal(c.start.textContent, '进入靶场');
  assert.equal(c.entries.length, 1);
  assert.deepEqual(c.errors, []);
  assert.deepEqual(c.reports, []);
});

test('exhausted service failures record one allowlisted reason and stop', async () => {
  for (const [cause,reason] of [[failed,'auth_network'], [busy,'auth_http'], [timeout,'auth_timeout'], [unreadable,'auth_response']]) {
    const c = client(cause,cause,cause);
    await c.go();
    assert.deepEqual(c.paths(), ['session','session','session']);
    assert.deepEqual(c.reports, [['auth', reason]]);
    assert.equal(c.errors.length, 1);
    assert.equal(c.entries.length, 0);
  }
});

test('denials and retry-after limits never cause automatic requests', async () => {
  for (const status of [400,403,429,503]) {
    const response = () => new Response('not JSON', {status, headers:{'Retry-After':'600'}});
    const c = client(response);
    await c.go();
    assert.deepEqual(c.paths(), ['session']);
    assert.equal(c.errors.length, 1);
    if (status === 429) assert.match(c.errors[0], /10 分钟/);
    assert.equal(c.reports.length, status === 503 ? 1 : 0);
  }
  const c = client(ask, ask, () => new Response('', {status:429, headers:{'Retry-After':'120'}}));
  const done = c.go(); await tick();
  await c.submit('1111');
  assert.deepEqual(c.paths(), ['session','verify']);
  await c.submit('2222');
  assert.match(c.message(), /2 分钟/);
  assert.deepEqual(c.paths(), ['session','verify','verify']);
  assert.deepEqual(c.reports, []);
  c.cancel(); await done;
});

test('a lost verify response is recovered via the cookie only, never by replaying a user code', async () => {
  const c = client(ask, timeout, allowed);
  const done = c.go(); await tick();
  await c.submit('1234');
  await done;
  assert.deepEqual(c.paths(), ['session','verify','session']);
  assert.equal(c.calls[2].options.body, JSON.stringify(settings));
  assert.equal(c.entries.length, 1);
  assert.deepEqual(c.reports, []);

  const denied = client(ask, failed, ask);
  const end = denied.go(); await tick();
  await denied.submit('1234');
  assert.deepEqual(denied.paths(), ['session','verify','session']);
  assert.deepEqual(denied.reports, [['auth','auth_network']]);
  assert.equal(denied.entries.length, 0);
  denied.cancel(); await end;
});

test('confirmed code is not resubmitted when reconnecting a failed session', async () => {
  const c = client(ask, verified, busy, busy, busy, allowed);
  const done = c.go(); await tick();
  await c.submit('3333');
  assert.deepEqual(c.reports, [['auth','auth_http']]);
  assert(c.dialog.open);
  await c.submit();
  await done;
  assert.deepEqual(c.paths(), ['session','verify','session','session','session','session']);
  assert.equal(c.entries.length, 1);
});

test('cancellation closes promptly and suppresses duplicate submissions and late responses', async () => {
  let respond;
  const c = client(ask, () => new Promise(resolve => {respond = resolve;}), allowed);
  const done = c.go(); await tick();
  const pending = c.submit('3333');
  await c.submit();
  c.cancel(); await done;
  assert(c.calls[1].options.signal.aborted);
  respond(verified()); await pending;
  assert.deepEqual(c.paths(), ['session','verify']);
  assert.equal(c.entries.length, 0);
  assert.deepEqual(c.reports, []);
  assert.deepEqual(c.errors, []);
});

test('invalidated settings suppress both retries and a late entry', async () => {
  for (const next of [allowed, busy, ask]) {
    const c = client(next);
    const done = c.go();
    c.invalidate();
    await done;
    assert.deepEqual(c.paths(), ['session']);
    assert.equal(c.entries.length, 0);
    assert(!c.dialog.open);
    assert.deepEqual(c.errors, []);
    assert.deepEqual(c.reports, []);
  }
});
