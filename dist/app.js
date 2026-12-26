(function(){'use strict';
const $=id=>document.getElementById(id),P=window.Protocol,A=window.Aim,C=window.Crosshair,KEY='zhundian-v2',SESSION=KEY+'-session',TUNE_SESSION=KEY+'-tune-session',TUNE_ORIGINAL=KEY+'-tune-original',CROSSHAIR=KEY+'-crosshair';
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}};
// Diagnostics are optional and must never interrupt entry, scoring, or saving.
const stats=(action,...args)=>{try{window.ZhundianStats?.[action](...args);}catch{}};
let toastTimer,settings={dpi:800,duration:'deep',mode:'fps',sound:true,cal:null,...read(KEY+'-settings',{})},history=read(KEY+'-history',[]),legacy=read('zhundian-v1-history',[]),view='home',active=null,run=null,range=null,preview=window.makeRange('preview','fps',true),purpose=null,raw=false,pendingResume=false,capturePending=false,lastFrame=performance.now(),previewFrame=0,hudAt=0,feedbackUntil=0,stageUntil=0,audio=null,calTrials=[],calCapture=null,calGuard=0;
settings.combat??=settings.mode==='fps';
if(!Array.isArray(history))history=[];if(!Array.isArray(legacy))legacy=[];
const pad=n=>String(n).padStart(2,'0'),clock=s=>{const n=Math.ceil(Math.max(0,s-1e-6));return pad(Math.floor(n/60))+':'+pad(n%60);},fmt=n=>Number(n).toFixed(3),when=d=>new Date(d).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const durationName=duration=>duration==='quick'?'快速测定':duration==='tune'?'常用灵敏度微调':'深入验证';
// The existing three slots keep their original keys, including the legacy 24-minute combat run.
const sessionKey=(duration,combat=settings.combat)=>duration==='tune'
 ? (combat?KEY+'-combat-tune':TUNE_SESSION)
 : (combat?KEY+'-combat':SESSION);
const resumeSlots=[[sessionKey('deep',true),'combat-'],[sessionKey('tune',true),'combat-tune-'],[SESSION,''],[TUNE_SESSION,'tune-']];
function sessionLabel(session){
 const duration=session.config.duration;
 return P.durationSeconds(duration,session)/60+'分钟'+durationName(duration)+(session.config.combat?' · 持枪人物':'');
}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4000);}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{toast('浏览器未允许保存，当前挑战仍可继续。');return false;}}
function persist(){write(KEY+'-settings',settings);}
function show(name){if(view==='prepare')cancelEntry();view=name;['home','prepare','history','report'].forEach(v=>$(v).hidden=v!==name);document.querySelectorAll('[data-go]').forEach(b=>b.classList.toggle('active',b.dataset.go===name||(name==='prepare'&&b.dataset.go==='home')));window.scrollTo(0,0);if(name==='home')preview.resize();if(name==='history')renderHistory();}
function calibrationMessage(cal){
 switch(P.calibrationIssue(cal)){
  case 'raw':return '浏览器未确认原始鼠标输入。请用电脑 Chrome 或 Edge 重新测量。';
  case 'spread':return '三次测量波动超过 10%。请沿水平线单向移动 10 厘米，重新测量三次。';
  case 'dpi':{
   const difference=(Math.abs(cal.ratio-1)*100).toFixed(1);
   return '实测 '+cal.countsPerCm.toFixed(1)+' 单位/cm，与 '+cal.dpi+' DPI 的预期相差约 '+difference+'%。请核对鼠标 DPI，再重新测量。';
  }
  default:return '';
 }
}
function renderCalibrationStatus(saved){
 const cal=settings.cal?.dpi===settings.dpi?settings.cal:null;
 const message=calibrationMessage(cal),status=$('cal-status');
 const label=message?'校准异常':'校准通过';
 status.textContent=cal?label+' · '+cal.countsPerCm.toFixed(1)+' 单位/cm':'未测量';
 status.classList.toggle('danger',!!message);
 $('cal-recommend').hidden=!!cal;

 const resumedConfig=pendingResume?saved?.config:null;
 const savedIssue=resumedConfig?.mode==='fps'&&P.calibrationIssue(resumedConfig.cal);
 const needsCalibration=!pendingResume&&settings.mode==='fps'&&!!message;
 const notice=$('cal-warning');
 notice.textContent=savedIssue?'这场挑战开测时的校准异常。继续可查看成绩，但本场不会给出灵敏度建议。要获得建议，请返回首页重新开始。'
  :needsCalibration?message+' 也可以清除记录，按填写的 DPI 开始测试。':message;
 notice.hidden=!notice.textContent;
 $('prepare-start').textContent=needsCalibration?'处理校准后进入':savedIssue?'继续挑战（仅查看成绩）':'进入靶场';
 $('capture-help').hidden=needsCalibration;
}
// Display density is a local preference, independent of saved test conditions.
const QUALITY=KEY+'-character-quality';
let quality=read(QUALITY,'hd')==='smooth'?'smooth':'hd';
let probe=null,probeResult=null,liveWindow=null,alertAcknowledged=false;
$('overlay-desc').insertAdjacentHTML('afterend',
 '<div id="probe-meter" hidden><progress id="probe-progress" max="5" value="0" aria-label="流畅度检测进度"></progress><span id="probe-time"></span></div>'+
 '<div id="probe-result" role="status" hidden></div>'+
 '<div id="pause-quality" class="range-quality" role="group" aria-label="人物靶画质" hidden>'+
 '<b>靶场画质</b><button type="button" data-quality="hd">高清</button>'+
 '<button type="button" data-quality="smooth">流畅</button></div>'+
 '<div id="probe-actions" hidden><button type="button" id="probe-retry">重新检测 5 秒</button>'+
 '<button type="button" id="probe-classic">改用经典红球</button></div>');
function renderQuality(){
 $('prepare-quality').hidden=!settings.combat;
 for(const b of document.querySelectorAll('[data-quality]')){
  b.setAttribute('aria-pressed',String(b.dataset.quality===quality));
 }
}
for(const b of document.querySelectorAll('[data-quality]'))b.onclick=()=>{
 if(quality===b.dataset.quality||probe)return;
 quality=b.dataset.quality;
 write(QUALITY,quality);
 renderQuality();
 if(active?.config.combat&&(!run||run.paused)){
  range.setQuality(quality);
  alertAcknowledged=false;
  if(!run||probeResult)startProbe();
  else{
   probeResult=null;
   $('probe-result').hidden=true;
   $('overlay-action').focus({preventScroll:true});
  }
 }
};
// A saved run keeps its own backdrop, independently of the last choice for new tests.
const BG_KEY=KEY+'-classic-background';
const validBackground=value=>value==='sand'||value==='mist'?value:'original';
let preferredBackground=validBackground(read(BG_KEY,null)),background=preferredBackground;
const backgroundButtons=document.querySelectorAll('[data-bg]');
function renderBackground(){
 $('classic-backgrounds').hidden=!!settings.combat;
 for(const b of backgroundButtons){
  b.disabled=pendingResume;
  b.setAttribute('aria-pressed',String(b.dataset.bg===background));
 }
}
for(const b of backgroundButtons)b.onclick=()=>{
 if(pendingResume||settings.combat||background===b.dataset.bg)return;
 preferredBackground=background=validBackground(b.dataset.bg);
 write(BG_KEY,preferredBackground);
 renderBackground();
};
function refreshAppearance(){
 renderQuality();
 renderBackground();
 const combat=!!settings.combat;
 $('prepare').classList.toggle('character-look',combat);
 for(const b of document.querySelectorAll('[data-look]')){
  b.setAttribute('aria-pressed',String((b.dataset.look==='combat')===combat));
  b.disabled=pendingResume;
 }
 for(const b of document.querySelectorAll('[data-mode]')){
  b.disabled=pendingResume||(combat&&b.dataset.mode==='flat');
 }
 $('appearance-title').textContent=pendingResume?'当前靶场':'选择靶场';
 $('appearance-help').textContent=pendingResume?'续测沿用原靶场。换靶场请回首页新开测试。':'点击下方切换，两种靶场的计分规则相同。';
 document.querySelector('.guide-click + b').textContent=combat?'左键点头，每靶一枪':'左键点目标';
 document.querySelector('.guide-track + b').textContent=combat?'跟住头部，不用开枪':'准星跟住橙球';
 $('sound-label').textContent=combat?'枪声与爆头音效':'轻量命中音效';
}
function refresh(){
 refreshAppearance();
 $('dpi').value=settings.dpi;$('sound').checked=settings.sound;
 document.querySelectorAll('[data-dpi]').forEach(b=>{b.classList.toggle('selected',Number(b.dataset.dpi)===settings.dpi);b.setAttribute('aria-pressed',Number(b.dataset.dpi)===settings.dpi);});
 document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('selected',b.dataset.mode===settings.mode);b.setAttribute('aria-pressed',b.dataset.mode===settings.mode);});
 $('mode-help').textContent=settings.combat?'持枪人物使用第一人称视角。平面体验可在经典红球中选择。':settings.mode==='fps'?'第一人称用于生成可映射到游戏的设置建议。':'平面模式只供体验和观察控制表现，不换算为游戏灵敏度。';
 const duration=settings.duration,quick=duration==='quick',tune=duration==='tune';
 const resumed=pendingResume?read(sessionKey(duration),null):null;
 const minutes=P.durationSeconds(duration,resumed)/60;
 $('selected-title').textContent=durationName(duration);
 $('selected-time').textContent='约'+minutes+'分钟';
 $('prepare-title').textContent=resumed?(tune?'继续微调':'继续测试'):'准备好，就开打。';
 $('prepare-intro').textContent=resumed?
  '请保持 '+resumed.config.dpi+' DPI。'+(resumed.config.mode==='fps'?'可重新导入准星或调整颜色。':'沿用本场的平面模式。'):
  tune?'选择靶场，填写鼠标 DPI 和常用灵敏度。':'选择靶场，确认鼠标 DPI 后开始测试。';
 $('prepare-aim-tip').hidden=quick||pendingResume;
 $('original-sens-fields').hidden=!tune;
 $('original-sens').disabled=pendingResume;
 $('prepare-explanation').textContent=quick?'约3分钟操作时长；每段按空格开始，等待及暂停重测时间另计。':'约'+minutes+'分钟包含两次休息。开测前的 5 秒流畅度检测、等待与暂停时间另计。';
 const phaseLabels={warm:'热身',coarse:'粗筛',rest:'休息',fine:'细测',validate:'验证'};
 $('prepare-flow').innerHTML=quick?'<strong>挑战预览 · 3分钟</strong><span><b>20s</b>独立练习</span><span>→</span><span><b>100s</b>瞄准与跟随分析</span><span>→</span><span><b>60s</b>短验证</span>':
  '<strong>挑战预览 · '+minutes+'分钟</strong>'+P.comparisonStages(duration,resumed).map(({phase,seconds},index)=>'<span>'+(index?'→ ':'')+phaseLabels[phase]+seconds/60+'分</span>').join('');
 $('history-count').textContent=history.length+legacy.length;
 renderCalibrationStatus(resumed);
 for(const [key,prefix] of resumeSlots){
  const saved=read(key,null);
  $(prefix+'resume-banner').hidden=!saved;
  if(!saved)continue;
  const c=saved.config;
  const minutes=P.durationSeconds(c.duration,saved)/60;
  const label=c.combat?'持枪人物':'经典红球';
  const sensitivity=c.duration==='tune'?' · 原档 '+fmt(c.originalSens):'';
  const progress=saved.index?'已完成 '+saved.index+' 段，当前段从头开始':'从第一段开始';
  $(prefix+'resume-title').textContent=minutes+' 分钟'+durationName(c.duration)+' · '+label;
  $(prefix+'resume-desc').textContent=c.dpi+' DPI'+sensitivity+' · '+progress;
  $(prefix+'restart-session').hidden=c.duration==='quick';
 }
}
function config(){const n=Number($('dpi').value);if(!Number.isInteger(n)||n<100||n>32000)throw Error('请填写100–32000之间的整数DPI，并与鼠标软件保持一致。');if(n!==settings.dpi)settings.cal=null;settings.dpi=n;settings.sound=$('sound').checked;persist();return JSON.parse(JSON.stringify(settings));}
const COLOR_KEY=CROSSHAIR+'-color';
let savedCrosshair=C.parse(read(CROSSHAIR,null)),savedColor=C.colorOverride(read(COLOR_KEY,null));
let currentCrosshair=savedCrosshair,currentColor=savedColor,resumeId;
const swatches=document.querySelectorAll('[data-reticle-color]');
function previewCrosshair(){
 const profile=C.withColor(currentCrosshair,currentColor)??C.defaultPreview;
 const color=profile.color.toLowerCase();
 $('crosshair-color').value=color;
 $('crosshair-hex').textContent=color.toUpperCase();
 $('crosshair-sample').style.backgroundColor=color;
 $('crosshair-color-reset').disabled=!currentColor;
 $('crosshair-reset').hidden=!currentCrosshair&&!currentColor;
 for(const button of swatches)button.setAttribute('aria-pressed',String(button.dataset.reticleColor===color));
 C.paint($('crosshair-preview'),profile,112,48);
}
function showCrosshair(profile,color,message){
 currentCrosshair=profile;
 currentColor=C.colorOverride(color);
 const input=$('crosshair-code');
 input.value=profile?.code??'';
 input.removeAttribute('aria-invalid');
 $('crosshair-status').textContent=message;
 previewCrosshair();
}
function applyCrosshair(config){
 config.crosshairCode=currentCrosshair?.code;
 if(currentColor)config.crosshairColor=currentColor;
 else delete config.crosshairColor;
}
function saveCrosshair(message){
 let saved;
 if(pendingResume){
  // Read the latest progress, never replace a different run in this slot.
  const key=sessionKey(settings.duration);
  const session=read(key,null);
  if(!session||session.id!==resumeId){
   $('crosshair-status').textContent='进度已变化，请返回首页重新选择测试。';
   return;
  }
  applyCrosshair(session.config);
  saved=write(key,session);
 }else{
  savedCrosshair=currentCrosshair;
  savedColor=currentColor;
  saved=write(CROSSHAIR,savedCrosshair?.code??null)&&write(COLOR_KEY,savedColor);
 }
 $('crosshair-status').textContent=message+(saved?(pendingResume?' · 仅用于本场':' · 已保存'):' · 本次生效，浏览器未能保存');
}
$('crosshair-form').onsubmit=event=>{
 event.preventDefault();
 const input=$('crosshair-code'),profile=C.parse(input.value);
 if(!profile){
  input.setAttribute('aria-invalid','true');
  $('crosshair-status').textContent='准星代码无效，请粘贴从游戏复制的完整代码。';
  return;
 }
 showCrosshair(profile,null,'');
 saveCrosshair('准星已导入');
};
$('crosshair-reset').onclick=()=>{
 showCrosshair(null,null,'');
 saveCrosshair('已恢复默认准星');
 $('crosshair-code').focus();
};
function setCrosshairColor(color,save=true){
 currentColor=C.colorOverride(color);
 previewCrosshair();
 if(save)saveCrosshair(currentColor?'颜色已更新':'已还原准星原色');
}
for(const button of swatches)button.onclick=()=>setCrosshairColor(button.dataset.reticleColor);
$('crosshair-color').oninput=e=>setCrosshairColor(e.target.value,false);
$('crosshair-color').onchange=e=>setCrosshairColor(e.target.value);
$('crosshair-color-reset').onclick=()=>setCrosshairColor(null);
// A visit to the preparation page owns one job. Never let a late response
// reopen the arena after a switch to classic or a return to the home screen.
let combatLoad,entry,combatSurface,importRetry=0;
const combatBuild='cold1';
const primaryImages=new Map();
const loadMessages={
 load_timeout:'等待人物靶资源已超过 45 秒。请检查网络后重试。',
 load_webgl:'浏览器未能启动 3D 图形（WebGL 2）。请开启图形加速并重启浏览器。',
 load_module:'未能下载人物靶程序，请检查网络后重试。',
 load_image:'未能加载人物或枪械图片，请检查网络后重试。',
 load_render:'人物靶画面初始化失败，请重试或重启浏览器。'
};
function loadFailure(reason){return Object.assign(Error(loadMessages[reason]),{reason});}
function combatCanvas(){
 if(combatSurface&&!combatSurface.gl.isContextLost())return combatSurface.canvas;
 const canvas=document.createElement('canvas');
 // Reuse the tested context in Three instead of allocating a second one.
 for(const antialias of [true,false]){
  try{
   const gl=canvas.getContext('webgl2',{antialias,alpha:true});
   if(gl&&!gl.isContextLost()){
    combatSurface={canvas,gl};
    return canvas;
   }
  }catch{/* Try again without multisampling. */}
 }
 throw loadFailure('load_webgl');
}
function abortableDelay(ms,signal){
 return new Promise(resolve=>{
  const timer=setTimeout(done,ms);
  function done(){
   clearTimeout(timer);
   signal.removeEventListener('abort',done);
   resolve();
  }
  signal.addEventListener('abort',done,{once:true});
 });
}
async function retryAsset(job,reason,fetchAsset,optional=false){
 const signal=job.controller.signal;
 const delays=[400,1000,2200];
 for(let i=0;!signal.aborted;i++){
  try{return await fetchAsset(i);}
  catch{
   if(signal.aborted||i===delays.length)break;
   if(!optional)job.progress('连接中断，正在重试 '+(i+1)+'/3');
   await abortableDelay(delays[i],signal);
  }
 }
 throw loadFailure(reason);
}
async function combatImage(job,name,optional=false){
 if(primaryImages.has(name))return primaryImages.get(name);
 const signal=job.controller.signal;
 const image=await retryAsset(job,'load_image',async attempt=>{
  const img=new Image();
  img.fetchPriority=optional?'low':'high';
  const cancel=()=>img.removeAttribute('src');
  const timer=optional?setTimeout(cancel,12000):null;
  signal.addEventListener('abort',cancel,{once:true});
  try{
   img.src='./trial3d/'+name+'.png?v=frames1'+(attempt?'&retry='+attempt:'');
   await img.decode();
   if(signal.aborted||!img.naturalWidth)throw Error();
   return img;
  }finally{
   clearTimeout(timer);
   signal.removeEventListener('abort',cancel);
  }
 },optional);
 if(!optional&&!signal.aborted)primaryImages.set(name,image);
 return image;
}
function discardRenderer(){
 combatLoad?.controller.abort();
 combatLoad=null;
 combatSurface=null;
 importRetry++;
}
// A settings edit invalidates only the request made with the old values.
// Reuse the pending assets for the next click.
function invalidateSettings(){
 if(!entry||active)return;
 entry=null;
 $('prepare-start').disabled=false;
 renderCalibrationStatus(pendingResume?read(sessionKey(settings.duration),null):null);
 toast('设置已更新，请再次点击进入靶场。');
}
$('prepare').addEventListener('input',invalidateSettings);
$('prepare').addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(button&&button.id!=='prepare-start'&&button.id!=='load-classic'&&!button.dataset.look)invalidateSettings();
},true);
function cancelEntry(){
 entry=null;
 $('prepare-start').disabled=false;
 $('load-classic').hidden=true;
 if(combatLoad&&!combatLoad.ready){
  clearTimeout(combatLoad.timer);
  clearTimeout(combatLoad.slow);
  combatLoad.controller.abort();
  combatLoad=null;
 }
 $('capture-help').textContent='进入后先检测 5 秒流畅度，再按空格开始。';
}
function warmCombat(){
 if(!settings.combat)return;
 const readyText='人物靶加载完成 100% · 进入后先检测 5 秒流畅度。';
 if(combatLoad?.ready&&combatSurface.gl.isContextLost())discardRenderer();
 if(combatLoad){
  if(combatLoad.ready){
   $('capture-help').textContent=readyText;
   if(settings.sound)combatLoad.module.loadSounds();
  }
  return combatLoad;
 }
 $('load-classic').hidden=true;
 const job=combatLoad={controller:new AbortController()};
 const current=()=>combatLoad===job;
 let completed=0;
 job.progress=(label='人物靶加载中')=>{
  if(!current()||job.ready)return;
  const percent=completed*25;
  $('capture-help').innerHTML='<progress aria-label="人物靶加载进度" max="100" value="'+percent+'" style="max-width:32%;height:.45em;vertical-align:middle;accent-color:var(--red)"></progress>　'+label+' '+percent+'%';
 };
 function received(resource){completed++;job.progress();return resource;}
 function fail(reason){
  if(!current()||job.ready)return;
  if(reason==='load_render'||reason==='load_webgl')combatSurface=null;
  if(!job.module||!combatSurface)importRetry++;
  cancelEntry();
  renderCalibrationStatus(pendingResume?read(sessionKey(settings.duration),null):null);
  showLoadError(reason);
 }
 job.timer=setTimeout(()=>fail('load_timeout'),45000);
 job.slow=setTimeout(()=>{
  if(!current()||job.ready)return;
  job.progress('加载较慢，仍在连接');
  offerClassic();
 },8000);
 job.progress();
 job.promise=(async()=>{
  try{
   const surface=combatCanvas();
   const program=retryAsset(job,'load_module',async()=>{
    // Each build is a single self-contained ES module. A new URL also
    // recovers when the browser caches a failed dynamic import.
    const revision=importRetry;
    try{
     return await import('./trial3d/range.min.js?v='+combatBuild+(revision?'&retry='+revision:''));
    }catch(error){
     if(current())importRetry++;
     throw error;
    }
   }).then(module=>{job.module=module;return received(module);});
   const [module,gun,stand]=await Promise.all([
    program,combatImage(job,'weapon/0').then(received),combatImage(job,'actors/stand').then(received)
   ]);
   if(!current())return;
   if(combatSurface.gl.isContextLost())throw loadFailure('load_webgl');
   module.prepareResources(surface,gun,stand);
   if(combatSurface.gl.isContextLost())throw loadFailure('load_webgl');
   job.ready=true;
   $('capture-help').textContent=readyText;
   $('load-classic').hidden=true;
   // The sight, target and hit test are already usable. Animations and
   // sounds may finish in the background, or fail without blocking entry.
   module.loadAnimations(name=>combatImage(job,name,true));
   if(settings.sound)module.loadSounds();
  }catch(error){
   if(current())fail(error.reason||'load_render');
  }finally{
   clearTimeout(job.timer);
   clearTimeout(job.slow);
  }
 })();
 return job;
}
function prepare(duration,resume=false,originalSens){
 if(settings.combat)settings.mode='fps';
 delete settings.classicBackground;
 settings.duration=duration||settings.duration;pendingResume=resume;persist();
 const saved=resume?read(sessionKey(settings.duration),null):null;
 background=resume?validBackground(saved?.config.classicBackground):preferredBackground;
 if(settings.duration==='tune')$('original-sens').value=saved?.config.originalSens??originalSens??read(TUNE_ORIGINAL,'');
 refresh();$('prepare-error').hidden=true;
 resumeId=saved?.id;
 $('crosshair-panel').open=resume&&settings.mode==='fps';
 if(resume)showCrosshair(C.parse(saved?.config.crosshairCode),saved?.config.crosshairColor,settings.mode==='fps'?'准星改动仅对本场生效。':'准星仅用于第一人称靶场。');
 else showCrosshair(savedCrosshair,savedColor,'仅用于第一人称靶场。');
 show('prepare');
 warmCombat();
}
for(const b of document.querySelectorAll('[data-start]'))b.onclick=()=>prepare(b.dataset.start);
for(const b of document.querySelectorAll('[data-look]'))b.onclick=()=>{
 if(pendingResume||settings.combat===(b.dataset.look==='combat'))return;
 cancelEntry();
 settings.combat=b.dataset.look==='combat';
 if(settings.combat)settings.mode='fps';
 $('prepare-error').hidden=true;
 persist();refresh();
 warmCombat();
};
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>show(b.dataset.go);
for(const b of document.querySelectorAll('.brand'))b.onclick=e=>{e.preventDefault();show('home');};
for(const b of document.querySelectorAll('[data-dpi]'))b.onclick=()=>{const n=Number(b.dataset.dpi);if(settings.dpi!==n)settings.cal=null;settings.dpi=n;persist();refresh();};
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{settings.mode=b.dataset.mode;persist();refresh();};
$('dpi').onchange=()=>{try{config();refresh();$('prepare-error').hidden=true;}catch(e){$('prepare-error').textContent=e.message;$('prepare-error').hidden=false;}};
$('sound').onchange=()=>{settings.sound=$('sound').checked;persist();if(settings.sound&&settings.combat&&combatLoad?.ready)combatLoad.module.loadSounds();};
for(const [key,prefix] of resumeSlots){
 $(prefix+'resume-btn').onclick=()=>{const s=read(key,null);if(!s)return;settings={...s.config};prepare(settings.duration,true);};
 $(prefix+'restart-session').onclick=()=>{
  const s=read(key,null);
  if(!s||s.config.duration==='quick')return;
  confirmAction('重新开始这场测试？','进入新靶场时才会替换这场进度。其他进度和历史报告都将保留。',()=>{
   settings={...s.config};
   prepare(settings.duration,false,s.config.originalSens);
  });
 };
 $(prefix+'discard-session').onclick=()=>{confirmAction('放弃这场未完成的挑战？','只移除未完成的进度，已经完成的历史报告会保留。',()=>{localStorage.removeItem(key);refresh();});};
}
for(const b of document.querySelectorAll('dialog .close'))b.onclick=()=>b.closest('dialog').close();
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
function confirmAction(title,description,action){$('info-content').innerHTML=`<h2>${title}</h2><p>${description}</p><button class="primary" id="confirm-action" style="margin-top:20px">确认</button>`;$('info-dialog').showModal();$('confirm-action').onclick=()=>{action();$('info-dialog').close();};}
function method(){
 $('info-content').innerHTML=`<div class="eyebrow">METHOD / EXPERIMENTAL 2.5</div><h2>让建议有依据，也让限制看得见。</h2><p>准点是实验性的个人设置比较工具，尚未完成独立真人验证。它给出的是当前设备、状态与任务下的建议，不承诺唯一最优值或实战提升。</p><details><summary>旧版快速测定说明</summary><h3>首次动作估计与短验证</h3><p>20秒适应、80秒点击采样、20秒跟随观察，最后60秒比较测试起点与模型候选。没有原设置时，程序以约40cm/360°作为统一测试起点，这不是对个人的推荐。</p><p>记录全部命中、打空与超时。对每次动作寻找首次快速移动结束的位置，将它沿目标方向的投影与所需距离做鲁棒回归，估计系统性过冲或欠冲。模型候选约等于测试起点÷校准增益，单次调整限制在起点的70%–140%。这估计的是当前动作习惯，不是性能最优的证明。</p><p>模型至少需要18条可解析的首次动作、4种方向，并检查离散程度与前后段漂移。以上是工程阈值，未经人群校准。如果模型无法可靠解析，或模型候选与起点过于接近，剩余60秒自动改为低、中、高三候选各测两次，直接比较实际表现，不重复同一个起点伪装成对比。跟随滞后不直接用于反推灵敏度，避免把反应延迟误当成输入增益。</p><p>可靠且有明显调整方向时，起点与模型候选按A–B–B–A或B–A–A–B排列，每段15秒，由空格启动，第一枪正常计分。改用实际比较时，测试约为起点的0.8倍、1倍、1.25倍，每组两段各10秒，空格启动后直接计分；前后顺序对称，同区组共用目标序列。数值在测试中隐藏。</p></details><h3>24分钟：粗筛、细测、独立验证</h3><p>围绕约20–80cm/360°的5个起点交叉粗筛10分钟，休息1分钟。再用3档交叉细测6分钟，休息1分钟。最后用新目标交叉验证3档，共6分钟。细测保留粗筛第一、前两档的几何中点，以及根据粗筛第一档的首次动作轨迹估计的候选。轨迹档与中点相差不到4%时，用粗筛第二替换中点。轨迹样本不足、不够稳定或调整不到4%时，细测前两档和中点。</p><p>最终验证保留细测第一，通常同时比较第二和一个挑战档。挑战档优先用与前两档有区别的轨迹推算值，其次用几何中点。替换第二档的门槛取4分与前两档最大波动的两倍中的较大值。第一的领先超过门槛，且中点和轨迹档有足够区别时，就同时验证这两个新档位。两者相差不到4%时保留细测第二。</p><p>三个阶段每档各测两段，每段60秒。每段包含23秒小目标、23秒大幅度切换和14秒跟随。每区段先显示准备卡，按空格才开始出球、计时和判定。区段间等待不计入时长；无需手动改设置。深入验证按空格即开始正式粗筛。暂停与卡顿时间另计。</p><h3>20分钟常用灵敏度微调</h3><p>填写 DPI 和常用灵敏度。初筛比较原档与上下约10%，三阶段各测3档，各打两段60秒，中间各休息1分钟。细测保留原档和初筛表现最好的非原档，第三档用初筛胜者的可靠轨迹推算，或用两档几何中点。接近已有候选的档位会被跳过。</p><p>如果原档两轮都没排第一，且细测落后超过4分与两档最大波动两倍中的较大值，可把最终验证名额让给区别足够的新候选。最终验证使用新目标。没有直接比较支持调整时，建议继续用原档。</p><h3>计分同时考虑快与准</h3><p>每个目标只射击一次，打空也结束，约2秒不射击记超时。完成后直接换球，不设人工等待，也不逐枪重置视角；新的球相对于当前准星生成，在房间边界处向内安排。有效命中吞吐=命中数÷实际点击任务时间，任务命中率=命中数÷完整目标机会数（含超时）。比较分=100×(1−exp(−每秒命中/1.5))×√任务命中率。该曲线是可审计的初版启发式，未经科学验证。</p><p>跟随按准星在球内的时间占比与平均角度误差分别展示，不再直接用固定45/40/15权重混合成总分。最后优先比较同难度点击任务，并明确展示跟随变化。成功命中用时不是纯反应时间。</p><p>最终排序只依据最后验证阶段，各区段分数取中位数。波动以1.4826×MAD估计；差距未超过较大者（3分或两组波动）则视为接近。这是产品规则，不是显著性检验或“最佳值的置信区间”。至少两组候选各有两段、8次完整目标机会及3次命中时，可以给出排名较高的“优先试用值”。候选接近、波动较大或阶段间胜者变动时仍提供试用起点，但明确标注低把握，不把它写成已证实的最优值。候选范围保留在展开详情内。没有实际比较时，只能显示已测起点。</p><h3>输入与跟随路线</h3><p>请求不受系统加速影响的原始鼠标输入；浏览器未确认、帧间隔持续异常、测量距离异常时不输出可照填的建议。103°基准水平视野、16:9画面；其他比例保留黑边。采用约0.07°/count的社区常用不开镜换算系数，尚未在你的设备上完成游戏内转角验证。</p><p>橙球使用固定种子生成、速度受限的平滑变向路线；同区组分配相同路线难度，不是每次毫无约束地乱跑。最终验证使用新的种子。跟随开始半秒不计分。网页不模拟后坐力、急停、ADS、网络或实战判断。</p><h3>距离校准与记录</h3><p>10cm水平移动重复3次，用于核对网页有效位移及一致性。它不能区分传感器DPI偏差与浏览器缩放，不会擅自修正游戏设置。换鼠标、浏览器或输入条件后应清除旧校准再测。</p><p>全部计算在浏览器内完成，不上传鼠标轨迹。逐次概要与结果保存在当前浏览器；完整输入轨迹仅在当前目标分析时短暂使用，不永久保存。可以导出JSON或删除记录。旧版报告保留，旧版与新版分数不能直接比较。</p><h3>公开参考</h3><ul><li><a href="https://github.com/umut-hope/Aim-Tune" target="_blank" rel="noopener">Aim-Tune：网页流程与范围比较思路</a></li><li><a href="https://github.com/izadoesdev/sensfinder" target="_blank" rel="noopener">SensFinder：首次动作校准与性能最优的区分</a></li><li><a href="https://valtrainer.github.io/valorant-sensitivity-finder.html" target="_blank" rel="noopener">ValTrainer：交叉盲测与最终验证</a></li><li><a href="https://research.nvidia.com/index.php/publication/2023-07_mouse-sensitivity-first-person-targeting-tasks" target="_blank" rel="noopener">第一人称鼠标灵敏度研究</a></li></ul><p>本版独立实现上述一般方法，没有复制未确认授权的项目源码。参考资料不构成对本产品算法准确性的验证。</p>`;$('info-dialog').showModal();
}
$('method-btn').onclick=method;$('home-method').onclick=method;$('footer-method').onclick=method;
function saveSession(){
 if(!active)return;
 const failed=active.saveFailed;
 active.saveFailed=!write(sessionKey(active.config.duration,active.config.combat),active);
 if(!failed&&active.saveFailed)stats('error','storage');
 storageNotice();
}
function storageNotice(){
 $('overlay-exit').textContent=active.saveFailed?'返回首页（进度未保存）':'保存进度，返回首页';
 const warning=$('segment-warning');
 warning.textContent=[active.saveFailed?'浏览器保存失败，刷新或离开可能丢失进度。':'',
  active.retries>=2?'本段已多次中断或启动失败，请检查窗口焦点和鼠标权限，可复制诊断信息反馈。':''].filter(Boolean).join('\n');
 warning.hidden=!warning.textContent;
}
function segmentInfo(){
 const seg=active.plan[active.index];
 if(!seg||seg.phase==='rest')return null;
 const count=active.plan.filter(s=>s.phase===seg.phase).length;
 const done=active.records.filter(s=>s.phase===seg.phase).length;
 return {seg,count,done,title:phaseNames[seg.phase]+' · 第 '+(done+1)+'/'+count+' 段'};
}
function showProgress(){
 const info=segmentInfo();
 $('segment-info').hidden=!info;
 $('status-details').hidden=true;
 $('copy-status').textContent='复制诊断信息';
 storageNotice();
 if(!info)return;
 const {seg,count,done,title}=info;
 $('segment-meter').max=count;
 $('segment-meter').value=done;
 $('segment-label').textContent=title+' · 已完成 '+Math.floor(done/count*100)+'% · 本段剩余 '+clock(seg.duration-(run?.elapsed||0))+' · 总剩余 '+clock(P.durationSeconds(active.config.duration,active)-elapsedTotal());
}
$('copy-status').onclick=async()=>{
 const ua=typeof navigator==='undefined'?'':navigator.userAgent||'';
 const detail=['准点测试诊断信息',ua.match(/Edg\/\d+|Firefox\/\d+/)?.[0]||ua.match(/Chrome\/\d+|Version\/\d+/)?.[0]||'未知浏览器',
 durationName(active.config.duration),segmentInfo()?.title||'休息或结算',
 '已完成测试段 '+active.records.filter(r=>r.phase!=='rest').length+' · 本段有效秒数 '+Math.floor(run?.elapsed||0),
 '暂停 '+active.pauses+' · 卡顿 '+(active.stalls||0)+' · 本段中断或失败 '+(active.retries||0),
 (active.config.combat?'人物靶 · '+(quality==='hd'?'高清':'流畅'):'经典红球')+
  ' · 本段慢帧 '+(run?.record.slowFrames||0)+' / '+(run?.record.frames||0),
 '最近画面检测 '+(probeResult?healthLabel(probeResult):'暂无'),
 '鼠标捕获 '+(document.pointerLockElement?'已捕获':'未捕获')+' · 最近存档 '+(active.saveFailed?'失败':'成功'),
 '最近异常 '+(active.lastIssue||'无')].join('\n');
 try{await navigator.clipboard.writeText(detail);$('copy-status').textContent='已复制';}
 catch{$('status-details').textContent=detail;$('status-details').hidden=false;$('copy-status').textContent='请手动复制下方信息';}
};
function interrupt(reason){
 active.lastIssue=reason;
 active.retries=(active.retries||0)+1;
}
function checkProgress(session){
 const {records,plan,config}=session;
 if(records.length>plan.length||records.some((rec,i)=>['phase','duration','sens','seed'].some(k=>rec[k]!==plan[i][k])))throw Error('已完成记录与测试计划不一致');
 session.index=records.length;
 if(!['deep','tune'].includes(config.duration))return;
 const expected=config.duration==='deep'?10:6;
 const stages=plan.filter(s=>s.phase!=='warm');
 if(stages.filter(s=>s.phase==='coarse').length!==expected||stages.slice(0,expected).some(s=>s.phase!=='coarse')||stages[expected]?.phase!=='rest')throw Error('粗筛计划异常');
}
function commitSegment(){
 try{
  checkProgress(active);
  if(run.position!==active.index)throw Error('区段编号不匹配');
  const next={...active,records:[...active.records,run.record],plan:[...active.plan],index:active.index+1,retries:0};
  P.advance(next);
  if(next.index!==run.position+1||next.records.length!==next.index)throw Error('区段未正常推进');
  if(run.seg.phase==='rest'&&!['fine','validate'].includes(next.plan[next.index]?.phase))throw Error('休息后的测试计划异常');
  checkProgress(next);
  active=next;run=null;if(active.index<active.plan.length)saveSession();return true;
 }catch(e){
  run=null;release();active.lastIssue=e.message;
  stats('pause');
  overlay('进度异常，已停止测试',e.message+'。请复制诊断信息反馈。','无法安全继续',()=>{},'CHECK');
  $('overlay-action').disabled=true;
  $('overlay-exit').textContent='返回首页';
  return false;
 }
}
function discardInterruptedTarget(){
 if(run.trial){run.trial=null;range.targets=[];run.nextAt=run.elapsed;}
}
// Check the active renderer in the selected display mode. Never create a
// segment, consume a seeded target, lock the mouse or update a score here.
const CHECK_SECONDS=5;
function hasFrameCheck(){
 return active?.plan[0]?.phase==='coarse'&&['deep','tune'].includes(active.config.duration);
}
function resetChecks(){
 probe=probeResult=liveWindow=null;
 alertAcknowledged=false;
}
function frameSample(){
 return {elapsed:0,frames:0,slow:0,stalls:0,longest:0};
}
function addFrame(sample,dt){
 if(dt<=0)return;
 sample.frames++;
 sample.elapsed+=dt;
 if(P.slowFrame(dt))sample.slow++;
 if(dt>.25)sample.stalls++;
 sample.longest=Math.max(dt,sample.longest);
}
function assess(sample){
 // The long-gap warning is preventive. Only the existing 8% rule gates a report.
 return {...sample,bad:P.unstableFrames(sample.frames,sample.slow)||sample.longest>1||sample.stalls>=3};
}
function healthLabel(s){
 return '慢帧 '+s.slow+' / '+s.frames+'（'+(100*s.slow/s.frames).toFixed(1)+'%）';
}
function beforeReady(){
 if(hasFrameCheck())startProbe();else showArenaReady();
}
function startProbe(){
 if(!active||capturePending||run&&!run.paused)return;
 probe={...frameSample(),last:null};
 probeResult=null;
 overlay('正在检测画面流畅度','请保持页面在前台，无需操作。这 5 秒不计入测试。','检测中',()=>{},'FRAME CHECK');
 $('overlay-action').disabled=true;
 $('probe-progress').value=0;
 $('probe-time').textContent='5 秒';
 $('overlay-title').setAttribute('tabindex','-1');
 $('overlay-title').focus({preventScroll:true});
}
function checkFrame(now){
 if(document.hidden){probe.last=null;return;}
 const dt=probe.last===null?0:(now-probe.last)/1000;
 probe.last=now;
 addFrame(probe,dt);
 if(probe.elapsed+1e-6<CHECK_SECONDS){
  const tenth=Math.floor(probe.elapsed*10)/10;
  if(tenth!==$('probe-progress').value){
   $('probe-progress').value=tenth;
   $('probe-time').textContent=Math.ceil(CHECK_SECONDS-tenth)+' 秒';
  }
  // Render a deterministic demonstration pose. Restore the exact target
  // array before returning, including a paused tracking target.
  const saved=range.targets;
  range.targets=[{kind:'track',x:-14+Math.sin(probe.elapsed*2),y:1.65,z:20,r:.34,u:.22,v:.5}];
  try{range.draw(now);}finally{range.targets=saved;}
  return;
 }
 probeResult=assess(probe);
 if(probeResult.bad)stats('error','lag');
 probe=null;
 if(run){
  alertAcknowledged=probeResult.bad;
  overlay(probeResult.bad?'画面仍不稳定':'画面流畅，可以继续','已保留当前进度。按空格从暂停处继续。','按空格继续本段',()=>acquireAndBegin(),'PAUSED');
  showHealth(probeResult);
 }else showArenaReady(probeResult);
}
// A legacy quick test shares the original deep slot. Never enter it with
// the wrong plan or overwrite it as a side effect of the fallback.
function classicOption(duration){
 const saved=read(sessionKey(duration,false),null);
 const legacy=!!saved&&(saved.config?.duration!==duration||
  P.durationSeconds(duration,saved)!==P.durationSeconds(duration));
 const label=legacy?'回首页查看旧版存档':saved?'继续已有的经典红球测试':
  run||active?.index||pendingResume?'另开经典红球测试':'改用经典红球';
 return {saved,legacy,label};
}
function switchToClassic(){
 if(probe||capturePending||run&&!run.paused)return;
 const {duration,combat,originalSens}=active?.config||settings;
 if(!combat)return;
 const {saved,legacy}=classicOption(duration);
 const original=active?originalSens:$('original-sens').value||originalSens;
 if(active)leave();
 if(legacy){
  if(view!=='home')show('home');
  toast('经典红球有旧版进度，已保留。可在首页查看或继续。');
  return;
 }
 if(saved)settings={...saved.config,combat:false};
 else settings.combat=false;
 prepare(duration,!!saved,original);
}
function offerClassic(){
 $('load-classic').textContent=classicOption(settings.duration).label;
 $('load-classic').hidden=false;
}
function showLoadError(reason){
 stats('error','load',reason);
 const tip=pendingResume?'原有进度已保留。':'也可先用经典红球。';
 showStartError(Error((loadMessages[reason]||'人物靶加载失败，请重试。')+tip));
 $('capture-help').textContent='';
 if(!$('capture-help').hidden)$('prepare-start').textContent='重新加载人物靶';
 offerClassic();
}
$('load-classic').onclick=switchToClassic;
function showProbeActions(offerClassic){
 $('probe-actions').hidden=false;
 $('probe-classic').hidden=!offerClassic;
 if(offerClassic)$('probe-classic').textContent=classicOption(active.config.duration).label;
}
function showHealth(result){
 const combat=active.config.combat;
 const tip=result.bad
  ?combat&&quality==='hd'?'建议切到流畅画质，切换后会重新检测。'
   :combat?'建议改用经典红球，或关闭占用较高的程序后再测。':'建议关闭占用较高的程序后再测。'
  :combat?'画面流畅，建议使用当前'+(quality==='hd'?'高清':'流畅')+'画质。':'画面流畅，可以开始。';
 const note=$('probe-result');
 note.hidden=false;
 note.dataset.bad=String(result.bad);
 note.textContent=tip+(result.bad?' 持续卡顿时，成绩仅供参考。':'')+'\n'+healthLabel(result);
 $('pause-quality').hidden=!combat;
 renderQuality();
 if(result.bad||run)showProbeActions(result.bad&&combat);
 if(result.bad)$('overlay-action').textContent=run?'仍要继续本段':'仍要开始测试';
 $('overlay-action').focus({preventScroll:true});
}
$('probe-retry').onclick=startProbe;
$('probe-classic').onclick=switchToClassic;
function monitorFrame(dt){
 if(!hasFrameCheck())return;
 liveWindow??=frameSample();
 addFrame(liveWindow,dt);
 if(liveWindow.elapsed+1e-6<CHECK_SECONDS)return;
 const sample=assess(liveWindow);
 liveWindow=null;
 // Continuing through a warning must not trap the player in a pause loop.
 // Rearm after a healthy window, a quality change, or a successful recheck.
 if(!sample.bad){alertAcknowledged=false;return;}
 if(alertAcknowledged)return;
 alertAcknowledged=true;
 pause('最近 5 秒画面多次卡顿，已保留本段进度。',sample);
}
function pause(reason,health=null){
 if(!run||run.paused||run.waiting||run.seg.phase==='rest')return;
 run.paused=true;active.pauses++;interrupt(reason);discardInterruptedTarget();saveSession();release();
 if(health)stats('error','lag');
 stats('pause');
 liveWindow=null;
 probeResult=health;
 const quick=active.config.duration==='quick';
 overlay(health?'画面不稳定，已暂停':'已暂停',reason+(quick?' 当前段将重测。':' 本页继续可接着打，离开或刷新后从本段开头继续。'),quick?'按空格重测当前段':'按空格继续本段',()=>acquireAndBegin(),'PAUSED');
 if(health)showHealth(health);
}
function frameGap(dt){
 active.stalls=(active.stalls||0)+1;
 run.record.slowFrames++;run.record.frames++;
 const reason='画面卡顿 '+Math.round(dt*1000)+' 毫秒。';
 active.lastIssue=reason;
 run.gapBurst=(run.gapBurst||0)+1;
 if(run.gapBurst>=5||dt>1||active.config.duration==='quick'){
  const sample=liveWindow||frameSample();
  addFrame(sample,dt);
  if(hasFrameCheck())alertAcknowledged=true;
  return pause(run.gapBurst>=5?'连续卡顿，计时无法正常推进。请关闭高负载程序后继续。':reason,hasFrameCheck()?assess(sample):null);
 }
 discardInterruptedTarget();
 if(run.kind!=='track')spawn(run.kind);
 if(active.stalls===3)stage('检测到多次卡顿','已跳过卡顿时间，建议关闭高负载程序。');
}
function overlay(title,desc,label,action,kicker='GET READY',chooseDisplay=false){
 showProgress();
 $('arena-overlay').dataset.testing=String(!!probe);
 $('probe-meter').hidden=!probe;
 $('ready-aim-tip').hidden=true;
 $('probe-result').hidden=true;
 $('probe-actions').hidden=true;
 $('pause-quality').hidden=!active?.config.combat||kicker!=='PAUSED';
 if(!$('pause-quality').hidden)renderQuality();
 if(kicker==='PAUSED'&&hasFrameCheck())showProbeActions(false);
 const o=$('arena-overlay');o.hidden=false;o.dataset.chooseDisplay=String(chooseDisplay);$('overlay-title').textContent=title;$('overlay-desc').textContent=desc;$('overlay-kicker').textContent=kicker;$('overlay-action').textContent=label;$('overlay-action').disabled=false;$('overlay-action').onclick=action;
}
const fullscreenButton=$('arena-fullscreen');
const isArenaFullscreen=()=>document.fullscreenElement===document.documentElement;
const supportsArenaFullscreen=()=>document.fullscreenEnabled&&typeof document.documentElement.requestFullscreen==='function';
let wasArenaFullscreen=false;
fullscreenButton.hidden=!supportsArenaFullscreen();
fullscreenButton.onclick=async()=>{
 if(probe)return;
 const session=active, choosing=$('arena-overlay').dataset.chooseDisplay==='true';
 fullscreenButton.disabled=true;
 if(choosing)$('overlay-action').disabled=true;
 try{
  await setArenaFullscreen(!isArenaFullscreen());
  if(choosing&&active===session&&isArenaFullscreen())beforeReady();
 }finally{
  fullscreenButton.disabled=false;
  if(choosing&&active===session&&$('arena-overlay').dataset.chooseDisplay==='true')$('overlay-action').disabled=false;
 }
};
async function setArenaFullscreen(fullscreen){
 if(isArenaFullscreen()===fullscreen)return;
 try{
  if(fullscreen){
   await document.documentElement.requestFullscreen();
   if($('arena').hidden&&isArenaFullscreen())await document.exitFullscreen();
  }else await document.exitFullscreen();
 }catch{
  if(!$('arena').hidden&&isArenaFullscreen()!==fullscreen)toast('无法切换全屏，请重试或使用浏览器的全屏功能。');
 }
}
document.addEventListener('fullscreenchange',()=>{
 const fullscreen=isArenaFullscreen();
 const exited=wasArenaFullscreen&&!fullscreen;
 wasArenaFullscreen=fullscreen;
 fullscreenButton.textContent=fullscreen?'退出全屏':'进入全屏';
 if($('arena').hidden)return;
 if(exited)pause('已退出全屏。');
 if(!$('arena-overlay').hidden&&document.activeElement===fullscreenButton)$('overlay-action').focus({preventScroll:true});
});
function showArenaReady(result=null){
 const warm=active.plan[active.index]?.phase==='warm';
 const instructions=active.config.combat?'按空格开始。每靶一枪，只有爆头计分。移动靶只跟随头部，不开枪。':warm?'按空格后才出球、计时和判定。先完成独立练习，正式采样另按空格启动。左键每球一次，跟随橙球不用点击。':'按空格后才出球、计时和判定。左键每球一次，跟随橙球不用点击。';
 const startLabel=active.index?'按空格继续挑战':warm?'按空格开始练习':'按空格开始粗筛';
 overlay(result?.bad?'检测到画面卡顿':'准备好，就开打。',instructions,startLabel,()=>acquireAndBegin());
 if(result){
  $('ready-aim-tip').hidden=pendingResume||active.index!==0;
  showHealth(result);
 }
 $('overlay-action').focus({preventScroll:true});
}
function release(){purpose=null;if(document.pointerLockElement)document.exitPointerLock();}
async function capture(which='game'){
 const el=$(which==='cal'?'cal-start':'game');if(typeof el.requestPointerLock!=='function')throw Error('当前浏览器不支持鼠标捕获，请使用电脑上的Chrome或Edge。');purpose=which;raw=false;el.focus({preventScroll:true});
 try{const promise=el.requestPointerLock({unadjustedMovement:true});if(promise&&typeof promise.then==='function'){await promise;raw=true;}else await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('未确认鼠标捕获')),1800),f=()=>{if(document.pointerLockElement===el){clearTimeout(timer);document.removeEventListener('pointerlockchange',f);resolve();}};document.addEventListener('pointerlockchange',f);f();});}
 catch(e){if(e.name==='NotSupportedError'){await el.requestPointerLock();raw=false;}else{purpose=null;throw Error('未获得鼠标捕获权限（'+(e.name||'Error')+'）。请直接点击重试，或使用电脑Chrome / Edge。');}}
 return raw;
}
function sound(){if(!settings.sound)return;try{audio??=new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;osc.type='sine';osc.frequency.setValueAtTime(780,t);osc.frequency.exponentialRampToValueAtTime(1100,t+.025);gain.gain.setValueAtTime(.035,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.05);osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+.06);}catch{}}
$('prepare-start').onclick=async event=>{
 if(entry)return;
 const attempt=entry={};
 const start=$('prepare-start');
 try{
  const mouseClick=event.isTrusted&&event.pointerType==='mouse';
  if(!mouseClick&&!matchMedia('(any-pointer: fine)').matches)throw Error('挑战需要实体鼠标。请在电脑上打开，触屏只能浏览页面。');
  const cfg=config();
  if(cfg.duration==='tune'){
   cfg.originalSens=Number($('original-sens').value);
   P.tuneSettings(cfg.originalSens);
   if(!pendingResume)write(TUNE_ORIGINAL,cfg.originalSens);
  }
  $('prepare-error').hidden=true;
  if(!pendingResume&&cfg.mode==='fps'&&P.calibrationIssue(cfg.cal)){
   refresh();
   openCalibration();
   return;
  }
  start.disabled=true;
  if(cfg.combat){
   const job=warmCombat();
   if(!job.ready){
    start.textContent='正在加载人物靶…';
    await job.promise;
    if(entry!==attempt||!job.ready)return;
    renderCalibrationStatus(pendingResume?read(sessionKey(cfg.duration),null):null);
   }
  }
  if(pendingResume){
   const session=read(sessionKey(cfg.duration,cfg.combat),null);
   if(!session)throw Error('未找到可继续的测试，请重新开始。');
   if(session.id!==resumeId)throw Error('进度已变化，请返回首页重新选择测试。');
   if(cfg.dpi!==session.config.dpi||cfg.mode!==session.config.mode)throw Error('继续测试需要与原来相同的DPI和测试模式；更换设置请开始新测试。');
   enterArena(session);
   return;
  }
  await window.ZhundianAccess.start({...cfg,crosshairCode:currentCrosshair?.code},session=>{
   if(entry!==attempt||view!=='prepare'||pendingResume)return;
   if(!session.config.combat)session.config.classicBackground=background;
   enterArena(session);
  },error=>{if(entry===attempt)showStartError(error);},()=>entry===attempt&&view==='prepare');
 }catch(error){if(entry===attempt)showStartError(error);}
 finally{if(entry===attempt){entry=null;start.disabled=false;}}
};
function showStartError(error){
 if(view!=='prepare')return;
 $('load-classic').hidden=true;
 $('prepare-error').textContent=error.message;
 $('prepare-error').hidden=false;
}
function enterArena(session){
  checkProgress(session);if(session.index>=session.plan.length)throw Error('存档已结束，请查看测试记录。');active=session;
  resetChecks();
  $('arena').hidden=false;
  range?.destroy?.();
  applyCrosshair(active.config);
  const reticle=C.withColor(currentCrosshair,currentColor);
  try{
   if(active.config.combat&&combatSurface.gl.isContextLost())throw loadFailure('load_webgl');
   range=active.config.combat?new CombatRange(reticle,quality):
    window.makeRange('game',active.config.mode,false,reticle,validBackground(active.config.classicBackground));
   range.resize();
   range.reset();
  }catch(error){
   // Roll back the partially opened scene without touching a saved run.
   const combat=active.config.combat;
   $('arena').hidden=true;
   range?.destroy?.();
   range=active=null;
   if(!combat)throw error;
   discardRenderer();
   showLoadError(error.reason||'load_render');
   return;
  }
  $('hud-type').textContent=durationName(active.config.duration)+(active.config.combat?' · 人物靶':'');
  hudAt=0;
  updateHud();
  saveSession();
  fullscreenButton.hidden=!supportsArenaFullscreen();
  if(!fullscreenButton.hidden&&!isArenaFullscreen()){
   overlay('要全屏测试吗？',hasFrameCheck()?'选好显示方式后，先用 5 秒检测画面流畅度。检测不计时、不计分。':'建议全屏。选择显示方式后，再按空格开始计时。','窗口模式继续',beforeReady,'GET READY',true);
   $('overlay-action').focus({preventScroll:true});
  }else beforeReady();
}
const phaseNames={warm:'独立练习 · 不计成绩',sample:'正式瞄准采样',observe:'橙球跟随',coarse:'候选粗筛',fine:'细致比较',verify:'候选验证',validate:'独立验证'};
function waitForSegment(){run.waiting=true;range.targets=[];$('shot-feedback').style.opacity='0';feedbackUntil=0;
 const seg=run.seg,task=active.config.combat?'每靶一枪，只有爆头计分。移动靶只跟随头部。':P.kindAt(seg,0)==='track'?'准星跟住橙球，不需要点击。':'左键点击目标，每球一次，兼顾速度与准确度。';
 const description=`${task} 按空格后才出现目标并开始计时；等待期间不判命中。`;
 overlay(phaseNames[seg.phase]||'下一段准备好了',description,'按空格开始本段',()=>acquireAndBegin(),'READY / SPACE');updateHud();
}
async function acquireAndBegin(){
 if(capturePending||!active||probe)return;const session=active;capturePending=true;$('overlay-action').disabled=true;
 const first=!pendingResume&&!run&&active.index===0;
 try{if(settings.sound){try{audio??=new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();}catch{}}
 if(document.pointerLockElement!==$('game')){const confirmed=await capture();if(active!==session){release();return;}active.input.raw=active.input.raw&&confirmed;if(!confirmed)toast('当前为兼容输入：可体验，但不会生成可照填的游戏设置。');}
 saveSession();$('arena-overlay').hidden=true;lastFrame=performance.now();
 liveWindow=null;
 if(run?.waiting||run?.paused&&active.config.duration!=='quick'){run.gapBurst=0;run.paused=false;run.waiting=false;setKind(P.kindAt(run.seg,run.elapsed));if(run.kind!=='track'&&!run.trial)spawn(run.kind);stage(phaseNames[run.seg.phase]||'本段开始','已开始计时，第一枪即正常判定。');hudAt=0;updateHud();}else beginSegment(true);
 if(run)stats('begin',active,run,first);
 }catch(e){if(active===session){if(document.pointerLockElement!==$('game'))stats('error','capture');interrupt(e.message);saveSession();overlay('本段未启动',e.message,'点击重试',()=>acquireAndBegin(),'RETRY');}}finally{capturePending=false;$('overlay-action').disabled=run?.seg.phase==='rest'&&run.elapsed<run.seg.duration;}
}
function beginSegment(startNow=false){
 const planned=active.plan[active.index];if(!planned){finish();return;}const seg={...planned,adapt:0};range.reset();hudAt=0;range.sens=seg.sens;range.mode=active.config.mode;
 run={seg,position:active.index,elapsed:0,kind:'',kindAge:0,random:P.rng(seg.seed),index:0,trial:null,nextAt:0,lastClick:-1,paused:false,waiting:false,record:{phase:seg.phase,sens:seg.sens,block:seg.block??0,seed:seg.seed,duration:seg.duration,trials:[],microSeconds:0,flickSeconds:0,trackTime:0,onTime:0,trackError:0,frames:0,slowFrames:0},restStarted:performance.now()};
 if(active.randomRedTargets&&seg.phase!=='rest'){
  run.redTargets={micro:P.redTargetSampler(seg.seed,seg.sens,'micro'),flick:P.redTargetSampler(seg.seed,seg.sens,'flick')};
 }
 if(seg.phase==='rest'){release();overlay('休息一下，再出手。','放松手腕，看看远处。休息结束后按空格继续。','休息中…',()=>{},'TAKE A BREAK');$('overlay-action').disabled=true;}
 else if(startNow){setKind(P.kindAt(seg,0));if(run.kind!=='track')spawn(run.kind);stage(phaseNames[seg.phase]||'本段开始',seg.phase==='warm'?'这是独立练习，命中反馈正常显示，数据不计入推荐。':'已开始计时，第一枪即正常判定。');}
 else waitForSegment();updateHud();
}
function stage(title,desc){
 if(active?.config.combat&&title===phaseNames[run?.seg.phase])return;
 $('stage-toast-title').textContent=title;$('stage-toast-desc').textContent=desc;$('stage-toast').classList.add('show');stageUntil=performance.now()+2700;
}
function legacyRedOffset(micro,direction,random){
 if(micro){
  const amplitude=(1.2+random()*3)*A.DEG,angle=direction*Math.PI/4+random()*.22;
  return {direction,yaw:amplitude*Math.cos(angle),pitch:amplitude*Math.sin(angle)};
 }
 const horizontal=[1,-1,1,-1,1,-1,1,-1][direction],vertical=[-1,1,1,-1,-1,1,1,-1][direction];
 return {direction,yaw:horizontal*(8+random()*17)*A.DEG,pitch:vertical*(.5+random()*3.2)*A.DEG};
}
function spawn(kind){
 const random=run.random,seq=run.index++;
 const micro=kind==='micro'||(kind==='mixed'&&random()<.3),targetKind=micro?'micro':'flick';
 const offset=run.redTargets?.[targetKind]()??legacyRedOffset(micro,seq%8,random);
 const {target,angles,originYaw,originPitch}=AimTargets.shot(range,targetKind,offset);
 range.targets=[target];
 const distance=Math.hypot(angles.deltaYaw,angles.deltaPitch)/A.DEG;
 run.trial={target,yaw:angles.deltaYaw,pitch:angles.deltaPitch,originYaw,originPitch,distance,direction:offset.direction,kind:targetKind,spawn:run.elapsed,spawnPerf:performance.now(),trace:[{t:0,p:0,side:0}],lastSample:0,adaptation:false};
}
function sampleTrace(){const t=run?.trial;if(!t)return;const ms=performance.now()-t.spawnPerf;if(ms-t.lastSample<2)return;let x,y;if(range.mode==='flat'){x=(range.cursor.x-range.width/2)/range.f/A.DEG;y=(range.cursor.y-range.height/2)/range.f/A.DEG;}else{x=range.yaw/A.DEG;y=range.pitch/A.DEG;}x-=t.originYaw/A.DEG;y-=t.originPitch/A.DEG;const dx=t.yaw/A.DEG,dy=t.pitch/A.DEG,d=t.distance||1;t.trace.push({t:ms,p:(x*dx+y*dy)/d,side:(-x*dy+y*dx)/d});t.lastSample=ms;}
function endTrial(timeout=false,censored=false){const t=run?.trial;if(!t)return;sampleTrace();const ms=Math.max(1,performance.now()-t.spawnPerf),error=range.aimError(t.target),first=P.firstMovement(t.trace,t.distance);let reversals=0,last=0,path=0;for(let i=1;i<t.trace.length;i++){const dp=t.trace[i].p-t.trace[i-1].p;path+=Math.hypot(dp,t.trace[i].side-t.trace[i-1].side);if(Math.abs(dp)>.04){const sign=Math.sign(dp);if(last&&sign!==last)reversals++;last=sign;}}const lastPoint=t.trace[t.trace.length-1];run.record.trials.push({kind:t.kind,distance:t.distance,direction:t.direction,hit:!timeout&&error<=1,timeout,censored,adaptation:t.adaptation,ms,error:Number.isFinite(error)?error:10,first,path,reversals,along:lastPoint.p-t.distance,side:lastPoint.side});
 // An expired target breaks a streak silently. Discarded targets are not misses.
 if(timeout&&!censored&&!t.adaptation&&active.config.combat)range.breakStreak();
 if(!timeout&&!t.adaptation){
  const hit=error<=1;
  if(active.config.combat)range.fire(hit,settings.sound?audio:null);
  else{
   $('shot-feedback').textContent=hit?'命中':'未命中';
   $('shot-feedback').style.opacity='1';feedbackUntil=performance.now()+100;
   if(hit)sound();
  }
 }
 run.trial=null;run.nextAt=run.elapsed;range.targets=[];if(!censored&&run.elapsed<run.seg.duration)spawn(run.kind);
}
function setKind(kind){if(run.kind===kind)return;if(run.trial)endTrial(true,true);run.kind=kind;run.kindAge=0;range.reset();if(kind==='track'){range.targets=[AimTargets.moving()];}else run.nextAt=run.elapsed;}
function tickSegment(dt){
 if(!run||run.paused||run.waiting)return;const seg=run.seg;if(seg.phase==='rest'){run.elapsed=Math.min(seg.duration,(performance.now()-run.restStarted)/1000);const remain=Math.ceil(seg.duration-run.elapsed);$('overlay-action').textContent=remain?`休息 ${remain} 秒`:'休息结束，按空格继续';$('overlay-action').disabled=remain>0;if(!remain)$('overlay-action').onclick=async()=>{if(run?.seg.phase!=='rest'||capturePending||!commitSegment())return;beginSegment();await acquireAndBegin();};updateHud();return;}
 run.elapsed=Math.min(seg.duration,run.elapsed+dt);run.record.frames++;if(P.slowFrame(dt))run.record.slowFrames++;
 const kind=P.kindAt(seg,run.elapsed);setKind(kind);
 const scored=seg.phase!=='warm'&&run.elapsed>=seg.adapt;
 if(kind==='track'){run.kindAge+=dt;const t=range.targets[0];if(t){AimTargets.track(t,run.kindAge,seg.seed);if(scored&&run.kindAge>.5){const error=range.aimError(t);run.record.trackTime+=dt;run.record.onTime+=error<=1?dt:0;run.record.trackError+=Math.min(90,error*Math.atan(t.r/20)/A.DEG)*dt;}}}
 else{if(!run.trial&&run.elapsed>=run.nextAt)spawn(kind);if(run.trial){sampleTrace();if(run.elapsed-run.trial.spawn>=2)endTrial(true);if(scored){if(run.trial?.kind==='micro')run.record.microSeconds+=dt;else run.record.flickSeconds+=dt;}}else if(scored)run.record.flickSeconds+=dt;}
 if(run.elapsed>=seg.duration)completeSegment();updateHud();
}
function completeSegment(){if(run.trial)endTrial(true,true);if(!commitSegment())return;if(active.index>=active.plan.length){finish();return;}stats('pause');beginSegment();}
function elapsedTotal(){return active.records.reduce((s,r)=>s+r.duration,0)+(run?.elapsed||0);}
function updateHud(){
 if(!active||performance.now()<hudAt)return;
 hudAt=performance.now()+100;
 const total=P.durationSeconds(active.config.duration,active),elapsed=elapsedTotal(),seg=run?.seg;
 const text=(id,label)=>{const e=$(id);if(e.textContent!==label)e.textContent=label;};
 text('hud-total',clock(Math.max(0,total-elapsed)));
 text('hud-stage',seg?(seg.phase==='rest'?'休息':segmentInfo()?.title+' · '+clock(seg.duration-run.elapsed))+(run.waiting?' · 按空格开始':''):'准备');
 $('arena-progress-fill').style.width=Math.min(100,elapsed/total*100)+'%';
 const track=run?.kind==='track';
 if(active.config.combat){
  text('hud-instruction',track?'跟住头部 · 无需开枪':'瞄准头部 · 每靶一枪');
  return;
 }
 const valid=(run?.record.trials||[]).filter(t=>!t.adaptation&&!t.censored);
 text('hud-stats',track?`跟随占比 ${run.record.trackTime?Math.round(100*run.record.onTime/run.record.trackTime):0}%`:`有效射击 ${valid.filter(t=>!t.timeout).length}　命中 ${valid.filter(t=>t.hit).length}`);
 text('hud-instruction',track?'准星跟住橙球，不需要点击':run?.waiting?'按空格开始本段，等待时不计时':'尽量又快又准，每个目标只点一次');
 text('hud-phase',active.config.mode==='flat'?'平面体验 · 不换算游戏灵敏度':active.config.duration==='quick'?'记录动作 → 估计 → 短验证 → 报告':'粗筛 → 细测 → 验证 → 报告');
}

function leave(){stats('leave');resetChecks();run=null;release();$('arena').hidden=true;setArenaFullscreen(false);range?.destroy?.();range=null;active=null;refresh();show('home');}
$('overlay-exit').onclick=leave;$('pause-btn').onclick=()=>pause('你暂停了挑战。');
function finish(){
 run=null;release();$('arena').hidden=true;setArenaFullscreen(false);range?.destroy?.();range=null;
 const session={...active,finished:new Date().toISOString()};
 // A reporting ticket is useful only for an unfinished run, never a shared export.
 delete session.statsTicket;
 history.unshift(session);history=history.slice(0,40);
 const stored=write(KEY+'-history',history);
 if(stored)try{localStorage.removeItem(sessionKey(session.config.duration,session.config.combat));}catch{}
 if(!stored)stats('error','storage');
 active=null;refresh();report(session,true);
 if(!stored)$('report').insertAdjacentHTML('afterbegin','<p role="alert">报告未保存，请在离开前截图。</p>');
}
window.addEventListener('blur',()=>pause('窗口失去焦点。'));
window.addEventListener('resize',()=>{
 preview.resize();
 if(!range)return;
 range.resize();
 if(probe||probeResult&&(!run||run.paused))startProbe();
 else pause(wasArenaFullscreen&&!isArenaFullscreen()?'已退出全屏。':'窗口尺寸发生变化。');
});
document.addEventListener('visibilitychange',()=>{
 if(probe)probe.last=null;
 if(document.hidden)pause('页面切换到了后台。');
});
document.addEventListener('pointerlockchange',()=>{
 if(document.pointerLockElement)return;
 if(purpose==='game'){
  const fullscreen=isArenaFullscreen();
  pause(fullscreen||wasArenaFullscreen?'已退出全屏。':'鼠标捕获已释放。');
  if(fullscreen)setArenaFullscreen(false);
 }
 if(purpose==='cal'&&calCapture){calCapture=null;purpose=null;$('cal-message').textContent='本次已取消，请重新测量。';}
});
document.addEventListener('mousemove',e=>{if(purpose==='cal'&&calCapture){calCapture.x+=e.movementX;calCapture.y+=e.movementY;calCapture.total+=Math.hypot(e.movementX,e.movementY);return;}if(purpose==='game'&&run&&!run.paused&&!run.waiting&&document.pointerLockElement){range.move(e.movementX,e.movementY);sampleTrace();}});
document.addEventListener('mousedown',e=>{if(e.button!==0)return;if(purpose==='cal'&&calCapture&&performance.now()>calGuard){endCal();return;}if(!run||run.paused||run.waiting||!document.pointerLockElement||purpose!=='game'||!run.trial||run.elapsed<run.seg.adapt)return;if(performance.now()-lastFrame>250||run.elapsed-run.lastClick<.06)return;run.lastClick=run.elapsed;endTrial(false);});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('arena').hidden&&isArenaFullscreen()){
  e.preventDefault();
  setArenaFullscreen(false);
  return;
 }
 if((e.code==='Space'||e.key===' ')&&active&&!$('arena').hidden&&!$('arena-overlay').hidden){
  if(e.target===fullscreenButton||e.target?.dataset?.quality||e.target===$('probe-retry')||e.target===$('probe-classic'))return;
  e.preventDefault();
  if(!e.repeat&&!probe&&!capturePending&&!$('overlay-action').disabled)$('overlay-action').onclick?.();
  return;
 }
 if(e.key.toLowerCase()==='r'&&purpose==='game'&&run&&!run.paused&&!run.waiting){
  if(run.trial)endTrial(true,true);range.reset();run.nextAt=run.elapsed+.2;stage('视角已重置','这次被中断的目标不计入分析。');
 }
});
function table(groups,originalSens,highlight=true){return `<div class="table-wrap"><table><thead><tr><th>候选设置</th><th>比较分 / 波动</th><th>任务命中率</th><th>每秒命中</th><th>成功命中用时</th><th>跟随占比</th><th>区段</th></tr></thead><tbody>${groups.map((g,i)=>`<tr class="${highlight&&i===0?'best-row':''}"><td><b>${fmt(g.sens)}</b>${g.sens===originalSens?' <small>原档</small>':''}</td><td>${g.score.toFixed(1)} <small>±${g.spread.toFixed(1)}</small></td><td>${Math.round(g.accuracy*100)}%</td><td>${g.rate.toFixed(2)}</td><td>${g.time?Math.round(g.time)+' ms':'—'}</td><td>${g.tracking===null?'—':Math.round(g.tracking*100)+'%'}</td><td>${g.n}</td></tr>`).join('')}</tbody></table></div>`;}
// Use the same frame denominator as the recommendation gate. Rest and warm-up
// never count, and a value just over the limit must not round down to 8.0%.
function reportFrameWarning(session){
 let frames=0,slow=0;
 for(const r of session.records){
  if(r.phase==='rest'||r.phase==='warm')continue;
  frames+=r.frames||0;
  slow+=r.slowFrames||0;
 }
 const percent=100*slow/frames;
 const proportion=percent<8.05?'占比略高于 8% 的上限':'占 '+percent.toFixed(1)+'%，超过 8% 的上限';
 return '计分时有 '+slow+' 帧的刷新间隔超过 40 毫秒，'+proportion+'。卡顿可能影响瞄准和计时。';
}
function referenceScores(a,facts){
 // Never blend stages or treat an undersampled candidate as a winner.
 const [stage,groups]=[['最终验证',a.final],['细测',a.fine],['粗筛',a.coarse]]
  .find(([,rows])=>rows.some(g=>g.trials>0))||['',[]];
 const ranked=groups===a.final&&a.enough;
 const heading=groups.length?stage+' · '+(ranked?'参考排名':'已测成绩'):'本次测试记录';
 const note=!groups.length?'没有完整目标记录，无法排名。':
  !ranked?'最终验证中可比较的档位不足两档，仅展示实测成绩。':
  a.usable<groups.length?'仅对样本达标的档位排名，未达标的档位用横线标记。':'';
 // Put ineligible rows after the ranked rows, even if their raw score is higher.
 const ordered=ranked?[...groups.filter(P.hasUsableResults),...groups.filter(g=>!P.hasUsableResults(g))]:groups;
 let place=0,previous;
 const rows=ordered.map((g,index)=>{
  const score=g.trials?g.score.toFixed(1):'—';
  let rank='—';
  if(ranked&&index<a.usable){
   if(previous!==score)place=index+1;
   previous=score;
   rank=place;
  }
  return `<tr>${ranked?`<td>${rank}</td>`:''}<th scope="row">${fmt(g.sens)}${g.sens===a.tune?.originalSens?' <small>原档</small>':''}</th><td>${score}</td><td>${g.hits} / ${g.trials}</td></tr>`;
 }).join('');
 return `<section class="recommend-panel score-review" aria-labelledby="review-title">
  <span class="quality-label">数据条件不足</span>
  <h2 id="review-title">${heading}</h2>
  <p class="review-warning">本次结果可靠性不足，请勿直接照填灵敏度。</p>
  ${groups.length?`<div class="table-wrap"><table aria-labelledby="review-title"><thead><tr>${ranked?'<th>排名</th>':''}<th>灵敏度</th><th>比较分</th><th>命中 / 机会</th></tr></thead><tbody>${rows}</tbody></table></div>`:''}
  ${note?`<p class="review-note">${note}</p>`:''}
  <div class="result-facts">${facts}</div></section>`;
}
function report(session,justFinished=false){
 const a=P.analysis(session),c=session.config,tune=a.tune,deep=!!tune||c.duration==='deep',flat=c.mode==='flat',near=[...a.near].sort((x,y)=>x-y),can=a.eligible,point=can,reference=a.reference;let title,value,reason;
 const adjusting=!!tune&&tune.status==='adjust'&&can;
 const keepOriginal=!!tune&&!adjusting&&can;
 const displayed=tune?(adjusting?tune.value:tune.originalSens):a.preferred;
 if(justFinished)stats('finish',can,displayed);
 if(flat){title='这次，先看清平面控制。';value='平面体验结果';reason='平面光标与游戏视角不是同一种操作模型，因此不把这些倍率换算成无畏契约灵敏度。';}
 else if(!a.raw){title='输入条件还需要确认。';value='暂不生成设置建议';reason='浏览器没有确认未加速原始输入。为了避免错误换算，这次只展示操作数据。请用电脑Chrome或Edge复测。';}
 else if(a.calBad){title='先核对鼠标移动距离。';value='请重新校准';reason=calibrationMessage(c.cal);}
 else if(a.lag){title='这次画面不够稳定。';value='建议降低负载后复测';reason=c.combat?'下次可以切换到流畅画质或经典红球再测。':'建议关闭录屏软件等占用较高的程序再测。';}
 else if(reference){title='已测设置保留，比较还未完成。';value=fmt(a.preferred);reason='这份旧报告只实际测试了同一个设置。旧版在轨迹模型不稳定后，重复使用了测试起点，未比较其他候选，这是程序问题。此数值是已测起点，不能当作个人最佳；可以开始深入验证，用新的目标比较多个候选。';}
 else if(!a.enough){title='还需要更多有效动作。';value='暂不锁定推荐值';reason=deep?'最后验证的有效命中或目标机会数不足。先熟悉任务，再重新完成挑战。':'可比较候选的有效命中或完整目标机会不足。新版会在轨迹不稳定时继续实测多个候选；本次有效操作仍不足时不会编造推荐。';}
 else if(point){title=a.single?'找到一组值得先试的设置。':'先从这个数值试起。';value=fmt(a.preferred);reason=deep?'这组在新的验证序列里取得较好的点击表现。它仍只是当前任务下的建议，进入游戏后还需观察转身、微调和舒适度。':session.verificationMode==='performance'?'首次动作估计不稳定后，系统自动比较了不同灵敏度。这组在短时实际比较中表现较好，先作为游戏试用起点。':'轨迹候选经过实际对比获得了一些支持。把它作为尝试起点，不代表已经找到永久最优值。';}
 else{title='这几组，暂时分不出明显优劣。';value='保留候选，不急着锁定';reason='候选之间的差距不足以明确支持唯一数值，或者同一设置在不同区段波动较大。优先保留接近的候选，换一天复测。';}
 if(!tune&&point&&!a.single)reason='这组在本次实际比较中得分较高，建议先用它进入训练场试手感。候选差距或重复稳定性尚不足以证明它更好，这是低把握的试用起点。';
 if(!tune&&can&&deep&&!a.agreement)reason+=a.fine.some(group=>group.sens===a.preferred)?' 细测与最后验证的排名发生变化，当前优先试用最后验证的胜者，建议另日复核。':' 此档在最终验证中加入，建议另日复核。';
 if(adjusting){
  title='这个微调值值得先试。';value=fmt(displayed);
  reason=tune.comparedIn==='validate'?'这个档位在最终验证中领先原档，且分差超过波动门槛。':'这个档位在细测中明显领先原档，并在最终验证中得分最高。原档仅参与了初筛和细测。';
 }else if(keepOriginal){
  title='建议继续用原档。';value=fmt(displayed);
  reason=tune.status==='unconfirmed'?'最终领先档缺少与原档的有效同阶段比较。可以保留常用设置，另做一次对照。':a.best.sens===tune.originalSens?'原档在最终验证中排名第一。':'新档对原档的领先未超过波动门槛。';
 }
 const model=session.model,gain=model?.gain,firstText=!model?tune?'轨迹用于挑选候选，建议依据实际比较':deep?'深入验证以实际候选比较为主':'没有可解析的首次动作':!model.reliable?'首次动作分布不够稳定':Math.abs(gain-1)<.06?'首次动作没有明显一致偏差':gain>1?'首次动作有偏远倾向':'首次动作有偏近倾向';
 const correctionText=a.corrections>.35?'回拉与补瞄修正较多':'未发现大量反复修正';const dataCount=session.records.flatMap(r=>r.trials||[]).filter(t=>!t.adaptation&&!t.censored).length;
 const facts=`${tune?`<div><span>常用灵敏度</span><b>${fmt(tune.originalSens)}</b></div>`:''}<div><span>固定 DPI</span><b>${c.dpi}</b></div><div><span>完整目标机会</span><b>${dataCount}</b></div><div><span>${point||reference?'估算 cm / 360°':'验证区段'}</span><b>${point||reference?P.cm360(c.dpi,displayed,c.cal?.raw?c.cal.countsPerCm:null).toFixed(1):session.records.filter(r=>r.phase===(deep?'validate':'verify')).length}</b></div>`;
 const review=!can&&!reference&&!flat;
 if(a.lag)reason=reportFrameWarning(session)+reason;
 $('report').innerHTML=`<div class="report-top"><button id="report-back" class="text-link">← 返回首页</button><span>${when(session.finished)} · ${sessionLabel(session)} · ${flat?'平面体验':'第一人称'}</span></div><div class="report-heading"><div class="eyebrow" style="justify-content:center">YOUR AIM / YOUR SESSION</div><h1>${title}</h1><p>${tune?'围绕常用灵敏度的三阶段比较':deep?'更多样本，交叉比较与独立验证':'快速测定完成 · 轨迹估计与短验证'}</p></div><div class="report-grid">${review?referenceScores(a,facts):`<section class="recommend-panel"><span class="quality-label">${flat?'独立体验':keepOriginal?'保留常用设置':adjusting?'微调候选':reference?'旧版已测起点 · 尚未比较':!can?'数据条件不足':a.single?'候选比较有初步支持':'低把握 · 先试用再复核'}</span><h2>${keepOriginal?'建议保留值':reference?'旧版已测设置':point?'优先试用值':'这次结果'}</h2><div class="${point||reference?'result-number':'result-text'}">${value}</div><h3>${reference?'此值不是个人推荐':point?'无畏契约 · 基础灵敏度':flat?'不输出游戏设置':can?'以上是已测候选，不代表中间值都已验证':'先解决数据条件，再决定怎么调'}</h3><p>${keepOriginal?'保持当前 DPI 和游戏内的常用灵敏度。':point?'保持当前DPI，在游戏的鼠标基础瞄准灵敏度中填写。':'不把排名略高误写成唯一最佳。'}</p><div class="result-facts">${facts}</div>${point||reference?`<button class="primary" id="copy-value">${keepOriginal?'复制原档':reference?'复制已测值':'复制试用值'} ↗</button>`:''}</section>`}<section class="insights"><article class="insight"><span class="insight-icon">⌖</span><div><h3>首次落点</h3><p>${firstText}${model?.reliable?` · 增益估计 ${model.gain.toFixed(2)}`:''}</p></div></article><article class="insight"><span class="insight-icon">⇄</span><div><h3>修正动作</h3><p>${correctionText}。这只是操作线索，不单独归因于灵敏度。</p></div></article><article class="insight"><span class="insight-icon">◉</span><div><h3>跟随表现</h3><p>${a.tracking===null?'跟随数据不足':`计分时间内，准星约 ${Math.round(a.tracking*100)}% 的时间处在目标内`}。跟随滞后不直接当作灵敏度偏低。</p></div></article></section></div><div class="report-explanation"><h3>${keepOriginal?'为什么建议保留原档':reference?'为什么旧版未能完成推荐':point?'为什么建议先试这个值':review?value:'为什么本次数据不足'}</h3><p>${reason}${a.edge?' 本次候选靠近细测范围边缘，范围外仍可能存在合适设置。':''}</p></div><details class="comparison"><summary>查看比较依据与计算说明</summary><h3>最终验证阶段</h3>${point&&near.length>1?`<p>表现接近的已测候选：${near.map(fmt).join(' / ')}${tune?'。':'；先试用上方数值，差异尚不明确。'}</p>`:''}${a.final.length?table(a.final,tune?.originalSens,!review):'<p>未形成可比较数据。</p>'}${deep?`<h3>细测阶段</h3>${table(a.fine,tune?.originalSens,!review)}<h3>粗筛阶段</h3>${table(a.coarse,tune?.originalSens,!review)}`:''}<p>比较分同时考虑每秒有效命中与完整目标机会的命中率；打空和超时不会从准确度分母中消失。成功命中用时为中位数，不是纯反应时间。“±”是各区段分数的稳健波动估计，不是最优灵敏度的置信区间。</p>${model?`<p>首次动作模型：解析 ${model.count} 条动作、${model.directions} 种方向；增益 ${model.gain.toFixed(3)}，离散程度 ${model.spread.toFixed(3)}，前后段漂移 ${model.drift.toFixed(3)}。${model.limited?'模型调整触及幅度限制，建议深入验证。':''}</p>`:''}<p>输入：${a.raw?'已请求并确认原始模式':'原始模式未确认'}；距离校准：${c.cal?'已做物理距离检查':'未做，物理转角按填写DPI估算'}。${session.pauses?`暂停 ${session.pauses} 次。`:''}</p><button id="report-method" class="text-link">完整方法、阈值与参考资料 ↗</button></details><div class="report-actions"><div><h3>${deep?'换一天再测，检查是否能重复':'想进一步确认？'}</h3><p>实验性推荐，尚未经过独立真人验证，不保证实战提升。</p></div><button class="${deep?'outline':'primary'}" id="report-next">${tune?'再做一次常用灵敏度微调':reference?'开始深入验证':deep?'再做一次深入验证':'24分钟，深入验证'} ↗</button><button class="secondary" id="share-report">分享报告</button><button class="text-link" id="export-report">导出完整数据</button></div>`;
 show('report');$('report-back').onclick=()=>show('home');$('report-next').onclick=()=>{settings={...c};prepare(tune?'tune':'deep',false,tune?.originalSens);};$('report-method').onclick=method;$('export-report').onclick=()=>download(session);$('share-report').onclick=()=>share(session,a);if($('copy-value'))$('copy-value').onclick=()=>copy(fmt(displayed),keepOriginal?'已复制原档，请保持当前 DPI。':reference?'已复制旧版已测起点；它不是个人推荐。':'已复制试用值，请保持当前DPI。');
}
async function copy(text,message){try{await navigator.clipboard.writeText(text);toast(message||'已复制。');}catch{toast('未获得复制权限，请手动记录页面上的数值。');}}
function download(session){const blob=new Blob([JSON.stringify({session,analysis:session.version?.startsWith('2.')?P.analysis(session):undefined},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zhundian-'+session.created.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function reportSummary(a){
 if(a.tune&&a.tune.status!=='adjust')return '建议保留原档 '+fmt(a.tune.originalSens);
 return '优先试用值 '+fmt(a.tune?.value??a.preferred);
}
async function share(session,a){const text=`准点｜${sessionLabel(session)}；${session.config.dpi} DPI；${a.eligible?reportSummary(a):session.config.mode==='fps'&&!a.reference?'本次结果可靠性不足，请勿直接照填灵敏度':'本次未锁定唯一推荐值'}。结果仅供当前设备与任务参考。`;if(navigator.share){try{await navigator.share({title:'我的准点瞄准报告',text});return;}catch(e){if(e.name==='AbortError')return;}}await copy(text,'已复制报告摘要，可粘贴分享。');}
function legacyReport(s){const groups=A.aggregate(s.rounds||[]);$('report').innerHTML=`<div class="report-top"><button id="legacy-back" class="text-link">← 测试记录</button><span>${when(s.finished)} · 旧版报告</span></div><div class="section-intro"><div class="eyebrow">LEGACY / 1.0</div><h1>旧版测试记录已保留。</h1><p>这是旧版固定候选比较，尚未记录新版的首次动作模型。分数不能与新版直接比较；排名略高不代表唯一最佳。</p></div>${groups.length?`<div class="table-wrap"><table><thead><tr><th>灵敏度</th><th>旧版比较分</th><th>点击命中率</th><th>成功命中用时</th><th>跟随占比</th></tr></thead><tbody>${groups.map(g=>`<tr><td>${fmt(g.sens)}</td><td>${g.score.toFixed(1)}</td><td>${Math.round(g.accuracy*100)}%</td><td>${Math.round(g.latency)} ms</td><td>${Math.round(g.tracking)}%</td></tr>`).join('')}</tbody></table></div>`:''}<div class="report-actions"><button class="primary" id="legacy-new">开始新版测试 ↗</button><button class="secondary" id="legacy-export">导出旧版记录</button></div>`;show('report');$('legacy-back').onclick=()=>show('history');$('legacy-new').onclick=()=>{settings.dpi=s.config?.dpi||800;prepare('deep');};$('legacy-export').onclick=()=>download(s);}
function renderHistory(){const items=[...history.map(s=>({s,old:false})),...legacy.map(s=>({s,old:true}))].sort((a,b)=>new Date(b.s.finished)-new Date(a.s.finished));$('history-list').innerHTML=items.length?items.map(({s,old},i)=>{const a=old?null:P.analysis(s);return `<article class="history-row"><div><h3>${when(s.finished)} · ${old?'旧版固定候选比较':sessionLabel(s)}</h3><p>${s.config.dpi} DPI · ${s.config.mode==='flat'?'平面体验':'第一人称'} · ${old?'原始记录保留':a.eligible?(a.tune?reportSummary(a):'有优先试用值'):'未锁定唯一值'}</p></div><b>${!old&&a.eligible?fmt(a.tune?(a.tune.value??a.tune.originalSens):a.preferred):'—'}</b><button data-report="${i}">查看报告 ↗</button><button class="remove" data-remove="${i}">删除</button></article>`;}).join(''):'<div class="empty-state"><h2>你的第一份报告，等你出手。</h2><p>完成挑战后，真实的比较数据会出现在这里。</p><button id="empty-start" class="primary">开始深入验证 ↗</button></div>';for(const b of document.querySelectorAll('[data-report]'))b.onclick=()=>{const x=items[Number(b.dataset.report)];x.old?legacyReport(x.s):report(x.s);};for(const b of document.querySelectorAll('[data-remove]'))b.onclick=()=>{const x=items[Number(b.dataset.remove)];confirmAction('删除这份报告？','只删除当前浏览器中的这条记录，无法撤销。',()=>{if(x.old){legacy=legacy.filter(s=>s.id!==x.s.id);write('zhundian-v1-history',legacy);}else{history=history.filter(s=>s.id!==x.s.id);write(KEY+'-history',history);}refresh();renderHistory();});};if($('empty-start'))$('empty-start').onclick=()=>prepare('deep');}
function openCalibration(){
 calTrials=[];
 renderCal();
 $('cal-dialog').showModal();
}
$('cal-open').onclick=()=>{
 try{config();refresh();openCalibration();}
 catch(e){toast(e.message);}
};
function renderCal(){
 const n=calTrials.length,cal=n===0||n===3?settings.cal:null;
 const message=$('cal-message'),issue=calibrationMessage(cal);
 $('cal-readout').innerHTML=cal?cal.countsPerCm.toFixed(1)+' <small>网页单位 / cm</small>':'10 <small>cm / 每次</small>';
 $('cal-trials').innerHTML=calTrials.map((t,i)=>`<div class="cal-row">第${i+1}次：${Math.round(t.x)} 位移单位 / 10cm</div>`).join('');
 $('cal-start').textContent=cal?'重新测量 →':`开始第${n+1}次测量 →`;
 if(cal)message.textContent=issue||'距离校准通过。';
 else if(n)message.textContent=`已记录第${n}次。将鼠标移回起点，再开始下一次测量。`;
 else message.textContent='沿水平线单向移动完整10厘米，完成后单击左键。';
 message.classList.toggle('danger',!!issue);
}
$('cal-start').onclick=async()=>{if(calCapture||performance.now()<calGuard)return;if(calTrials.length>=3)calTrials=[];try{await capture('cal');calCapture={x:0,y:0,total:0,start:performance.now(),raw};calGuard=performance.now()+350;$('cal-message').classList.remove('danger');$('cal-message').textContent='沿标记移动到10厘米终点，再单击左键。Esc取消。';}catch(e){$('cal-message').textContent=e.message;}};
function endCal(){const t=calCapture;calCapture=null;calGuard=performance.now()+500;release();const x=Math.abs(t.x);if(x<100||Math.abs(t.y)>x*.2||t.total>x*1.5||performance.now()-t.start<500){$('cal-message').textContent='这段移动不够有效，请水平、单向移动完整10厘米后再试。';return;}calTrials.push({...t,x});
 if(calTrials.length===3){
  const vals=calTrials.map(t=>t.x/10),mean=P.mean(vals),cv=Math.sqrt(P.mean(vals.map(x=>(x-mean)**2)))/mean,ratio=mean/(settings.dpi/2.54);
  settings.cal={dpi:settings.dpi,countsPerCm:mean,cv,ratio,raw:calTrials.every(t=>t.raw),date:new Date().toISOString()};
  persist();
  refresh();
 }
 renderCal();
}
$('cal-clear').onclick=()=>{settings.cal=null;persist();calTrials=[];refresh();renderCal();};$('cal-dialog').addEventListener('close',()=>{calCapture=null;if(purpose==='cal')release();});
function animation(now){
 const dt=Math.max(0,(now-lastFrame)/1000);lastFrame=now;
 if($('arena').hidden){
  if(view==='home'&&!document.hidden&&now-previewFrame>33){
   previewFrame=now;preview.yaw=Math.sin(now*.00013)*.06;preview.pitch=-.065;
   preview.targets=[{x:2.8,y:2.5,z:20,r:.30,kind:'flick',u:.6,v:.4}];preview.draw(now);
  }
 }else if(probe){
  checkFrame(now);
 }else{
  if(run&&!run.paused&&!run.waiting){
   if(run.seg.phase==='rest')tickSegment(dt);
   else if(document.pointerLockElement&&$('arena-overlay').hidden){
    const current=run;
    if(dt>.25)frameGap(dt);
    else{run.gapBurst=0;tickSegment(dt);}
    if(run===current&&!run.paused)monitorFrame(dt);
   }
  }
  range?.draw(now);
 }
 if(feedbackUntil&&now>=feedbackUntil){$('shot-feedback').style.opacity='0';feedbackUntil=0;}
 if(now>stageUntil)$('stage-toast').classList.remove('show');
 requestAnimationFrame(animation);
}
const updateNotice=$('update-notice'),updateNoticeKey=KEY+'-seen-update',updateNoticeVersion='2026-12-26-range';
$('update-notice-close').onclick=()=>updateNotice.close();
updateNotice.addEventListener('close',()=>write(updateNoticeKey,updateNoticeVersion));
refresh();
if(read(updateNoticeKey,null)!==updateNoticeVersion)updateNotice.showModal();
requestAnimationFrame(animation);
})();
