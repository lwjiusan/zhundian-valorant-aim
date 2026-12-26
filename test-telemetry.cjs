const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const crypto = require('node:crypto');
const source = fs.readFileSync(require.resolve('./dist/telemetry.js'), 'utf8');

function page({storage = new Map(), privacy = {}, denied = false} = {}) {
  const listeners = {}, elements = {}, messages = [];
  let time = 100000000, pulse;
  const target = {addEventListener(type, fn) { listeners[type] = fn; }};
  const window = {...target, crypto: crypto.webcrypto};
  const document = {...target, hidden:false, getElementById(id) { return elements[id] ||= {}; }};
  vm.runInNewContext(source, {
    window, document, crypto: window.crypto,
    navigator: {userAgent:'Mozilla Chrome/1 Safari/2 Edg/3', ...privacy},
    Date: {now:() => time},
    localStorage: {
      getItem(key) { if (denied) throw Error('private'); return storage.get(key) ?? null; },
      setItem(key, value) {storage.set(key, value);},
      removeItem(key) {storage.delete(key);}
    },
    setInterval(fn, ms) {assert.equal(ms, 60000); pulse = fn;},
    fetch(url, init) {
      messages.push({url, init, data:JSON.parse(init.body)});
      return Promise.reject(Error('offline'));
    }
  });
  return {
    stats:window.ZhundianStats, elements, listeners, document, messages, pulse,
    advance(ms) { time += ms; },
    events() { return messages.map(m => m.data.event); },
    latest() { return messages.at(-1).data; }
  };
}

const session = {
  id:crypto.randomUUID(), statsTicket:'test only', records:[{duration:60,phase:'coarse'},{duration:20,phase:'rest'}],
  config:{duration:'deep',combat:true,dpi:800,crosshairCode:'test crosshair',cal:{not:'shared'}}
};
const segment = () => ({seg:{phase:'validate'},elapsed:0,trial:{trace:[1,3,2]}});

test('Only allowlisted fields, no mouse data, no idle run during pause, no duplicate finish', () => {
  const p = page(), run = segment();
  p.stats.begin(session, run, true);
  run.elapsed = 17.5;
  p.pulse();
  const {visit} = p.latest();
  assert.deepEqual(p.latest(), {
    event:'pulse',visit,browser:'edge',run:session.id,ticket:session.statsTicket,
    phase:'validation',elapsed:77,duration:'deep',look:'combat',dpi:800
  });
  p.stats.pause();
  p.stats.pause();
  p.pulse();
  assert.deepEqual(p.latest(),{event:'pulse',visit,browser:'edge'});
  p.stats.begin(session,run,false);
  p.stats.finish(true,.35);
  assert.equal(p.latest().sens,.35);
  p.stats.finish(true,.35);
  p.listeners.pagehide({persisted:false});
  p.pulse();
  assert.deepEqual(p.events(), ['visit','start','pulse','pause','pulse','resume','finish','pulse']);
  assert.equal(p.latest().ticket,undefined);
  for (const {url,init} of p.messages) {
    assert.equal(url,'/api/stats/event');
    assert.equal(init.method,'POST');
    assert.equal(init.credentials,'omit');
    assert.doesNotMatch(init.body,/crosshair|trace|trial|calibration|not|shared/);
  }
});

test('Only signed runs are counted. Errors are categories. Hidden tabs never pulse.', () => {
  const p = page();
  p.stats.begin({...session,statsTicket:null},segment(),false);
  p.stats.error('error with user input');
  p.stats.error('auth');
  assert.equal(p.latest().error,'auth');
  p.stats.begin(session,segment(),false);
  p.stats.finish(false,.35);
  assert.equal(p.latest().eligible,false);
  assert.equal(p.latest().sens,undefined);
  p.stats.begin(session,segment(),false);
  p.document.hidden = true;
  p.listeners.visibilitychange();
  p.pulse();
  p.listeners.pagehide({persisted:false});
  assert.deepEqual(p.events(), ['visit','error','resume','finish','resume','leave']);
});

test('Failure reasons are category-scoped tags, never exception text or URLs', () => {
  const p = page(), visit = p.latest().visit;
  for (const [error, tags] of [
    ['load', ['load_timeout','load_webgl','load_module','load_image','load_render','load_unknown']],
    ['auth', ['auth_timeout','auth_network','auth_http','auth_response']]
  ]) {
    for (const reason of tags) {
      p.stats.error(error, reason);
      assert.deepEqual(p.latest(), { event:'error', visit, browser:'edge', error, reason });
    }
  }
  for (const [error, invalid] of [
    ['load','auth_timeout'],['auth','load_image'],['lag','load_webgl'],
    ['load','https://example.test/secret'],['auth',{message:'private text'}],['load', undefined]
  ]) {
    p.stats.error(error, invalid);
    assert.deepEqual(p.latest(), { event:'error', visit, browser:'edge', error });
  }
});

test('A short-lived visit is reused across tabs, rotates after inactivity, and supports opt-out', () => {
  const storage = new Map();
  const a = page({storage}), b = page({storage});
  assert.equal(a.latest().visit,b.latest().visit);
  a.advance(31 * 60_000);
  a.pulse();
  assert.deepEqual(a.events(),['visit']);
  a.listeners.pointerdown();
  assert.notEqual(a.latest().visit,b.latest().visit);
  a.elements['stats-toggle'].onclick();
  b.listeners.storage({key:'zhundian-stats-off'});
  b.pulse();
  assert.equal(b.messages.length,1);
  const c = page({storage});
  assert.equal(c.messages.length,0);
  c.elements['stats-toggle'].onclick();
  assert.deepEqual(c.events(),['visit']);
});

test('Tracking preference, GPC, DNT and blocked storage disable all events', () => {
  for (const opts of [{privacy:{globalPrivacyControl:true}}, {privacy:{doNotTrack:'1'}}, {denied:true}]) {
    const p = page(opts);
    p.pulse();
    p.stats.begin(session,segment(),true);
    p.stats.error('lag');
    p.stats.finish(false);
    assert.deepEqual(p.events(),[]);
    assert.equal(p.elements['stats-toggle'].hidden,true);
  }
});
