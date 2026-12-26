import * as T from 'three';
import {buildStage} from './stage.js?v=quiet1';
import {createOverlay} from './overlay.js?v=plume3';
import {killSounds,killTier} from './wings.js?v=plume2';

const el=id=>document.getElementById(id);
const standalone=!!el('view');
// The client creates the real WebGL context before fetching any 3D assets.
// A canceled import cannot attach a canvas or replace an active range.
let canvas,renderer,support;
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(65,16/9,.03,180);
camera.position.y=1.65;
camera.rotation.order='YXZ';
const clips={};
// Audio is optional. A blocked request or unsupported decoder must never
// delay entry or prevent the next target from spawning.
let soundsLoading;
export function loadSounds(){
  if(soundsLoading)return;
  const missing=['miss',...killSounds].filter(name=>!clips[name]);
  if(!missing.length)return;
  let decoder;
  try{decoder=new OfflineAudioContext(1,1,48000);}catch{return;}
  soundsLoading=Promise.all(missing.map(async name=>{
    for(const ext of ['.flac','.wav?single=2']){
      try{
        const response=await fetch(new URL(name+ext,import.meta.url),{signal:AbortSignal.timeout?.(10000),priority:'low'});
        if(!response.ok)continue;
        clips[name]=await decoder.decodeAudioData(await response.arrayBuffer());
        return;
      }catch{/* Retry using the original WAV, then continue silently. */}
    }
  })).finally(()=>{soundsLoading=null;});
}
const steps=Array.from({length:5},(_,i)=>'step'+i);
const recoil=Array.from({length:4},(_,i)=>'weapon/'+(i+1));
const deaths=Array.from({length:7},(_,i)=>'down'+i);
let overlay,CombatRange;
const poses={};

function makePose(image){
  const map=new T.Texture(image);
  map.colorSpace=T.SRGBColorSpace;
  map.needsUpdate=true;
  renderer.initTexture(map);
  return map;
}
export function prepareResources(surface,gun,stand){
  if(overlay)return;
  canvas=surface;
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.autoClear=false;
  renderer.setClearColor(0x08121a);
  support=buildStage(scene);
  poses.stand=makePose(stand);
  actor.material.map=poses.stand;
  overlay=createOverlay(gun,standalone,renderer);
  if(!standalone)window.CombatRange=CombatRange;
}

// Never hold up the test for effects. Switch each animation on only when
// the entire sequence is ready. A failed sequence keeps its static fallback.
export async function loadAnimations(loadImage){
  const groups=[
    {names:recoil,apply:images=>overlay.setRecoil(images)},
    ...[steps,deaths].map(frames=>({
      names:frames.map(name=>'actors/'+name),
      apply:images=>{
        const textures=images.map(makePose);
        frames.forEach((name,i)=>{poses[name]=textures[i];});
      }
    }))
  ];
  const queue=groups.flatMap(group=>{
    group.images=new Array(group.names.length);
    group.remaining=group.names.length;
    return group.names.map((name,index)=>async()=>{
      const image=await loadImage(name);
      group.images[index]=image;
      if(--group.remaining===0)group.apply(group.images);
    });
  });
  async function worker(){
    while(queue.length){
      try{await queue.shift()();}catch{/* Optional effects must never block aiming. */}
    }
  }
  await Promise.all(Array.from({length:4},worker));
}
const bot=new T.Group();
scene.add(bot);
const actor=new T.Sprite(new T.SpriteMaterial({transparent:true,alphaTest:.015,depthWrite:false}));
actor.center.set(32/64,1-44/128);
actor.renderOrder=3;
bot.add(actor);
const fallen=actor.clone();
fallen.material=actor.material.clone();
fallen.renderOrder=2;
scene.add(fallen);
// Show only the rim of the original sphere. Distance from the camera ray
// to its centre equals the ball radius at precisely the scoring boundary.
const rim=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{radius:{value:0},tracking:{value:false}},
  vertexShader:`
    uniform float radius;
    varying vec3 center;
    varying vec3 ray;
    void main(){
      center=modelViewMatrix[3].xyz;
      ray=center+vec3(position.xy*radius*4.,0.);
      gl_Position=projectionMatrix*vec4(ray,1.);
    }`,
  fragmentShader:`
    uniform float radius;
    uniform bool tracking;
    varying vec3 center;
    varying vec3 ray;
    void main(){
      float d=length(cross(normalize(ray),center))/radius;
      float edge=abs(d-1.)/max(.0001,fwidth(d));
      vec3 ink=tracking?vec3(1.,.62,.18):vec3(1.,.22,.26);
      gl_FragColor=vec4(ink,.88*(1.-smoothstep(.08,.89,edge)));
    }`
}));
rim.frustumCulled=false;
rim.renderOrder=4;
bot.add(rim);
const shadow=new T.Mesh(new T.CircleGeometry(1,36),new T.MeshBasicMaterial({color:0x27180e,transparent:true,opacity:.35,depthWrite:false}));
shadow.rotation.x=-Math.PI/2;
shadow.renderOrder=1;
scene.add(shadow);
// Statistics count all hits. Only consecutive hits advance the 1–5 feedback.
let streakTier=0;
let shots=0,kills=0,shotTime=-5000,hitTime=-5000,audio;
let viewW=0,viewH=0,focal=0,face=1,stride=0,prevX=null;
const screenHead=new T.Vector3();
const toHead=new T.Vector3();
const aimDir=new T.Vector3();
const bodyHeight=67,headRadius=5.5;
function viewport(width,height,horizontalFov,quality='hd'){
  viewW=Math.min(width,height*16/9);
  viewH=viewW*9/16;
  focal=viewW/(2*Math.tan(T.MathUtils.degToRad(horizontalFov)*.5));
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(viewH/(2*focal)));
  camera.updateProjectionMatrix();
  // Scale only the drawing buffer. All aiming, the DOM reticle and the
  // rifle cutout use the original CSS viewport and the same field of view.
  const limit=quality==='smooth'?1440:2880;
  const ratio=Math.min(devicePixelRatio,quality==='smooth'?1:1.7,limit/Math.max(width,height*16/9));
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  renderer.setSize(width,height,false);
  renderer.setViewport((width-viewW)/2,(height-viewH)/2,viewW,viewH);
  renderer.setScissor((width-viewW)/2,(height-viewH)/2,viewW,viewH);
  overlay.resize(viewW,viewH);
}
function placeBot(x,y,z,unit,tracking=false){
  bot.position.set(x,y,z);
  const foot=y-bodyHeight*unit;
  if(tracking){
    const delta=prevX===null?0:x-prevX;
    if(Math.abs(delta)>.0001)face=delta>0?-1:1;
    stride=(stride+Math.abs(delta)/(unit*10))%8;
    const k=[0,1,2,3,4,3,2,1][Math.floor(stride)];
    actor.material.map=Math.abs(delta)>.00001&&poses[steps[k]]?poses[steps[k]]:poses.stand;
    prevX=x;
  }else{
    face=1;prevX=null;actor.material.map=poses.stand;
  }
  // Flip UVs, not the sprite's centre or the head hit volume.
  actor.material.map.repeat.x=face;
  actor.material.map.offset.x=face<0?1:0;
  actor.scale.set(64*unit,128*unit,1);
  rim.material.uniforms.radius.value=headRadius*unit;
  rim.material.uniforms.tracking.value=tracking;
  support(x,foot,z,unit);
  shadow.position.set(x+.07,foot+.012,z-.06);
  shadow.scale.set(23*unit,8*unit,1);
}
function placeMeasured(t){
  // Multiplying both the vector from the eye and the target radius by
  // the same factor preserves the original angular hit test and trajectory.
  const ratio=Math.min(17.4/t.z,1.65/Math.max(.001,1.65-t.y+bodyHeight*t.r/headRadius));
  placeBot(t.x*ratio,1.65+(t.y-1.65)*ratio,-t.z*ratio,t.r*ratio/headRadius,t.kind==='track');
}
function playShot(hit){
  if(!audio||(standalone&&!el('sound').checked))return;
  const buffer=clips[hit?killSounds[streakTier-1]:'miss'];
  if(!buffer)return;
  const sample=audio.createBufferSource();
  sample.buffer=buffer;
  const volume=audio.createGain();
  volume.gain.value=.72;
  sample.connect(volume).connect(audio.destination);
  sample.start();
}
function recordShot(now,hit){
  shotTime=now;
  shots++;
  if(hit){
    kills++;
    streakTier=killTier(streakTier+1);
    hitTime=now;
    fallen.position.copy(bot.position);
    fallen.scale.copy(actor.scale);
  }else{
    streakTier=0;
  }
  playShot(hit);
}
function draw(now){
  const age=Math.max(0,now-hitTime);
  fallen.visible=age<305&&!!poses.down0;
  if(fallen.visible){
    fallen.material.map=poses[deaths[Math.min(6,Math.floor(age*.03))]];
    fallen.material.opacity=Math.min(1,(305-age)/86);
  }
  camera.updateMatrixWorld();
  screenHead.copy(bot.position).project(camera);
  const visible=bot.visible&&screenHead.z<1&&screenHead.z>0;
  if(visible){
    const dist=toHead.copy(bot.position).sub(camera.position).dot(camera.getWorldDirection(aimDir));
    const radius=actor.scale.y/128*headRadius*focal/dist;
    screenHead.set(viewW*(1+screenHead.x)/2,viewH*(1-screenHead.y)/2,radius);
  }
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  renderer.render(scene,camera);
  overlay.draw(renderer,now,shotTime,hitTime,shots,kills,streakTier,visible?screenHead:null);
}
if(standalone){
  loadSounds();
  const image=async name=>{
    const img=new Image();
    img.src=new URL(name+'.png',import.meta.url).href;
    await img.decode();
    return img;
  };
  prepareResources(el('view'),...await Promise.all(['weapon/0','actors/stand'].map(image)));
  loadAnimations(image);
  const menu=document.querySelector('main');
  const size=()=>viewport(innerWidth,innerHeight,Aim.FOV);
  // Untimed preview. Use the same sampler, mouse transfer function and hit
  // boundaries as the measured runs. No practice samples enter a report.
  const practice={mode:'fps',yaw:0,pitch:0,sens:Number(el('sens').value)};
  let task,seed,sampler,target,started=0,lastSpawn=0,pausedAt=0;
  function nextTarget(now){
    target=task==='track'?AimTargets.moving():AimTargets.shot(practice,task,sampler()).target;
    lastSpawn=now;
    placeMeasured(target);
  }
  function setupPractice(){
    task=el('task').value;
    practice.sens=Number(el('sens').value);
    practice.yaw=practice.pitch=0;
    shots=kills=streakTier=stride=0;
    prevX=null;
    shotTime=hitTime=-5000;
    seed=crypto.getRandomValues(new Uint32Array(1))[0];
    sampler=Protocol.redTargetSampler(seed,practice.sens,task);
    started=performance.now();
    pausedAt=started;
    nextTarget(started);
    renderPractice(started);
  }
  function shoot(now){
    if(task==='track'||now-shotTime<60)return;
    recordShot(now,Aim.Range.prototype.aimError.call(practice,target)<=1);
    nextTarget(now);
  }
  function renderPractice(now){
    if(task==='track'){
      AimTargets.track(target,Math.max(0,now-started)/1000,seed);
      placeMeasured(target);
    }else if(now-lastSpawn>=2000){
      streakTier=0;
      nextTarget(now);
    }
    camera.rotation.set(-practice.pitch,-practice.yaw,0,'YXZ');
    draw(now);
  }
  size();
  window.addEventListener('resize',()=>{size();draw(performance.now());});
  setupPractice();
  el('task').onchange=setupPractice;
  el('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  el('start').onclick=async()=>{
    if(!el('sens').reportValidity()||!el('sens').value)return;
    if(practice.sens!==Number(el('sens').value))setupPractice();
    if(el('sound').checked){
      audio??=new AudioContext();
      audio.resume();
    }
    try{await canvas.requestPointerLock({unadjustedMovement:true});}
    catch{try{await canvas.requestPointerLock();}catch{el('error').textContent='请点击重试鼠标捕获';}}
  };
  document.onpointerlockchange=()=>{
    menu.hidden=document.pointerLockElement===canvas;
    if(menu.hidden){
      const pause=performance.now()-pausedAt;
      started+=pause;lastSpawn+=pause;
    }else{
      pausedAt=performance.now();
      el('start').textContent='继续试打';
    }
  };
  document.onmousemove=e=>{
    if(!menu.hidden)return;
    Aim.Range.prototype.move.call(practice,e.movementX,e.movementY);
  };
  canvas.onmousedown=e=>{if(menu.hidden&&e.button===0)shoot(performance.now())};
  function renderFrame(now){
    if(menu.hidden)renderPractice(now);
    requestAnimationFrame(renderFrame);
  }
  el('start').disabled=false;
  el('start').textContent='进入靶场';
  requestAnimationFrame(renderFrame);
}else{
  CombatRange=class {
    constructor(crosshair,quality='hd'){
      const old=el('game');
      canvas.id='game';
      canvas.tabIndex=0;
      canvas.dataset.used='1';
      canvas.dataset.combat='1';
      old.replaceWith(canvas);
      this.canvas=canvas;
      this.mode='fps';
      this.quality=quality;
      support.setQuality(quality);
      this.reticle=window.mountReticle(canvas,crosshair);
      shots=kills=streakTier=0;
      this.reset();
    }
    resize(){
      this.idleFrame=false;
      const bounds=canvas.getBoundingClientRect();
      this.width=bounds.width||innerWidth;
      this.height=bounds.height||innerHeight;
      viewport(this.width,this.height,Aim.FOV,this.quality);
      this.v={x:(this.width-viewW)/2,y:(this.height-viewH)/2,w:viewW,h:viewH};
      this.f=focal;
    }
    reset(){
      this.idleFrame=false;
      Aim.Range.prototype.reset.call(this);
      shotTime=hitTime=-5000;
      prevX=null;
      stride=0;
    }
    setQuality(quality){
      if(this.quality===quality)return;
      this.quality=quality;
      support.setQuality(quality);
      this.resize();
    }
    move(dx,dy){Aim.Range.prototype.move.call(this,dx,dy);}
    aimError(target){return Aim.Range.prototype.aimError.call(this,target);}
    breakStreak(){streakTier=0;}
    fire(hit,context){
      audio=context;
      if(hit&&this.targets[0])placeMeasured(this.targets[0]);
      recordShot(performance.now(),hit);
    }
    draw(now){
      // Ready, rest and pause screens only need a new frame on entry/resize.
      const idle=!this.targets.length&&!el('arena-overlay').hidden;
      if(idle&&this.idleFrame)return;
      this.idleFrame=idle;
      camera.rotation.set(-this.pitch,-this.yaw,0,'YXZ');
      const t=this.targets[0];
      bot.visible=shadow.visible=!!t;
      if(t)placeMeasured(t);
      else support(0,0,0,0);
      draw(now);
    }
    destroy(){
      const blank=canvas.cloneNode(false);
      blank.removeAttribute('data-used');
      blank.removeAttribute('data-combat');
      canvas.replaceWith(blank);
      this.reticle.remove();
      audio=null;
    }
  };
}
