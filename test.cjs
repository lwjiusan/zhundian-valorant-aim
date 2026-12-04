const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const A=require('./dist/engine.js'),P=require('./dist/protocol.js'),C=require('./dist/crosshair.js');
assert.ok(Math.abs(P.cm360(800,.42)-38.87755)<.001);
assert.equal(P.cm360(800,.42),P.cm360(1600,.21));
for(const g of [.92,1,1.12]){const trace=[];for(let t=0;t<=500;t+=5){let u=Math.max(0,Math.min(1,(t-120)/160));let p=20*g*(3*u*u-2*u*u*u);if(t>340){u=Math.min(1,(t-340)/130);p+=20*(1-g)*(3*u*u-2*u*u*u);}trace.push({t,p});}const first=P.firstMovement(trace,20);assert.ok(first&&Math.abs(first.ratio-g)<.025);}
const trials=(g,n=32)=>Array.from({length:n},(_,i)=>({distance:10+i%15,direction:i%8,first:{ratio:g+(i%3-1)*.01,amplitude:(10+i%15)*(g+(i%3-1)*.01)}}));
assert.equal(P.fitGain(trials(1.12),.4).candidate,.357);
assert.ok(Math.abs(P.fitGain(trials(.92),.4).candidate-.4/.92)<.002);
assert.equal(P.fitGain([], .4).reliable,false);
assert.equal(P.fitGain(trials(1,8),.4).reliable,false);
assert.equal(P.firstMovement([{t:0,p:0}],20),null);
const good={phase:'verify',sens:.4,duration:15,microSeconds:4,flickSeconds:8,trials:Array.from({length:20},()=>({kind:'flick',hit:true,ms:400,error:0}))};
assert.ok(P.recordMetrics(good).score>P.recordMetrics({...good,trials:[...good.trials,...Array.from({length:10},()=>({kind:'flick',hit:false,timeout:true,ms:2000,error:5}))]}).score);
assert.ok(P.recordMetrics(good).score>P.recordMetrics({...good,flickSeconds:28}).score);
for(let seed=0;seed<20;seed++)for(let t=0;t<60;t+=.01){const a=P.trackingPath(t,seed),b=P.trackingPath(t+.001,seed);assert.ok(Math.hypot(a.yaw-b.yaw,a.pitch-b.pitch)<.001,'tracking cannot teleport');}
for(const dpi of [100,400,800,1600,3200,32000])for(const duration of ['quick','deep']){
 const s=P.create({dpi,duration,mode:'fps'},7,'test',new Date().toISOString());
 for(let guard=0;guard<10;guard++){s.records=s.plan.map(x=>({...good,...x,frames:100,slowFrames:0}));s.index=s.plan.length;if(!P.advance(s))break;}
 assert.equal(s.plan.reduce((n,x)=>n+x.duration,0),duration==='quick'?180:1320);
 if(duration==='deep'){assert.equal(s.plan.filter(x=>x.phase==='fine').length,12);assert.equal(s.plan.filter(x=>x.phase==='validate').length,6);assert.equal(new Set(s.plan.filter(x=>x.phase==='fine').map(x=>x.sens)).size,3);}
 assert.equal(s.config.baseline,null);assert.ok(s.plan.every(x=>x.adapt===0),'no hidden adaptation timer');
}
// The reported coarse winner still enters fine testing when there are no saved traces.
const coarseReport=[
 {sens:.408,score:41.2,spread:12.4},
 {sens:.286,score:38.5,spread:1.1},
 {sens:.583,score:35.4,spread:3.4},
 {sens:.204,score:33.2,spread:2.4},
 {sens:.816,score:24.7,spread:5.3}
];
assert.deepEqual(P.refineValues(coarseReport),[.286,.342,.408]);

// Build fine-testing segments from scored coarse records with a winning setting of .816.
for(const {gain,usable,expected,legacy=false} of [
 {gain:.90,usable:32,expected:[.690,.816,.906]},
 {gain:1.20,usable:32,expected:[.583,.680,.816]},
 {gain:1.20,usable:8,expected:[.583,.690,.816]},
 {gain:1.02,usable:32,expected:[.583,.690,.816]},
 {gain:1.20,usable:32,expected:[.690,.816,1.142],legacy:true}
]){
 const session=P.create({dpi:800,duration:'deep',mode:'fps'},17,'trajectory-fine','2026-12-03');
 if(legacy){
  session.version='2.2.0';
  delete session.validationCandidateCount;
 }
 session.records=session.plan.filter(segment=>segment.phase==='coarse').map(segment=>{
  const hits=segment.sens===.816?28:segment.sens===.583?22:12;
  const traces=segment.sens===.816?trials(gain,usable):trials(.80);
  const shots=Array.from({length:32},(_,i)=>({...traces[i],kind:'flick',hit:i<hits,ms:400,error:i<hits?0:2}));
  return {...segment,flickSeconds:segment.duration,trials:shots};
 });
 assert.deepEqual(P.aggregate(session.records).slice(0,2).map(group=>group.sens),[.816,.583]);
 session.index=session.plan.length;
 assert.equal(P.advance(session),true);
 assert.deepEqual(session.fineValues,expected);
 const fine=session.plan.filter(segment=>segment.phase==='fine');
 assert.equal(fine.length,12);
 for(const sens of expected){
  assert.deepEqual(fine.filter(segment=>segment.sens===sens).map(segment=>segment.duration),[40,40,40,40]);
 }
}
// Final selection keeps three distinct settings and uses the 4-point floor plus score variation.
function finalPlan(winnerHits,secondHits,gain,samples=32,{legacy=false,values=[.816,.583,.408]}={}){
 const session=P.create({dpi:800,duration:'deep',mode:'fps'},17,'final-selection','2026-12-03');
 if(legacy)delete session.validationCandidateCount;
 session.plan=P.blocks(values,4,40,0,'fine',9);
 session.index=session.plan.length;
 session.records=values.flatMap((sens,index)=>Array.from({length:4},(_,block)=>{
  const hits=index===0?winnerHits[block]:index===1?secondHits:12;
  const traces=index===0?trials(gain,samples):trials(.80);
  const shots=Array.from({length:32},(_,i)=>({...traces[i],kind:'flick',hit:i<hits,ms:400,error:i<hits?0:2}));
  return {sens,phase:'fine',block,flickSeconds:30,trials:shots};
 }));
 assert.equal(P.advance(session),true);
 return session.plan.filter(segment=>segment.phase==='validate');
}
for(const {counts,secondHits,gain,samples,expected} of [
 {counts:[26,26,26,26],secondHits:23,gain:.9,samples:32,expected:[.690,.816,.906]},
 {counts:[25,25,25,25],secondHits:23,gain:.9,samples:32,expected:[.583,.816,.906]},
 {counts:[23,23,29,29],secondHits:23,gain:.9,samples:32,expected:[.583,.816,.906]},
 {counts:[26,26,26,26],secondHits:23,gain:1.2,samples:32,expected:[.583,.680,.816]},
 {counts:[26,26,26,26],secondHits:23,gain:.9,samples:4,expected:[.583,.690,.816]},
 {counts:[26,26,26,26],secondHits:23,gain:1.4,samples:32,expected:[.583,.690,.816]}
]){
 const plan=finalPlan(counts,secondHits,gain,samples);
 assert.deepEqual([...new Set(plan.map(segment=>segment.sens))].sort((a,b)=>a-b),expected);
 assert.equal(plan.length,6);
 for(const sens of expected){
  assert.deepEqual(plan.filter(segment=>segment.sens===sens).map(segment=>segment.duration),[60,60]);
 }
 for(const block of [0,1]){
  const group=plan.filter(segment=>segment.block===block);
  assert.equal(new Set(group.map(segment=>segment.sens)).size,3);
  assert.equal(new Set(group.map(segment=>segment.seed)).size,1);
 }
 assert.notEqual(plan[0].seed,plan[3].seed);
 assert.notEqual(plan[2].sens,plan[3].sens);
}
const collapsed=finalPlan([25,25,25,25],23,1,0,{values:[.300,.301,.408]});
assert.deepEqual([...new Set(collapsed.map(segment=>segment.sens))].sort((a,b)=>a-b),[.300,.301,.408]);
const legacyValidation=finalPlan([26,26,26,26],23,.9,32,{legacy:true});
assert.equal(legacyValidation.length,4);
assert.deepEqual([...new Set(legacyValidation.map(segment=>segment.sens))],[.583,.816]);
assert.equal(P.durationSeconds('deep',{}),1200);
// Independent final comparison gates: a clear winner, ties, input and cross-stage disagreement.
const verified=P.create({dpi:800,duration:'deep',mode:'fps',cal:null},17,'verified','2026-11-17');
const record=(sens,n)=>({...good,phase:'validate',sens,frames:100,slowFrames:0,trials:Array.from({length:n},()=>({kind:'flick',hit:true,ms:400,error:0}))});
verified.records=[record(.4,20),record(.5,10),record(.5,10),record(.4,20)];
verified.records.push({...record(.4,20),phase:'fine'},{...record(.5,10),phase:'fine'});verified.fineValues=[.3,.4,.5];
assert.equal(P.analysis(verified).single,true);assert.equal(P.analysis(verified).agreement,true);
verified.input.raw=false;assert.equal(P.analysis(verified).eligible,false);verified.input.raw=true;
verified.records[0].slowFrames=100;assert.equal(P.analysis(verified).lag,true);verified.records[0].slowFrames=0;
const tied={...verified,records:[record(.4,20),record(.5,20),record(.5,20),record(.4,20)]};assert.equal(P.analysis(tied).single,false);assert.equal(P.analysis(tied).near.length,2);
// A reliable adjustment uses two distinct candidates; a noisy model must still compare three.
for(const reliable of [true,false]){const s=P.create({dpi:800,duration:'quick',mode:'fps'},11,'q','2026-11-17');s.records=[{phase:'sample',trials:reliable?trials(1.12):trials(1,0)}];s.index=s.plan.length;P.advance(s);const verify=s.plan.filter(x=>x.phase==='verify');assert.equal(new Set(verify.map(x=>x.sens)).size,reliable?2:3);assert.equal(verify.length,reliable?4:6);assert.equal(verify.reduce((n,x)=>n+x.duration,0),60);for(const sens of new Set(verify.map(x=>x.sens)))assert.equal(verify.filter(x=>x.sens===sens).length,2);}
for(let i=0;i<200;i++){const origin=.4*Math.sin(i),pitch=.16*Math.cos(i),dx=.4*Math.cos(i*.3),dy=.08*Math.sin(i*.3),t=P.targetAngles(origin,pitch,dx,dy);assert.ok(Math.abs(t.yaw)<=.5&&Math.abs(t.pitch)<=.22);assert.ok(Math.abs(Math.abs(t.deltaYaw)-Math.abs(dx))<1e-9);}
// Ray hit-testing at the visible sphere center must work at all normal yaw/pitch angles.
for(const [x,y,z]of [[0,1.65,20],[8,3,20],[-8,0,20],[.2,1.9,20]]){const r=Object.create(A.Range.prototype),dy=y-1.65,len=Math.hypot(x,dy,z);r.mode='fps';r.yaw=Math.atan2(x,z);r.pitch=-Math.atan2(dy,Math.hypot(x,z));assert.ok(r.aimError({x,y,z,r:.2})<.0001);r.yaw+=Math.asin(.2/len)*1.08;assert.ok(r.aimError({x,y,z,r:.2})>1);}
const customCrosshair='0;s;1;P;c;8;u;33CCDDFF;b;1;t;2;o;0.5;d;1;z;3;a;0.7;0l;4;0g;1;0v;2;0a;0.8;1b;0;A;c;7;S;c;1';
const decoded=C.parse('  '+customCrosshair+'  ');
assert.equal(decoded.color,'#33CCDD');
assert.equal(decoded.dot,3);
assert.equal(decoded.dotOpacity,.7);
assert.equal(decoded.outline,2);
assert.deepEqual(decoded.lines[0],{show:true,horizontal:4,vertical:2,offset:3,thickness:2,opacity:.8});
assert.equal(decoded.lines[1].show,false);
assert.equal(C.parse('0').lines[1].offset,10);
assert.equal(C.parse('0;P;h;0;0b;0;1b;0').outline,0);
for(const bad of ['','junk','1;P','0;P;c','0;P;c;10','0;P;0l;1.5','0;P;0a;2','0;P;u;xyz','0;P;0b;2','0;P;P'])assert.equal(C.parse(bad),null,bad);
function harness({duration='quick',mode='fps',raw=true,miss=false,storage={}}={}){
 let time=0,raf,doc,paused=false,latestRange;const elements=new Map(),events=new Map(),windowEvents=new Map();
 const initial={dpi:800,duration,mode,cal:null,sound:false};
 const data={...storage};if(!data['zhundian-v2-settings'])data['zhundian-v2-settings']=JSON.stringify(initial);
 class El{set value(v){this._value=String(v);}get value(){return this._value;}constructor(id){this.id=id;this.hidden=['arena','report','prepare','history','prepare-error'].includes(id);this.checked=true;this.value='';this.dataset={};this.style={};this.innerHTML='';this.textContent='';this.classList={add(){},remove(){},toggle(){}};this.listeners={};}setAttribute(){}removeAttribute(){}addEventListener(k,f){(this.listeners[k]??=[]).push(f);}close(){this.open=false;(this.listeners.close||[]).forEach(f=>f());}showModal(){this.open=true;}focus(){}insertAdjacentHTML(){}click(){return this.onclick?.();}getBoundingClientRect(){return{width:1280,height:720,left:0,top:0,right:1280,bottom:720};}async requestPointerLock(options){if(options?.unadjustedMovement&&!raw){const e=Error('not supported');e.name='NotSupportedError';throw e;}doc.pointerLockElement=this;}}
 const $=id=>{if(!elements.has(id))elements.set(id,new El(id));return elements.get(id);};
 const startButtons=['quick','deep'].map(start=>{const e=new El(start);e.dataset.start=start;return e;});
 const modeButtons=['fps','flat'].map(mode=>{const e=new El(mode);e.dataset.mode=mode;return e;}),durationButtons=['quick','deep'].map(duration=>{const e=new El(duration);e.dataset.duration=duration;return e;});
 doc={hidden:false,pointerLockElement:null,fullscreenEnabled:true,fullscreenElement:null,getElementById:$,querySelectorAll:s=>s==='[data-mode]'?modeButtons:s==='[data-duration]'?durationButtons:s==='[data-start]'?startButtons:[],addEventListener(k,f){(events.get(k)||events.set(k,[]).get(k)).push(f);},exitPointerLock(){doc.pointerLockElement=null;(events.get('pointerlockchange')||[]).forEach(f=>f());},createElement:()=>new El('anchor')};
 doc.documentElement={async requestFullscreen(){
  doc.fullscreenElement=this;
  (events.get('fullscreenchange')||[]).forEach(f=>f());
 }};
 doc.exitFullscreen=async()=>{
  doc.fullscreenElement=null;
  (events.get('fullscreenchange')||[]).forEach(f=>f());
 };
 class TestRange{constructor(){this.mode='fps';this.sens=.42;this.targets=[];this.flashes=[];this.width=1280;this.height=720;this.f=500;this.yaw=0;this.pitch=0;this.cursor={x:640,y:360};}resize(){}reset(){this.targets=[];this.flashes=[];this.yaw=0;this.pitch=0;this.cursor={x:640,y:360};}move(){}draw(){}aimError(){return miss?2:0;}}
 const window={Protocol:P,Crosshair:{...C,paint:(canvas,profile)=>{canvas.profile=profile;}},makeRange:(_id,mode,_preview,crosshair)=>{latestRange=new TestRange();latestRange.mode=mode;latestRange.crosshair=mode==='fps'?crosshair:null;return latestRange;},Aim:{...A,Range:TestRange},scrollTo(){},addEventListener(k,f){(windowEvents.get(k)||windowEvents.set(k,[]).get(k)).push(f);}};
 const context=vm.createContext({window,document:doc,localStorage:{getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v;},removeItem:k=>delete data[k]},performance:{now:()=>time},requestAnimationFrame:f=>{raf=f;},matchMedia:query=>({matches:query==='(any-pointer: fine)'}),setTimeout:()=>1,clearTimeout(){},navigator:{clipboard:{writeText:async()=>{}}},crypto:crypto.webcrypto,console,Blob,URL});
 vm.runInContext(fs.readFileSync('./dist/app.js','utf8').replace(/\}\)\(\);\s*$/, 'window.testReport=report;})();'),context);
 async function ready(){startButtons.find(b=>b.dataset.start===duration).onclick();await $('prepare-start').onclick({isTrusted:true,pointerType:''});}
 async function space(repeat=false){let prevented=false;for(const f of events.get('keydown')||[])await f({key:' ',code:'Space',repeat,preventDefault(){prevented=true;}});for(let i=0;i<8;i++)await Promise.resolve();return prevented;}
 async function start(){await ready();await space();}
 async function measureDistance(...readings){
  for(const movementX of readings){
   time+=600;
   await $('cal-start').onclick();
   for(const f of events.get('mousemove')||[])f({movementX,movementY:0});
   time+=600;
   for(const f of events.get('mousedown')||[])f({button:0});
  }
 }
 function tick(){time+=1000/60;raf(time);if(Math.round(time/(1000/60))%12===0)(events.get('mousedown')||[]).forEach(f=>f({button:0}));}
 async function finish(){for(let n=0;n<120000;n++){tick();if($('report').hidden===false)return JSON.parse(data['zhundian-v2-history'])[0];if(!$('arena-overlay').hidden&&!$('overlay-action').disabled&&$('overlay-action').onclick)await space();}throw Error('session did not finish');}
 function pause(){doc.hidden=true;(events.get('visibilitychange')||[]).forEach(f=>f());doc.hidden=false;paused=true;}
 return{$,data,ready,space,start,measureDistance,tick,finish,pause,events,document:doc,report:window.testReport,get range(){return latestRange;},get time(){return time;}};
}

(async()=>{
 const imported=harness();
 const submit=()=>imported.$('crosshair-form').onsubmit({preventDefault(){}});
 imported.$('crosshair-code').value=customCrosshair;submit();
 assert.equal(imported.$('crosshair-preview').profile.code,customCrosshair);
 imported.$('crosshair-code').value='junk';submit();
 assert.match(imported.$('crosshair-status').textContent,/代码无效/);
 assert.equal(imported.$('crosshair-preview').profile.code,customCrosshair);
 await imported.start();
 assert.equal(imported.range.crosshair.code,customCrosshair);
 assert.equal(JSON.parse(imported.data['zhundian-v2-session']).config.crosshairCode,customCrosshair);
 const alternate='0;P;c;7';
 const resumed=harness({storage:{...imported.data,'zhundian-v2-crosshair':JSON.stringify(alternate)}});
 resumed.$('resume-btn').onclick();
 assert.equal(resumed.$('crosshair-code').disabled,true);
 assert.equal(resumed.$('crosshair-preview').profile.code,customCrosshair);
 resumed.$('prepare-start').onclick({isTrusted:true,pointerType:'mouse'});
 assert.equal(resumed.range.crosshair.code,customCrosshair);
 assert.equal(JSON.parse(resumed.data['zhundian-v2-crosshair']),alternate);
 const remembered=harness({storage:{'zhundian-v2-crosshair':imported.data['zhundian-v2-crosshair']}});
 await remembered.ready();
 assert.equal(remembered.$('crosshair-code').value,customCrosshair);
 remembered.$('crosshair-reset').onclick();
 assert.equal(remembered.$('crosshair-preview').profile,C.defaultPreview);
 assert.equal(JSON.parse(remembered.data['zhundian-v2-crosshair']),null);
 console.log('PASS: static crosshair decoding, invalid-code handling, persistence, session lock and reset.');
 const distance=harness({duration:'deep'});
 await distance.ready();
 assert.match(distance.$('cal-status').textContent,/未测量/);
 assert.equal(distance.$('cal-warning').hidden,true);
 assert.equal(distance.$('arena').hidden,false);
 const calibration=harness({duration:'deep'});
 calibration.$('cal-open').onclick();
 await calibration.measureDistance(2564,2564,2564);
 assert.match(calibration.$('cal-message').textContent,/18\.6%/);
 assert.match(calibration.$('cal-status').textContent,/校准异常.*256\.4/);
 assert.equal(calibration.$('cal-warning').hidden,false);
 assert.match(calibration.$('cal-warning').textContent,/核对鼠标 DPI/);
 calibration.$('cal-dialog').close();
 const reopened=harness({duration:'deep',storage:calibration.data});
 await reopened.ready();
 assert.equal(reopened.$('arena').hidden,true);
 assert.equal(reopened.data['zhundian-v2-session'],undefined);
 assert.equal(reopened.$('cal-dialog').open,true);
 assert.match(reopened.$('cal-message').textContent,/18\.6%/);
 const initialSettings=calibration.data['zhundian-v2-settings'];
 const badCalibration=JSON.parse(initialSettings).cal;
 const interrupted=P.create({dpi:800,duration:'deep',mode:'fps',cal:badCalibration},1,'legacy-calibration','2026-01-01');
 const prior=harness({storage:{'zhundian-v2-session':JSON.stringify(interrupted)}});
 prior.$('resume-btn').onclick();
 assert.match(prior.$('cal-warning').textContent,/本场不会给出灵敏度建议/);
 prior.$('prepare-start').onclick({isTrusted:true,pointerType:'mouse'});
 assert.equal(prior.$('arena').hidden,false);
 const resumedSession=JSON.parse(prior.data['zhundian-v2-session']);
 assert.equal(resumedSession.id,interrupted.id);
 assert.equal(P.analysis(resumedSession).calBad,true);
 const flatCalibration=harness({storage:{'zhundian-v2-settings':JSON.stringify({...JSON.parse(initialSettings),mode:'flat'})}});
 await flatCalibration.ready();
 assert.equal(flatCalibration.$('arena').hidden,false);
 assert.match(flatCalibration.$('cal-status').textContent,/校准异常/);
 const skipped=harness({duration:'deep',storage:{'zhundian-v2-settings':initialSettings}});
 await skipped.ready();
 skipped.$('cal-clear').onclick();
 skipped.$('cal-dialog').close();
 assert.equal(skipped.$('cal-warning').hidden,true);
 await skipped.ready();
 assert.equal(skipped.$('arena').hidden,false);
 assert.equal(JSON.parse(skipped.data['zhundian-v2-session']).config.cal,null);
 await reopened.measureDistance(3150,3150,3150);
 assert.match(reopened.$('cal-status').textContent,/校准通过/);
 assert.equal(reopened.$('cal-warning').hidden,true);
 reopened.$('cal-dialog').close();
 await reopened.ready();
 assert.equal(reopened.$('arena').hidden,false);
 assert.equal(P.calibrationIssue({...badCalibration,cv:.2}), 'spread');
 assert.equal(P.calibrationIssue({...badCalibration,raw:false}), 'raw');
 console.log('PASS: calibration warnings survive reopening, flag an 18.6% DPI mismatch before entry, and allow remeasurement, skipping, flat mode and existing-session recovery.');
 const fullscreen=harness();
 await fullscreen.ready();
 const fullscreenButton=fullscreen.$('arena-fullscreen');
 assert.equal(fullscreenButton.hidden,false);
 await fullscreenButton.click();
 assert.equal(fullscreen.document.fullscreenElement,fullscreen.document.documentElement);
 assert.equal(fullscreenButton.textContent,'退出全屏');
 assert.equal(fullscreen.$('arena-overlay').hidden,false);
 assert.equal(fullscreen.range.targets.length,0);
 await fullscreen.space();
 for(let i=0;i<1300&&fullscreen.$('arena-overlay').hidden;i++)fullscreen.tick();
 assert.match(fullscreen.$('overlay-title').textContent,/正式/);
 await fullscreen.space();
 for(let i=0;i<60;i++)fullscreen.tick();
 const beforeExit=JSON.parse(fullscreen.data['zhundian-v2-session']);
 for(const handler of fullscreen.events.get('keydown'))handler({key:'Escape',preventDefault(){}});
 assert.equal(fullscreen.document.fullscreenElement,null);
 assert.equal(fullscreenButton.textContent,'全屏');
 assert.match(fullscreen.$('overlay-desc').textContent,/已退出全屏/);
 const pausedInFullscreen=JSON.parse(fullscreen.data['zhundian-v2-session']);
 assert.deepEqual(pausedInFullscreen.records,beforeExit.records);
 assert.equal(pausedInFullscreen.index,beforeExit.index);
 assert.equal(pausedInFullscreen.pauses,beforeExit.pauses+1);
 await fullscreen.space();
 assert.equal(fullscreen.$('arena-overlay').hidden,true);
 await fullscreen.$('pause-btn').click();
 await fullscreenButton.click();
 await fullscreen.space();
 fullscreen.document.exitPointerLock();
 assert.equal(fullscreen.document.fullscreenElement,null);
 assert.match(fullscreen.$('overlay-desc').textContent,/已退出全屏/);
 await fullscreenButton.click();
 await fullscreen.$('overlay-exit').click();
 assert.equal(fullscreen.document.fullscreenElement,null);
 assert.equal(fullscreen.$('arena').hidden,true);
 assert.deepEqual(JSON.parse(fullscreen.data['zhundian-v2-session']).records,beforeExit.records);
 console.log('PASS: fullscreen keeps the Space gate, exits on Escape or pointer release, and preserves completed segments.');
 const manual=harness();await manual.ready();const initialClock=manual.$('hud-total').textContent;for(let i=0;i<180;i++)manual.tick();assert.equal(manual.range.targets.length,0);assert.equal(manual.$('hud-total').textContent,initialClock);assert.equal(manual.$('shot-feedback').textContent,'');await manual.space(true);assert.equal(manual.range.targets.length,0,'held Space must not launch');assert.equal(await manual.space(),true);assert.equal(manual.range.targets.length,1,'first target appears on Space, not after a delay');
 for(let i=0;i<1300&&manual.$('arena-overlay').hidden;i++)manual.tick();assert.equal(manual.$('arena-overlay').hidden,false);assert.match(manual.$('overlay-title').textContent,/正式/);assert.equal(manual.range.targets.length,0);const waitingClock=manual.$('hud-total').textContent;for(let i=0;i<300;i++)manual.tick();assert.equal(manual.$('hud-total').textContent,waitingClock,'ready time cannot consume a test');assert.equal(manual.range.targets.length,0);await manual.space();assert.equal(manual.range.targets.length,1);(manual.events.get('mousedown')||[]).forEach(f=>f({button:0}));assert.equal(manual.$('shot-feedback').textContent,'命中','the very first formal shot must work');assert.match(manual.$('hud-stage').textContent,/瞄准/);
 const legacy='[{"id":"legacy","finished":"2026-11-16","config":{"dpi":800,"mode":"fps"},"rounds":[]}]';
 const quick=harness({storage:{'zhundian-v1-history':legacy}});await quick.start();for(let i=0;i<300;i++)quick.tick();quick.pause();assert.match(quick.$('overlay-title').textContent,/暂停/);await quick.$('overlay-action').onclick();const q=await quick.finish();assert.equal(q.records.length,9);assert.equal(q.pauses,1);assert.equal(q.input.raw,true);assert.ok(quick.time>=185000&&quick.time<187000);assert.equal(quick.data['zhundian-v1-history'],legacy);assert.equal(quick.data['zhundian-v2-session'],undefined);assert.match(quick.$('report').innerHTML,/优先试用值/);assert.equal(q.verificationMode,'performance');assert.equal(new Set(q.records.filter(r=>r.phase==='verify').map(r=>r.sens)).size,3);assert.equal(P.analysis(q).eligible,true);if(process.argv.includes('--render-fixture'))fs.writeFileSync('dist/qa-report.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>修复验收样例</title><link rel="stylesheet" href="./style.css"><body><div style="padding:14px;text-align:center;background:#493c20;color:#ffdfa0">界面验收样例 · 模拟数据，并非玩家实测推荐</div><main id="report" class="page">'+quick.$('report').innerHTML+'</main></body></html>');
 const continuous=harness();await continuous.start();continuous.tick();continuous.range.yaw=.12;continuous.range.pitch=.04;const first=continuous.range.targets[0];(continuous.events.get('mousedown')||[]).forEach(f=>f({button:0}));assert.equal(continuous.range.yaw,.12);assert.equal(continuous.range.pitch,.04);assert.equal(continuous.range.targets.length,1);assert.notEqual(continuous.range.targets[0],first,'next target exists immediately on shot completion');
 const old={...q,version:'2.0.0',model:{...q.model,count:45,directions:8,spread:.231,gain:.848,reliable:false},records:q.records.map(r=>r.phase==='verify'?{...r,sens:.408}:r)};assert.equal(P.analysis(old).reference,true);assert.equal(P.analysis(old).eligible,false);continuous.report(old);assert.match(continuous.$('report').innerHTML,/旧版已测设置/);assert.match(continuous.$('report').innerHTML,/0.408/);assert.match(continuous.$('report').innerHTML,/重新做3分钟比较/);
 const legacyDeep=P.create({dpi:800,duration:'deep',mode:'fps'},17,'legacy-deep','2026-12-03');
 legacyDeep.version='2.2.0';
 delete legacyDeep.validationCandidateCount;
 const resumeLegacy=harness({storage:{'zhundian-v2-session':JSON.stringify(legacyDeep)}});
 resumeLegacy.$('resume-btn').onclick();
 assert.equal(resumeLegacy.$('selected-time').textContent,'约20分钟');
 resumeLegacy.$('prepare-start').onclick({isTrusted:true,pointerType:'mouse'});
 await resumeLegacy.space();
 assert.equal(resumeLegacy.$('hud-total').textContent,'20:00');
 const deep=harness({duration:'deep'});await deep.start();
 assert.equal(deep.$('selected-time').textContent,'约22分钟');
 assert.equal(deep.$('hud-total').textContent,'22:00');
 const d=await deep.finish();assert.equal(d.records.length,31);assert.equal(d.records.filter(r=>r.phase==='validate').length,6);assert.equal(d.records.filter(r=>r.phase==='rest').length,2);assert.ok(deep.time>=1320000&&deep.time<1325000);assert.match(deep.$('report').innerHTML,/比较依据/);assert.match(deep.$('report').innerHTML,/22分钟深入验证/);
 const flat=harness({mode:'flat'});await flat.start();await flat.finish();assert.match(flat.$('report').innerHTML,/不输出游戏设置/);assert.doesNotMatch(flat.$('report').innerHTML,/id="copy-value"/);
 const fallback=harness({raw:false});await fallback.start();const f=await fallback.finish();assert.equal(f.input.raw,false);assert.match(fallback.$('report').innerHTML,/暂不生成设置建议/);
 const poor=harness({miss:true});await poor.start();await poor.finish();assert.match(poor.$('report').innerHTML,/暂不锁定推荐值/);
 const invalid=harness();await invalid.start();invalid.$('dpi').value='0';invalid.$('prepare-start').onclick({isTrusted:true,pointerType:''});assert.match(invalid.$('prepare-error').textContent,/100–32000/);
 console.log('PASS: DPI conversion, known gain recovery, unreliable-data rejection, speed/accuracy/timeout scoring, smooth seeded tracking, exact 180s/1320s schedules at 6 DPIs, Space start, held-key suppression, no targets or timer before Space, manual stage transitions, first formal shot, controller quick/deep completions, noisy-model 3-candidate fallback, immediate next target and continuous camera, honest old-report handling, 2 mandatory rests, pause restart, local persistence, legacy preservation, flat isolation and raw-input fallback.');
 console.log('Controller simulated durations:',Math.round(quick.time/1000)+'s quick with 5s restart;',Math.round(deep.time/1000)+'s deep including rests. These are logic simulations, not physical mouse validation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
