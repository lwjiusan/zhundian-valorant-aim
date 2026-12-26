/* Deterministic tasks and a perspective camera. No external graphics dependency. */
(function(root){
'use strict';
const DEG=Math.PI/180, YAW=.07, FOV=103;
function rng(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function shuffle(items,random=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const median=a=>{if(!a.length)return 0;let b=[...a].sort((x,y)=>x-y),m=b.length>>1;return b.length%2?b[m]:(b[m-1]+b[m])/2;};
const sd=a=>a.length<2?0:Math.sqrt(mean(a.map(x=>(x-mean(a))**2)));
function cm360(dpi,sens,countsPerCm){return 360/(YAW*sens*(countsPerCm||dpi/2.54));}
function candidates(dpi,baseline,mode){const base=baseline||300/dpi;return(mode==='deep'?[.6,.78,1,1.28,1.65]:[.75,1,1.33]).map(v=>Math.max(.01,Math.min(10,Math.round(base*v*1000)/1000))).filter((v,i,a)=>a.indexOf(v)===i);}
function schedule(values,blocks,seed){const random=rng(seed),s=[];for(let b=0;b<blocks;b++){let order=shuffle(values,random);if(b&&order[0]===s[s.length-1].sens){order.push(order.shift());}for(let sens of order)s.push({sens,block:b,seed:seed+b*7919,phase:'screen'});}return s;}
function taskSummary(t){if(t.kind==='track')return{accuracy:t.sampleTime?t.onTime/t.sampleTime:0,throughput:0,error:mean(t.errors),samples:t.sampleTime};return{accuracy:t.shots?t.hits/t.shots:0,throughput:t.hits/t.duration,error:median(t.errors),samples:t.hits,latency:median(t.times)};}
function roundScore(tasks){const p=taskSummary(tasks[0]),s=taskSummary(tasks[1]),t=taskSummary(tasks[2]);
// Bounded hit throughput: both speed and accuracy matter. Heuristic, not a validated scale.
const precision=100*(1-Math.exp(-p.throughput/1.6))*Math.sqrt(p.accuracy);
const switching=100*(1-Math.exp(-s.throughput/1.8))*Math.sqrt(s.accuracy);
return{score:.45*precision+.40*switching+.15*100*t.accuracy,precision,switching,tracking:100*t.accuracy,accuracy:(p.accuracy+s.accuracy)/2,hits:p.samples+s.samples,latency:median([...tasks[0].times,...tasks[1].times]),error:(p.error+s.error)/2};}
function aggregate(rounds){const groups=new Map();for(const r of rounds){if(!groups.has(r.sens))groups.set(r.sens,[]);groups.get(r.sens).push(r);}return [...groups].map(([sens,rs])=>{const sums=rs.map(r=>roundScore(r.tasks));const scores=sums.map(s=>s.score);return{sens,n:rs.length,score:median(scores),spread:sd(scores),scores,accuracy:mean(sums.map(s=>s.accuracy)),precision:mean(sums.map(s=>s.precision)),switching:mean(sums.map(s=>s.switching)),tracking:mean(sums.map(s=>s.tracking)),latency:median(sums.map(s=>s.latency)),hits:sums.reduce((n,s)=>n+s.hits,0),frames:rs.reduce((n,r)=>n+(r.frameCount||0),0),slowFrames:rs.reduce((n,r)=>n+(r.slowFrames||0),0)};}).sort((a,b)=>b.score-a.score);}
class Range{
 constructor(canvas,preview=false){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.preview=preview;this.yaw=0;this.pitch=0;this.sens=.42;this.mode='fps';this.cursor={x:0,y:0};this.targets=[];this.flashes=[];this.width=0;this.height=0;this.resize();}
 resize(){const r=this.canvas.getBoundingClientRect();this.width=r.width||800;this.height=r.height||450;const d=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.round(this.width*d);this.canvas.height=Math.round(this.height*d);this.ctx.setTransform(d,0,0,d,0,0);let w=this.width,h=w*9/16;if(h>this.height){h=this.height;w=h*16/9;}this.v={x:(this.width-w)/2,y:(this.height-h)/2,w,h};this.f=w/(2*Math.tan(FOV*DEG/2));this.cursor={x:this.width/2,y:this.height/2};}
 reset(){this.yaw=0;this.pitch=0;this.cursor={x:this.width/2,y:this.height/2};this.targets=[];this.flashes=[];}
 move(dx,dy){if(this.mode==='fps'){this.yaw+=dx*YAW*this.sens*DEG;this.pitch=Math.max(-1.1,Math.min(1.1,this.pitch+dy*YAW*this.sens*DEG));}else{this.cursor.x=Math.max(this.v.x,Math.min(this.v.x+this.v.w,this.cursor.x+dx*this.sens*2));this.cursor.y=Math.max(this.v.y,Math.min(this.v.y+this.v.h,this.cursor.y+dy*this.sens*2));}}
 cameraPoint(p){const x=p.x,y=p.y-1.65,z=p.z,co=Math.cos(this.yaw),si=Math.sin(this.yaw),cp=Math.cos(this.pitch),sp=Math.sin(this.pitch),xx=x*co-z*si,zz=x*si+z*co;return{x:xx,y:y*cp+zz*sp,z:-y*sp+zz*cp};}
 screenPoint(p){return{x:this.width/2+p.x*this.f/p.z,y:this.height/2-p.y*this.f/p.z,z:p.z};}
 project(p){const q=this.cameraPoint(p);return q.z<.3?null:this.screenPoint(q);}
 clipEdge(a,b){const t=(.3-a.z)/(b.z-a.z);return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:.3};}
 polygon(points,fill,stroke){const verts=points.map(p=>this.cameraPoint(p)),out=[];for(let i=0;i<verts.length;i++){const a=verts[i],b=verts[(i+1)%verts.length];if(a.z>=.3)out.push(a);if((a.z>=.3)!==(b.z>=.3))out.push(this.clipEdge(a,b));}if(out.length<3)return;const p=out.map(v=>this.screenPoint(v)),c=this.ctx;c.beginPath();p.forEach((v,i)=>i?c.lineTo(v.x,v.y):c.moveTo(v.x,v.y));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=.7;c.stroke();}}
 line(a,b,color,width=1){let aa=this.cameraPoint(a),bb=this.cameraPoint(b);if(aa.z<.3&&bb.z<.3)return;if(aa.z<.3)aa=this.clipEdge(aa,bb);if(bb.z<.3)bb=this.clipEdge(bb,aa);const p=this.screenPoint(aa),q=this.screenPoint(bb),c=this.ctx;c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.stroke();}
 box(x,y,z,w,h,d){this.polygon([{x,y,z},{x:x+w,y,z},{x:x+w,y:y+h,z},{x,y:y+h,z}],'#2f3e46','#69747a');this.polygon([{x:x+w,y,z},{x:x+w,y,z:z+d},{x:x+w,y:y+h,z:z+d},{x:x+w,y:y+h,z}],'#202e35','#4f6069');this.polygon([{x,y:y+h,z},{x:x+w,y:y+h,z},{x:x+w,y:y+h,z:z+d},{x,y:y+h,z:z+d}],'#45535a','#6b777d');this.line({x:x+.15,y:y+.15,z:z-.01},{x:x+w-.15,y:y+h-.15,z:z-.01},'#4d5c65');}
 drawWarmRoom(){
  const c=this.ctx;
  const quad=(a,b,c,d,fill)=>this.polygon([a,b,c,d].map(([x,y,z])=>({x,y,z})),fill);
  const floor=c.createLinearGradient(0,this.v.y+this.v.h*.48,0,this.v.y+this.v.h);
  floor.addColorStop(0,'#62574c');floor.addColorStop(1,'#827468');
  const wall=c.createLinearGradient(0,this.v.y+this.v.h*.25,0,this.v.y+this.v.h*.62);
  wall.addColorStop(0,'#726356');wall.addColorStop(1,'#534940');
  quad([-14.5,0,-4],[14.5,0,-4],[14.5,0,28],[-14.5,0,28],floor);
  quad([-14.5,9.5,-4],[-14.5,9.5,28],[14.5,9.5,28],[14.5,9.5,-4],'#42382f');
  quad([-14.5,0,28],[14.5,0,28],[14.5,9.5,28],[-14.5,9.5,28],wall);
  for(let x=-12;x<=12;x+=3)this.line({x,y:0,z:27.99},{x,y:9.5,z:27.99},'#4e443c80');
  for(const y of [2.6,5.3,7.9])this.line({x:-14.5,y,z:27.99},{x:14.5,y,z:27.99},'#4e443c80');
  for(let i=-1;i<=1;i++){
   const x=i*.79-.18;
   quad([x,5.3,27.91],[x+.36,5.3,27.91],[x+.36,6.48,27.91],[x,6.48,27.91],'#7d2721');
  }
  for(const side of [-1,1]){
   const x=side*14.5;
   quad([x,0,-4],[x,0,28],[x,9.5,28],[x,9.5,-4],wall);
   const ledge=side*11.8;
   quad([ledge,0,5],[ledge,0,18],[ledge,2.47,18],[ledge,2.47,5],'#564a3e');
   quad([x,2.47,5],[x,2.47,18],[ledge,2.47,18],[ledge,2.47,5],'#776958');
   for(const z of [5,11.5,18])this.line({x:ledge,y:2.47,z},{x:ledge,y:3.64,z},'#968676',1.4);
   this.line({x:ledge,y:3.64,z:5},{x:ledge,y:3.64,z:18},'#a39280',1.8);
   for(let z=10.8;z<15.2;z+=.28)this.line({x:x-side*.02,y:6.8,z},{x:x-side*.02,y:8.45,z},'#8c6b49',1.2);
   const lane=side*7.6;
   this.line({x:lane,y:.01,z:3},{x:lane,y:.01,z:24},'#9e4437',1.2);
  }
  for(const z of [26,19,10]){
   quad([-14.5,8.72,z],[14.5,8.72,z],[14.5,9.5,z],[-14.5,9.5,z],'#4f4439');
  }
  for(const x of [-7.12,6.38]){
   for(const z of [5,16,24])quad([x,9.26,z],[x+.73,9.26,z],[x+.73,9.26,z+2.88],[x,9.26,z+2.88],'#fff3dc');
  }
 }
 draw(time=0){const c=this.ctx,w=this.width,h=this.height,v=this.v;c.clearRect(0,0,w,h);c.fillStyle='#080f14';c.fillRect(0,0,w,h);c.save();c.beginPath();c.rect(v.x,v.y,v.w,v.h);c.clip();const bg=c.createLinearGradient(0,v.y,0,v.y+v.h);bg.addColorStop(0,'#172731');bg.addColorStop(.6,'#273741');bg.addColorStop(1,'#131e25');c.fillStyle=bg;c.fillRect(v.x,v.y,v.w,v.h);
 if(this.drawBackdrop){this.drawBackdrop();}
 else if(this.mode==='fps'&&!this.preview){this.drawWarmRoom();}
 else if(this.mode==='fps'){
 this.polygon([{x:-28,y:0,z:3},{x:28,y:0,z:3},{x:28,y:0,z:30},{x:-28,y:0,z:30}],'#29343a');
 this.polygon([{x:-28,y:0,z:28},{x:28,y:0,z:28},{x:28,y:12,z:28},{x:-28,y:12,z:28}],'#35424b');
 this.polygon([{x:-15,y:0,z:3},{x:-15,y:0,z:28},{x:-15,y:12,z:28},{x:-15,y:12,z:3}],'#27333b');
 this.polygon([{x:15,y:0,z:3},{x:15,y:12,z:3},{x:15,y:12,z:28},{x:15,y:0,z:28}],'#24323a');
 for(let x=-24;x<=24;x+=3){this.line({x,y:0,z:3},{x,y:0,z:28},'#52606866');this.line({x,y:0,z:27.99},{x,y:12,z:27.99},'#50606a');}
 for(let z=4;z<=28;z+=3)this.line({x:-25,y:0,z},{x:25,y:0,z},'#53606877');
 for(let y=0;y<=12;y+=3)this.line({x:-28,y,z:27.99},{x:28,y,z:27.99},'#55616a');
 this.line({x:-8,y:.015,z:6},{x:-8,y:.015,z:26},'#d8525e',2);this.line({x:8,y:.015,z:6},{x:8,y:.015,z:26},'#d8525e',2);
 this.polygon([{x:-13,y:9,z:4},{x:-12.5,y:9,z:4},{x:-12.5,y:9,z:27},{x:-13,y:9,z:27}],'#b1c9ce');
 this.polygon([{x:12.5,y:9,z:4},{x:13,y:9,z:4},{x:13,y:9,z:27},{x:12.5,y:9,z:27}],'#b1c9ce');
 this.box(-9,0,19,2.8,2.5,2);this.box(6.8,0,22,2.5,1.8,2);this.box(-3,0,26,5,.6,1);
 const wallText=this.project({x:0,y:7.7,z:27.9});if(wallText){c.textAlign='center';c.font=`800 ${Math.max(12,180/ wallText.z)}px sans-serif`;c.fillStyle='#75848c';c.fillText('ZHUNDIAN  /  RANGE 01',wallText.x,wallText.y);}
 }else{c.strokeStyle='#50657426';c.lineWidth=1;for(let x=v.x;x<v.x+v.w;x+=40){c.beginPath();c.moveTo(x,v.y);c.lineTo(x,v.y+v.h);c.stroke();}for(let y=v.y;y<v.y+v.h;y+=40){c.beginPath();c.moveTo(v.x,y);c.lineTo(v.x+v.w,y);c.stroke();}}
 const visible=[];for(const t of this.targets){const p=this.mode==='flat'?{x:v.x+t.u*v.w,y:v.y+t.v*v.h,z:20}:this.project(t);if(!p)continue;const r=this.mode==='flat'?t.r*v.h/12:t.r*this.f/p.z;visible.push({t,p,r});c.save();c.translate(p.x,p.y);c.shadowColor='#ff5862';c.shadowBlur=this.preview?12:5;c.fillStyle=t.kind==='track'?'#f17b59':'#ff5867';c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();c.shadowBlur=0;c.strokeStyle='#ffe3da';c.lineWidth=Math.max(1,r*.09);c.beginPath();c.arc(0,0,r*.72,0,Math.PI*2);c.stroke();c.fillStyle='#ffe8e0';c.beginPath();c.arc(0,0,r*.23,0,Math.PI*2);c.fill();c.restore();}
 this.visible=visible;
 for(let f of this.flashes){const age=time-f.time;if(age>350)continue;const p=this.mode==='flat'?{x:v.x+f.t.u*v.w,y:v.y+f.t.v*v.h,z:20}:this.project(f.t);if(!p)continue;const r=8+age*.04;c.strokeStyle=`rgba(255,160,160,${1-age/350})`;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.stroke();}this.flashes=this.flashes.filter(f=>time-f.time<350);
 if(this.mode==='fps'&&this.crosshair){root.Crosshair.draw(c,this.crosshair,w/2,h/2);c.restore();return;}
 const cross=this.mode==='fps'?{x:w/2,y:h/2}:this.cursor;c.strokeStyle='#e2f0e8';c.lineWidth=1.5;c.shadowColor='#000';c.shadowBlur=3;for(const [x,y,a,b]of[[-9,0,-4,0],[4,0,9,0],[0,-9,0,-4],[0,4,0,9]]){c.beginPath();c.moveTo(cross.x+x,cross.y+y);c.lineTo(cross.x+a,cross.y+b);c.stroke();}c.fillStyle='#d8e8e1';c.fillRect(cross.x-.7,cross.y-.7,1.4,1.4);c.shadowBlur=0;c.restore();}
 aimError(target){if(this.mode==='flat'){const v=this.v;const x=v.x+target.u*v.w,y=v.y+target.v*v.h,r=target.r*v.h/12;return Math.hypot(this.cursor.x-x,this.cursor.y-y)/r;}const dx=target.x,dy=target.y-1.65,dz=target.z;const len=Math.hypot(dx,dy,dz);const dir={x:Math.sin(this.yaw)*Math.cos(this.pitch),y:-Math.sin(this.pitch),z:Math.cos(this.yaw)*Math.cos(this.pitch)};const cos=(dir.x*dx+dir.y*dy+dir.z*dz)/len;const angle=Math.acos(Math.max(-1,Math.min(1,cos)));return angle/Math.asin(Math.min(1,target.r/len));}
}
const api={DEG,YAW,FOV,rng,shuffle,mean,median,sd,cm360,candidates,schedule,roundScore,aggregate,Range};root.Aim=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
