/* Zhundian 2: original, experimental measurement code. No claim of clinical or esports validation. */
(function(root){
'use strict';
const YAW=.07,VERSION='2.2.0',clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const median=a=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2;};
const mad=a=>{const m=median(a);return median(a.map(x=>Math.abs(x-m)));};
const roundSens=s=>clamp(Math.round(s*1000)/1000,.001,10);
const fromCm=(dpi,cm)=>roundSens(914.4/(dpi*YAW*cm));
const cm360=(dpi,sens,countsPerCm)=>360/(sens*YAW*(countsPerCm||dpi/2.54));
function rng(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function blocks(values,reps,duration,adapt,phase,seed){const out=[],rand=rng(seed);for(let b=0;b<reps;b++){let order=shuffle(values,rand);if(out.length&&order[0]===out[out.length-1].sens)order.push(order.shift());for(const sens of order)out.push({phase,duration,adapt,sens,block:b,seed:seed+b*17117});}return out;}
function create(config,seed,id,created){const start=fromCm(config.dpi,40),deep=config.duration==='deep';return{version:VERSION,id,created,config:{...config,baseline:null},seed,start,values:deep?[80,57,40,28,20].map(cm=>fromCm(config.dpi,cm)).filter((x,i,a)=>a.indexOf(x)===i):[start],plan:deep?[{phase:'warm',duration:120,adapt:0,sens:start,seed},...blocks([80,57,40,28,20].map(cm=>fromCm(config.dpi,cm)).filter((x,i,a)=>a.indexOf(x)===i),2,24,0,'coarse',seed+101),{phase:'rest',duration:60,adapt:0,sens:start,seed}]:[{phase:'warm',duration:20,adapt:0,sens:start,seed},{phase:'sample',duration:80,adapt:0,sens:start,seed:seed+101},{phase:'observe',duration:20,adapt:0,sens:start,seed:seed+701}],index:0,records:[],model:null,input:{raw:true},pauses:0};}
// Find the endpoint of the first fast submovement, before subsequent correction.
function firstMovement(trace,distance){if(!trace||trace.length<7||distance<5)return null;const v=[];for(let i=1;i<trace.length;i++){const dt=(trace[i].t-trace[i-1].t)/1000;v.push(dt>0?(trace[i].p-trace[i-1].p)/dt:0);}const smooth=v.map((_,i)=>mean(v.slice(Math.max(0,i-2),Math.min(v.length,i+3))));let start=smooth.findIndex(x=>x>8);if(start<0)return null;let peak=0,peakIndex=start;for(let i=start;i<smooth.length&&trace[i].t-trace[start].t<600;i++){if(smooth[i]>peak){peak=smooth[i];peakIndex=i;}const falling=i>peakIndex+1&&smooth[i]<Math.max(5,peak*.22),reversal=i>peakIndex&&smooth[i]<-3;if((falling||reversal)&&trace[i].t-trace[start].t>=45){let end=i;if(falling){while(end+1<trace.length&&trace[end+1].t-trace[i].t<25)end++;if(mean(smooth.slice(i,Math.min(smooth.length,end+1)))>peak*.3)continue;}const p=trace[i].p,ratio=p/distance;if(ratio<.3||ratio>1.8)return null;return{ratio,amplitude:p,distance,startMs:trace[start].t,endMs:trace[i].t};}}return null;}
function fitGain(trials,start){const rows=trials.filter(t=>!t.adaptation&&!t.censored&&t.first&&t.distance>=5&&t.distance<=35),ratios=rows.map(t=>t.first.ratio),g0=median(ratios)||1,scale=Math.max(.025,mad(ratios)*1.4826);let g=g0;for(let k=0;k<6;k++){let num=0,den=0;for(const t of rows){const residual=t.first.ratio-g,w=Math.min(1,1.5*scale/Math.max(1e-9,Math.abs(residual))),d=t.distance;num+=w*d*t.first.amplitude;den+=w*d*d;}if(den)g=num/den;}
 const directions=new Set(rows.map(t=>t.direction)),half=rows.length>>1,drift=Math.abs(median(ratios.slice(0,half))-median(ratios.slice(half))),spread=mad(ratios)*1.4826;
 const reliable=rows.length>=18&&directions.size>=4&&spread<.20&&drift<.15&&g>.6&&g<1.5;
 const candidate=roundSens(start*clamp(1/g,.7,1.4));
 return{gain:g,spread,drift,count:rows.length,directions:directions.size,reliable,candidate:reliable?candidate:start,limited:Math.abs(1/g-clamp(1/g,.7,1.4))>.001,meaning:'首次动作校准偏差；不是已证实的性能最优值'};
}
function taskMetrics(trials,seconds){const hits=trials.filter(t=>t.hit).length,clicks=trials.filter(t=>!t.timeout).length,total=trials.length,accuracy=total?hits/total:0;const rate=seconds?hits/seconds:0;return{hits,clicks,total,accuracy,shotAccuracy:clicks?hits/clicks:0,rate,time:median(trials.filter(t=>t.hit).map(t=>t.ms)),error:median(trials.map(t=>Math.min(10,t.error))),score:100*(1-Math.exp(-rate/1.5))*Math.sqrt(accuracy)};}
function recordMetrics(record){const shots=record.trials||[],micro=shots.filter(t=>t.kind==='micro'&&!t.adaptation&&!t.censored),flick=shots.filter(t=>t.kind==='flick'&&!t.adaptation&&!t.censored);const m=taskMetrics(micro,record.microSeconds||0),f=taskMetrics(flick,record.flickSeconds||0),all=taskMetrics(shots.filter(t=>!t.adaptation&&!t.censored),(record.microSeconds||0)+(record.flickSeconds||0));const track=record.trackTime?record.onTime/record.trackTime:null;return{...all,micro:m,flick:f,tracking:track,trackError:record.trackTime?record.trackError/record.trackTime:null,score:all.score};}
function aggregate(records){const map=new Map();for(const r of records){if(['warm','rest','observe','sample'].includes(r.phase))continue;if(!map.has(r.sens))map.set(r.sens,[]);map.get(r.sens).push(r);}return[...map].map(([sens,rs])=>{const metrics=rs.map(recordMetrics),scores=metrics.map(m=>m.score),tracks=metrics.map(m=>m.tracking).filter(x=>x!==null);return{sens,n:rs.length,score:median(scores),spread:mad(scores)*1.4826,scores,hits:metrics.reduce((s,m)=>s+m.hits,0),trials:metrics.reduce((s,m)=>s+m.total,0),accuracy:mean(metrics.map(m=>m.accuracy)),rate:mean(metrics.map(m=>m.rate)),time:median(metrics.map(m=>m.time)),micro:mean(metrics.map(m=>m.micro.score)),flick:mean(metrics.map(m=>m.flick.score)),tracking:tracks.length?mean(tracks):null};}).sort((a,b)=>b.score-a.score);}
function refineValues(groups){if(!groups.length)return[];const best=groups[0],sorted=[...groups].sort((a,b)=>a.sens-b.sens),i=sorted.findIndex(x=>x.sens===best.sens),tol=Math.max(3,best.spread,groups[1]?.spread||0),near=groups.filter(g=>best.score-g.score<=tol);let vals;if(near.length>1){const lo=Math.min(...near.map(g=>g.sens)),hi=Math.max(...near.map(g=>g.sens));vals=[lo,Math.sqrt(lo*hi),hi];}else vals=[i?Math.sqrt(sorted[i-1].sens*best.sens):best.sens/1.4,best.sens,i<sorted.length-1?Math.sqrt(sorted[i+1].sens*best.sens):best.sens*1.4];return vals.map(roundSens).filter((x,i,a)=>a.indexOf(x)===i);}
function advance(session){if(session.index<session.plan.length)return false;const deep=session.config.duration==='deep',phases=session.plan.map(p=>p.phase);if(!deep&&!phases.includes('verify')){const sample=session.records.find(r=>r.phase==='sample');session.model=fitGain(sample?.trials||[],session.start);const a=session.start,b=session.model.candidate,modelUseful=session.model.reliable&&Math.abs(b/a-1)>=.04;
 const vals=modelUseful?[a,b]:[roundSens(a*.8),a,roundSens(a*1.25)];
 session.verificationMode=modelUseful?'model':'performance';
 const order=modelUseful?(session.seed%2?[b,a,a,b]:[a,b,b,a]):(()=>{const x=shuffle(vals,rng(session.seed+801));return[...x,...x.slice().reverse()];})();
 const duration=modelUseful?15:10,adapt=0;
 session.plan.push(...order.map((sens,i)=>({phase:'verify',duration,adapt,sens,block:i,seed:session.seed+9001+Math.floor(i/(modelUseful?2:3))*101})));
 session.values=[...new Set(vals)];return true;}
 if(deep&&!phases.includes('fine')){const vals=refineValues(aggregate(session.records.filter(r=>r.phase==='coarse')));session.fineValues=vals;session.plan.push(...blocks(vals,4,40,0,'fine',session.seed+6001),{phase:'rest',duration:60,adapt:0,sens:session.start,seed:session.seed});return true;}
 if(deep&&!phases.includes('validate')){const top=aggregate(session.records.filter(r=>r.phase==='fine')).slice(0,2).map(g=>g.sens),a=top[0]??session.start,b=top[1]??a;const seq=session.seed%2?[b,a,a,b]:[a,b,b,a];session.plan.push(...seq.map((sens,i)=>({phase:'validate',duration:60,adapt:0,sens,block:i,seed:session.seed+15001+Math.floor(i/2)*101})));return true;}return false;}
function kindAt(segment,elapsed){const q=elapsed/segment.duration;if(segment.phase==='observe')return'track';if(segment.phase==='sample'||segment.phase==='coarse'||segment.phase==='verify')return'mixed';if(segment.phase==='warm')return q<.65?'mixed':'track';if(segment.phase==='fine')return q<.375?'micro':q<.75?'flick':'track';if(segment.phase==='validate')return elapsed<23?'micro':elapsed<46?'flick':'track';return'mixed';}
function calibrationIssue(cal){
 if(!cal)return null;
 if(!cal.raw)return 'raw';
 if(cal.cv>.1)return 'spread';
 if(Math.abs(cal.ratio-1)>.15)return 'dpi';
 return null;
}
function analysis(session){
 const deep=session.config.duration==='deep',finalPhase=deep?'validate':'verify',final=aggregate(session.records.filter(r=>r.phase===finalPhase)),fine=aggregate(session.records.filter(r=>r.phase==='fine')),coarse=aggregate(session.records.filter(r=>r.phase==='coarse'));
 const usable=final.filter(g=>g.n>=2&&g.trials>=8&&g.hits>=3&&g.score>3),best=usable[0]||final[0],second=usable[1],tol=Math.max(3,best?.spread||0,second?.spread||0),near=best?usable.filter(g=>best.score-g.score<=tol).map(g=>g.sens):[];
 const measured=session.records.filter(r=>!['warm','rest'].includes(r.phase)),frames=measured.reduce((n,r)=>n+(r.frames||0),0),slow=measured.reduce((n,r)=>n+(r.slowFrames||0),0),lag=frames>0&&slow/frames>.08,cal=session.config.cal,calBad=!!calibrationIssue(cal);
 const enough=usable.length>=2,stable=!!best&&best.spread/Math.max(10,best.score)<.2,raw=session.input.raw===true,conditions=session.config.mode==='fps'&&raw&&!lag&&!calBad,eligible=conditions&&enough,agreement=!deep||fine[0]?.sens===best?.sens;
 const single=eligible&&stable&&!!second&&best.score-second.score>tol&&agreement,preferred=best?.sens??session.model?.candidate??session.start,reference=conditions&&final.length===1&&usable.length===1;
 const finalShots=session.records.filter(r=>r.phase===finalPhase).flatMap(r=>(r.trials||[]).filter(t=>!t.adaptation&&!t.censored)),corrections=finalShots.filter(t=>t.reversals>=2).length/Math.max(1,finalShots.length),observe=session.records.filter(r=>r.trackTime>0&&!['warm','rest'].includes(r.phase)),trackTime=observe.reduce((s,r)=>s+r.trackTime,0);
 return{final,fine,coarse,best,second,tol,near,usable:usable.length,lag,calBad,enough,stable,raw,eligible,single,preferred,reference,corrections,tracking:trackTime?observe.reduce((s,r)=>s+r.onTime,0)/trackTime:null,edge:deep&&fine.length>0&&(preferred===Math.min(...(session.fineValues||[]))||preferred===Math.max(...(session.fineValues||[]))),agreement,scope:deep?'深入比较；实验性判断':'短时实际比较；优先试用建议'};
}
// New targets are relative to the current aim; turn inward at room bounds without snapping the camera.
function targetAngles(originYaw,originPitch,dx,dy,maxPitch=.22){
 const inward=(origin,d,limit)=>Math.abs(origin+d)<=limit?origin+d:Math.abs(origin-d)<=limit?origin-d:clamp(origin+d,-limit,limit);
 const yaw=inward(originYaw,dx,.5);let pitch=inward(originPitch,dy,.22);
 if(pitch>maxPitch){const reflected=originPitch-(pitch-originPitch);pitch=reflected>=-.22&&reflected<=maxPitch?reflected:maxPitch;}
 return{yaw,pitch,deltaYaw:yaw-originYaw,deltaPitch:pitch-originPitch};
}
const pathCache=new Map();
function trackingPath(t,seed){let points=pathCache.get(seed);if(!points){const r=rng(seed);points=[{x:0,y:0}];for(let i=1;i<55;i++)points.push({x:(r()-.5)*.50,y:(r()-.5)*.10});if(pathCache.size>64)pathCache.delete(pathCache.keys().next().value);pathCache.set(seed,points);}const interval=1.15,k=Math.floor(Math.max(0,t)/interval),u=(Math.max(0,t)%interval)/interval,s=u*u*(3-2*u),a=points[k%points.length],b=points[(k+1)%points.length];return{yaw:a.x+(b.x-a.x)*s,pitch:a.y+(b.y-a.y)*s};}
const api={VERSION,YAW,mean,median,mad,rng,shuffle,roundSens,fromCm,cm360,create,blocks,firstMovement,fitGain,recordMetrics,aggregate,refineValues,advance,kindAt,calibrationIssue,analysis,trackingPath,targetAngles};root.Protocol=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
