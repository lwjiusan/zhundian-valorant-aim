// Local-only integration checks. Run with playwright-core available. No servers required.
// node scripts/check-range.cjs [--chrome] [--quick] [retry module slow fail optional nogl cancel timeout]
// --quick only shortens the 45s clock in the timeout case; default checks the real deadline.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const origin='http://127.0.0.1:8797';
const root=path.resolve('dist');
const all=['retry','module','slow','fail','optional','nogl','cancel','timeout'];
const args=process.argv.slice(2);
const cases=args.filter(x=>!x.startsWith('--'));
const channel=args.includes('--chrome')?'chrome':'msedge';
const quick=args.includes('--quick');
const optional=/^trial3d\/(?:actors\/(?:down|step)\d+|weapon\/[1-4])\.png$/;
const names={module:'trial3d/range.min.js',slow:'trial3d/weapon/0.png',retry:'trial3d/weapon/0.png',fail:'trial3d/weapon/0.png',optional:'trial3d/actors/down4.png',cancel:'trial3d/weapon/0.png',timeout:'trial3d/weapon/0.png'};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(check,ms=5000,reason='Expected event not observed'){
  const start=Date.now();
  while(!check()){if(Date.now()-start>ms)throw Error(reason);await pause(40)}
}
async function test(mode) {
  const browser=await chromium.launch({channel,args:['--no-proxy-server','--disable-background-networking',...(mode==='nogl'?['--disable-webgl']:['--enable-unsafe-swiftshader'])]});
  const ctx=await browser.newContext({viewport:{width:1366,height:768},serviceWorkers:'block'});
  const events=[],jsErrors=[],external=[],counts=new Map();
  const page=await ctx.newPage();
  page.setDefaultTimeout(14500);
  page.on('pageerror',e=>jsErrors.push(e.message.slice(0,200)));
  let release, started=0, done=0, failedUntil=['retry','module'].includes(mode)?1:mode==='fail'?Infinity:0;
  const pending=new Promise(r=>{release=r});
  const target=names[mode], count=()=>counts.get(target)||0;
  const failures=()=>events.filter(e=>e.event==='error').map(e=>[e.error,e.reason]);
  const result=async()=>page.evaluate(()=>({
    info:document.querySelector('#capture-help')?.textContent.trim(),
    problem:document.querySelector('#prepare-error')?.hidden?'':document.querySelector('#prepare-error')?.textContent.trim(),
    button:document.querySelector('#prepare-start')?.textContent.trim(),
    classic:document.querySelector('[data-look=classic]')?.getAttribute('aria-pressed')
  })).catch(()=>({}));
  const summary=async()=>({
    channel,mode,elapsed:(done||Date.now())-started, ...(target?{attempts:count()}:{}),
    failedEvents:failures(),jsErrors,external,ui:await result()
  });
  const waitUI=async(timeout=21000)=>{
    await page.waitForFunction(()=>{
      const info=document.querySelector('#capture-help')?.textContent||'';
      return /100%|加载完成|准备完成|就绪/.test(info)||!document.querySelector('#prepare-error').hidden;
    },undefined,{timeout});
    done=Date.now();
    return result();
  };
  const checkReady=async()=>{
    const ui=await waitUI();
    assert.equal(ui.problem,'','Entry was blocked: '+ui.problem);
    assert.match(ui.info,/100%|加载完成|准备完成|就绪/);
  };
  const reachPasscode=async()=>{
    if(!await page.isVisible('#passcode-dialog[open]'))await page.click('#prepare-start');
    await page.waitForSelector('#passcode-dialog[open]');
    await page.click('#passcode-cancel');
    await page.waitForSelector('#passcode-dialog',{state:'hidden'});
  };
  const useClassic=async()=>{
    await page.waitForSelector('[data-look=classic][aria-pressed=true]');
    assert.equal((await result()).problem,'');
    await reachPasscode();
  };
  try{
    assert(all.includes(mode),'Unknown test case: '+mode);
    // Block every network request. The fake authentication challenge verifies that
    // a prepared range reaches the ordinary sign-in path without any credentials.
    await ctx.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){external.push(url.hostname);return route.abort();}
      if(url.pathname.startsWith('/api/')){
        if(url.pathname==='/api/stats/event'){
          const {event,error,reason}=req.postDataJSON();
          events.push({event,error,reason});
          return route.fulfill({status:204});
        }
        if(url.pathname==='/api/access/session')return route.fulfill({status:401,json:{error:'Test authorization needed'}});
        return route.fulfill({status:404,json:{error:'Unmocked API'}});
      }
      const name=decodeURIComponent(url.pathname.slice(1))||'index.html';
      const file=path.resolve(root,name);
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
      counts.set(name,(counts.get(name)||0)+1);
      if(name===target&&mode==='slow')await pause(16000);
      if(name===target&&(mode==='timeout'||mode==='cancel')){
        await pending;
        return route.abort('failed').catch(()=>{});
      }
      if((name===target&&count()<=failedUntil)||(mode==='optional'&&optional.test(name)))return route.abort('failed');
      return route.fulfill({path:file}).catch(()=>{});
    });
    if(quick&&mode==='timeout')await page.addInitScript(()=>{
      const nativeTimeout=window.setTimeout.bind(window);
      window.__matched45s=0;
      window.setTimeout=(f,ms,...rest)=>{
        if(ms===45000){window.__matched45s++;ms=2500}
        return nativeTimeout(f,ms,...rest);
      };
    });
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await page.click('#update-notice-close');
    await waitFor(()=>events.some(e=>e.event==='visit'),5000,'Telemetry did not start locally');
    started=Date.now();
    await page.locator('[data-start=deep]').first().click();
    if(mode==='retry'||mode==='module'){
      await checkReady();
      assert(count()>=2&&count()<=4,'Expected failed resource to be retried');
      await reachPasscode();
    }else if(mode==='slow'){
      await page.waitForSelector('#load-classic:visible',{timeout:13000});
      await checkReady();
      assert(done-started>15000);
      assert(!await page.isVisible('#load-classic'));
      await reachPasscode();
    }else if(mode==='fail'){
      const ui=await waitUI();
      assert(ui.problem,'Missing error after every image request failed');
      assert.equal(count(),4,'Initial attempt plus three retries');
      await waitFor(()=>failures().length);
      assert.deepEqual(failures(),[['load','load_image']]);
      assert(await page.isVisible('#load-classic'));
      failedUntil=0;
      await page.click('#prepare-start');
      await checkReady();
      await page.waitForSelector('#passcode-dialog[open],#prepare-start:enabled');
      await reachPasscode();
      assert(count()>4,'Manual retry did not re-request the previously failed image');
    }else if(mode==='optional'){
      await checkReady();
      await reachPasscode();
      await waitFor(()=>count()>=1,11500,'Optional down4 animation was never requested');
      await pause(4100);
      assert.equal((await result()).problem,'','Missing optional art must not block entry');
    }else if(mode==='nogl'){
      const ui=await waitUI();
      assert(!counts.has('trial3d/range.min.js'),'Unsupported renderer should not trigger a bundle download');
      assert.match(ui.problem,/3D|图形|硬件加速|WebGL|显卡/i);
      await waitFor(()=>failures().length);
      assert.deepEqual(failures(),[['load','load_webgl']]);
      await page.click('#load-classic');
      await useClassic();
    }else if(mode==='cancel'){
      await waitFor(()=>count()>0);
      await page.click('[data-look=classic]');
      release();
      await useClassic();
      await pause(1050);
      assert.equal((await result()).classic,'true');
      assert.equal((await result()).problem,'');
    }else if(mode==='timeout'){
      await waitFor(()=>count()>0);
      const ui=await waitUI(quick?7500:50500);
      assert.match(ui.problem,/45|超时|时间过长/);
      if(quick)assert(await page.evaluate(()=>window.__matched45s>0),'45 s deadline missing');
      else assert(done-started>=44500&&done-started<50000,'45 s deadline violated');
      release();
      await waitFor(()=>failures().length);
      assert.deepEqual(failures(),[['load','load_timeout']]);
      await page.click('#load-classic');
      await useClassic();
    }
    await pause(350);
    assert.deepEqual(jsErrors,[]);
    assert.deepEqual(external,[]);
    const expected={fail:'load_image',nogl:'load_webgl',timeout:'load_timeout'}[mode];
    assert.deepEqual(failures(),expected?[['load',expected]]:[]);
    assert(!events.some(e=>e.event==='start'));
    console.log('PASS',channel,mode,done?done-started+'ms':'');
  }catch(e){
    console.error('FAIL',JSON.stringify(await summary()),e.message.slice(0,450));process.exitCode=1;
  }finally{
    release();
    await browser.close();
  }
}
(async()=>{
  if(!fs.existsSync(path.join(root,'index.html')))throw Error('Run from the yunxiu-release directory');
  for(const testCase of cases.length?cases:all)await test(testCase);
})().catch(e=>{console.error(e.name,e.message.slice(0,400));process.exitCode=1});
