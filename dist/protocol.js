/* Zhundian 2: original, experimental measurement code. No claim of clinical or esports validation. */
(function(root){
'use strict';
const YAW=.07,VERSION='2.5.1',MIN_CANDIDATE_CHANGE=.04,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const median=a=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2;};
const mad=a=>{const m=median(a);return median(a.map(x=>Math.abs(x-m)));};
const roundSens=s=>clamp(Math.round(s*1000)/1000,.001,10);
const fromCm=(dpi,cm)=>roundSens(914.4/(dpi*YAW*cm));
const cm360=(dpi,sens,countsPerCm)=>360/(sens*YAW*(countsPerCm||dpi/2.54));
function rng(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function redTargetSampler(seed,sensitivity,kind){
 const small=kind==='micro',radians=Math.PI/180;
 const sampleSeed=seed^(small?0x243f6a88:0x13198a2e);
 // The block seed defines the target set. The sensitivity only changes its order.
 const sample=rng(sampleSeed),order=rng(sampleSeed^Math.imul(Math.round(sensitivity*1000),0x9e3779b1));
 const directionCount=small?8:4,targetsPerBand=small?1:2;
 let batch=[],index=0;
 return ()=>{
  if(index===batch.length){
   const targets=[];
   for(let direction=0;direction<directionCount;direction++){
    for(let band=0;band<3;band++){
     for(let repeat=0;repeat<targetsPerBand;repeat++){
      const distance=band+sample(),jitter=sample();
      let yaw,pitch;
      if(small){
       const radius=(1.2+distance)*radians;
       const angle=direction*Math.PI/4+(jitter-.5)*.22;
       yaw=radius*Math.cos(angle);
       pitch=radius*Math.sin(angle);
      }else{
       const horizontal=[1,-1,1,-1][direction],vertical=[-1,1,1,-1][direction];
       yaw=horizontal*(8+distance*(17/3))*radians;
       pitch=vertical*(.5+jitter*3.2)*radians;
      }
      targets.push({yaw,pitch,direction});
     }
    }
   }
   batch=shuffle(targets,order);
   index=0;
  }
  return batch[index++];
 };
}
function blocks(values,reps,duration,adapt,phase,seed){const out=[],rand=rng(seed);for(let b=0;b<reps;b++){let order=shuffle(values,rand);if(out.length&&order[0]===out[out.length-1].sens)order.push(order.shift());for(const sens of order)out.push({phase,duration,adapt,sens,block:b,seed:seed+b*17117});}return out;}
const DEEP_COARSE_DISTANCES=[80,57,40,28,20],DEEP_FINE_CANDIDATES=3,DEEP_SEGMENT_SECONDS=60,DEEP_REPEATS=2,REST_SECONDS=60;
const NEW_VALIDATION_CANDIDATE_COUNT=3;
const TUNE_MIN=.010,TUNE_MAX=9.090;
const DEFAULT_DEEP_TIMING={warmSeconds:0,coarseSeconds:DEEP_SEGMENT_SECONDS,fineRepeats:DEEP_REPEATS,fineSeconds:DEEP_SEGMENT_SECONDS};
const LEGACY_DEEP_TIMING={warmSeconds:120,coarseSeconds:24,fineRepeats:4,fineSeconds:40};
function deepTiming(session){
 // Earlier saved plans begin with an unscored warm-up.
 return !session||session.plan?.[0]?.phase==='coarse'?DEFAULT_DEEP_TIMING:LEGACY_DEEP_TIMING;
}
function comparisonStages(duration,session){
 const timing=deepTiming(session);
 const coarseCandidates=session?.values?.length??(duration==='tune'?3:DEEP_COARSE_DISTANCES.length);
 const validationCandidates=session?session.validationCandidateCount??2:NEW_VALIDATION_CANDIDATE_COUNT;
 return [
  {phase:'warm',seconds:timing.warmSeconds},
  {phase:'coarse',seconds:coarseCandidates*DEEP_REPEATS*timing.coarseSeconds},
  {phase:'rest',seconds:REST_SECONDS},
  {phase:'fine',seconds:DEEP_FINE_CANDIDATES*timing.fineRepeats*timing.fineSeconds},
  {phase:'rest',seconds:REST_SECONDS},
  {phase:'validate',seconds:validationCandidates*DEEP_REPEATS*DEEP_SEGMENT_SECONDS}
 ].filter(stage=>stage.seconds>0);
}
function durationSeconds(duration,session){
 return duration==='quick'?180:comparisonStages(duration,session).reduce((total,stage)=>total+stage.seconds,0);
}
function tuneSettings(original){
 const units=Math.round(original*1000);
 if(!Number.isFinite(original)||original<TUNE_MIN||original>TUNE_MAX||units/1000!==original){
  throw Error('请填写 0.010–9.090 之间的常用灵敏度，最多三位小数。');
 }
 // Round inward so the displayed endpoints stay inside the requested range.
 return [Math.ceil(units*9/10)/1000,original,Math.floor(units*11/10)/1000];
}
function create(config,seed,id,created){
 const tune=config.duration==='tune',deep=config.duration==='deep';
 const start=tune?config.originalSens:fromCm(config.dpi,40);
 const values=tune?tuneSettings(start):deep?[...new Set(DEEP_COARSE_DISTANCES.map(cm=>fromCm(config.dpi,cm)))]:[start];
 const plan=deep||tune?[
  ...blocks(values,DEEP_REPEATS,DEFAULT_DEEP_TIMING.coarseSeconds,0,'coarse',seed+101),
  {phase:'rest',duration:REST_SECONDS,adapt:0,sens:start,seed}
 ]:[
  {phase:'warm',duration:20,adapt:0,sens:start,seed},
  {phase:'sample',duration:80,adapt:0,sens:start,seed:seed+101},
  {phase:'observe',duration:20,adapt:0,sens:start,seed:seed+701}
 ];
 return {version:VERSION,id,created,...(deep||tune?{validationCandidateCount:NEW_VALIDATION_CANDIDATE_COUNT,randomRedTargets:true}:{}),config:{...config,baseline:null},seed,start,values,plan,index:0,records:[],model:null,input:{raw:true},pauses:0};
}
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
function trajectoryCandidate(records,best){
 const trials=records.filter(record=>record.sens===best).flatMap(record=>record.trials||[]);
 const model=fitGain(trials,best);
 return model.reliable&&Math.abs(model.candidate/best-1)>=MIN_CANDIDATE_CHANGE?model.candidate:null;
}
const comparisonMargin=(first,other)=>Math.max(4,2*first.spread,2*other.spread);
const geometricMidpoint=(first,other)=>roundSens(Math.sqrt(first*other));
function tuneChallenge(session,anchors,best,records,alreadyTested=anchors){
 const [low,,high]=session.values;
 const distinct=value=>value!==null&&value>=low&&value<=high&&alreadyTested.every(used=>Math.max(value,used)/Math.min(value,used)>=1+MIN_CANDIDATE_CHANGE-1e-9);
 const trajectory=trajectoryCandidate(records,best);
 if(distinct(trajectory))return trajectory;
 const midpoint=geometricMidpoint(...anchors);
 return distinct(midpoint)?midpoint:null;
}
function tuneFineValues(session,groups,records){
 const original=session.start;
 const best=groups[0]?.sens??original;
 const opponent=groups.find(group=>group.sens!==original)?.sens??session.values[0];
 const anchors=[original,opponent];
 const challenge=tuneChallenge(session,anchors,best,records);
 return [...anchors,challenge??session.values.find(value=>!anchors.includes(value))];
}
function tuneValidationValues(session,groups,records){
 const original=groups.find(group=>group.sens===session.start);
 const winner=groups[0];
 const otherValues=session.fineValues.filter(value=>value!==session.start);
 const opponents=groups.filter(group=>group.sens!==session.start);
 const [first,second]=opponents;
 if(!original||!first||!second)return session.fineValues;
 const coarse=aggregate(session.records.filter(record=>record.phase==='coarse'));
 const coarseOriginal=coarse.find(group=>group.sens===session.start);
 const originalLostCoarse=coarseOriginal&&coarseOriginal.score<coarse[0].score;
 const originalLostFine=winner.score-original.score>comparisonMargin(winner,original);
 const replaceOriginal=originalLostCoarse&&originalLostFine;
 const anchors=replaceOriginal?otherValues:[session.start,first.sens];
 if(!replaceOriginal&&winner.score-second.score<=comparisonMargin(winner,second))return session.fineValues;
 const challenge=tuneChallenge(session,anchors,winner.sens,records,session.fineValues);
 return challenge===null?session.fineValues:[...anchors,challenge];
}
function refineValues(groups,coarseRecords=[]){
 const [winner,runnerUp]=groups;
 if(!winner)return [];
 const best=winner.sens;
 if(!runnerUp)return [...new Set([roundSens(best/1.4),best,roundSens(best*1.4)])];

 const second=runnerUp.sens;
 const midpoint=geometricMidpoint(best,second);
 const trajectory=trajectoryCandidate(coarseRecords,best);

 let candidates=[best,second,midpoint];
 if(trajectory!==null){
  // Reuse the runner-up when the midpoint would repeat nearly the same test.
  const opponent=Math.abs(trajectory/midpoint-1)<MIN_CANDIDATE_CHANGE?second:midpoint;
  candidates=[best,opponent,trajectory];
 }
 return [...new Set(candidates)].sort((a,b)=>a-b);
}
function legacyFineValues(groups){
 const [winner,runnerUp]=groups;
 if(!winner)return [];
 const margin=Math.max(3,winner.spread,runnerUp?.spread||0);
 const nearby=groups.filter(group=>winner.score-group.score<=margin);
 const best=winner.sens;
 let values;
 if(nearby.length>1){
  const lowest=Math.min(...nearby.map(group=>group.sens));
  const highest=Math.max(...nearby.map(group=>group.sens));
  values=[lowest,Math.sqrt(lowest*highest),highest];
 }else{
  const sorted=[...groups].sort((a,b)=>a.sens-b.sens);
  const position=sorted.indexOf(winner);
  const lower=sorted[position-1],upper=sorted[position+1];
  values=[lower?Math.sqrt(lower.sens*best):best/1.4,best,upper?Math.sqrt(upper.sens*best):best*1.4];
 }
 return [...new Set(values.map(roundSens))];
}
function validationValues(groups,fineRecords,fallbackValues){
 const [winner,runnerUp]=groups;
 const best=winner?.sens??fallbackValues[0];
 const second=runnerUp?.sens??fallbackValues.find(value=>value!==best);
 const midpoint=geometricMidpoint(best,second);
 const trajectory=trajectoryCandidate(fineRecords,best);
 const distinctMidpoint=midpoint!==best&&midpoint!==second;
 const distinctTrajectory=trajectory!==null&&Math.abs(trajectory/second-1)>=MIN_CANDIDATE_CHANGE;
 const clearlyAhead=winner&&runnerUp&&winner.score-runnerUp.score>comparisonMargin(winner,runnerUp);

 if(clearlyAhead&&distinctMidpoint&&distinctTrajectory&&Math.abs(trajectory/midpoint-1)>=MIN_CANDIDATE_CHANGE){
  return [best,midpoint,trajectory];
 }
 if(distinctTrajectory)return [best,second,trajectory];
 if(distinctMidpoint)return [best,second,midpoint];

 // Rounding can collapse the midpoint onto an already tested setting.
 const fallback=[...groups.slice(2).map(group=>group.sens),...fallbackValues];
 return [best,second,fallback.find(value=>value!==best&&value!==second)];
}
function advance(session){if(session.index<session.plan.length)return false;const tune=session.config.duration==='tune',staged=tune||session.config.duration==='deep',threeWay=session.validationCandidateCount===NEW_VALIDATION_CANDIDATE_COUNT,phases=session.plan.map(p=>p.phase);if(!staged&&!phases.includes('verify')){const sample=session.records.find(r=>r.phase==='sample');session.model=fitGain(sample?.trials||[],session.start);const a=session.start,b=session.model.candidate,modelUseful=session.model.reliable&&Math.abs(b/a-1)>=MIN_CANDIDATE_CHANGE;
 const vals=modelUseful?[a,b]:[roundSens(a*.8),a,roundSens(a*1.25)];
 session.verificationMode=modelUseful?'model':'performance';
 const order=modelUseful?(session.seed%2?[b,a,a,b]:[a,b,b,a]):(()=>{const x=shuffle(vals,rng(session.seed+801));return[...x,...x.slice().reverse()];})();
 const duration=modelUseful?15:10,adapt=0;
 session.plan.push(...order.map((sens,i)=>({phase:'verify',duration,adapt,sens,block:i,seed:session.seed+9001+Math.floor(i/(modelUseful?2:3))*101})));
 session.values=[...new Set(vals)];return true;}
 if(staged&&!phases.includes('fine')){
  const coarseRecords=session.records.filter(r=>r.phase==='coarse');
  const groups=aggregate(coarseRecords);
  const vals=tune?tuneFineValues(session,groups,coarseRecords):threeWay?refineValues(groups,coarseRecords):legacyFineValues(groups);
  session.fineValues=vals;
  const timing=deepTiming(session);
  session.plan.push(...blocks(vals,timing.fineRepeats,timing.fineSeconds,0,'fine',session.seed+6001),{phase:'rest',duration:REST_SECONDS,adapt:0,sens:session.start,seed:session.seed});
  return true;
 }
 if(staged&&!phases.includes('validate')){
  const fineRecords=session.records.filter(record=>record.phase==='fine');
  const fine=aggregate(fineRecords);
  const seed=session.seed+15001;
  if(threeWay){
   const values=tune?tuneValidationValues(session,fine,fineRecords):validationValues(fine,fineRecords,session.values);
   session.plan.push(...blocks(values,DEEP_REPEATS,DEEP_SEGMENT_SECONDS,0,'validate',seed));
  }else{
   const a=fine[0]?.sens??session.start,b=fine[1]?.sens??a;
   const order=session.seed%2?[b,a,a,b]:[a,b,b,a];
   session.plan.push(...order.map((sens,i)=>({phase:'validate',duration:DEEP_SEGMENT_SECONDS,adapt:0,sens,block:i,seed:seed+Math.floor(i/2)*101})));
  }
  return true;
 }
 return false;
}
function kindAt(segment,elapsed){
 const {phase,duration}=segment;
 if(phase==='validate'||(duration===DEEP_SEGMENT_SECONDS&&(phase==='coarse'||phase==='fine'))){
  return elapsed<23?'micro':elapsed<46?'flick':'track';
 }
 if(phase==='observe')return 'track';
 if(phase==='warm')return elapsed/duration<.65?'mixed':'track';
 if(phase==='fine')return elapsed/duration<.375?'micro':elapsed/duration<.75?'flick':'track';
 return 'mixed';
}
function calibrationIssue(cal){
 if(!cal)return null;
 if(!cal.raw)return 'raw';
 if(cal.cv>.1)return 'spread';
 if(Math.abs(cal.ratio-1)>.15)return 'dpi';
 return null;
}
const hasUsableResults=group=>group.n>=2&&group.trials>=8&&group.hits>=3&&group.score>3;
// The preview and live monitor warn against the same limit as the report.
const slowFrame=seconds=>seconds>.04;
const unstableFrames=(frames,slow)=>frames>0&&slow/frames>.08;
function tuneResult(originalSens,final,fine,best){
 const originalFinal=final.find(group=>group.sens===originalSens);
 const sameStage=originalFinal?final:fine;
 const original=sameStage.find(group=>group.sens===originalSens);
 const opponent=sameStage.find(group=>group.sens===best?.sens);
 if(best?.sens===originalSens)return {status:'keep',originalSens};
 if(!original||!opponent||!hasUsableResults(original)||!hasUsableResults(opponent))return {status:'unconfirmed',originalSens};
 if(opponent.score-original.score>comparisonMargin(opponent,original)){
  return {status:'adjust',originalSens,value:best.sens,comparedIn:originalFinal?'validate':'fine'};
 }
 return {status:'keep',originalSens};
}
function analysis(session){
 const tune=session.config.duration==='tune',deep=tune||session.config.duration==='deep',finalPhase=deep?'validate':'verify',final=aggregate(session.records.filter(r=>r.phase===finalPhase)),fine=aggregate(session.records.filter(r=>r.phase==='fine')),coarse=aggregate(session.records.filter(r=>r.phase==='coarse'));
 const usable=final.filter(hasUsableResults),best=usable[0]||final[0],second=usable[1],tol=Math.max(3,best?.spread||0,second?.spread||0),near=best?usable.filter(g=>best.score-g.score<=tol).map(g=>g.sens):[];
 const measured=session.records.filter(r=>!['warm','rest'].includes(r.phase)),frames=measured.reduce((n,r)=>n+(r.frames||0),0),slow=measured.reduce((n,r)=>n+(r.slowFrames||0),0),lag=unstableFrames(frames,slow),cal=session.config.cal,calBad=!!calibrationIssue(cal);
 const enough=usable.length>=2,stable=!!best&&best.spread/Math.max(10,best.score)<.2,raw=session.input.raw===true,conditions=session.config.mode==='fps'&&raw&&!lag&&!calBad,eligible=conditions&&enough,agreement=!deep||fine[0]?.sens===best?.sens;
 const single=eligible&&stable&&!!second&&best.score-second.score>tol&&agreement,preferred=best?.sens??session.model?.candidate??session.start,reference=conditions&&final.length===1&&usable.length===1;
 const finalShots=session.records.filter(r=>r.phase===finalPhase).flatMap(r=>(r.trials||[]).filter(t=>!t.adaptation&&!t.censored)),corrections=finalShots.filter(t=>t.reversals>=2).length/Math.max(1,finalShots.length),observe=session.records.filter(r=>r.trackTime>0&&!['warm','rest'].includes(r.phase)),trackTime=observe.reduce((s,r)=>s+r.trackTime,0);
 return{final,fine,coarse,best,second,tol,near,usable:usable.length,lag,calBad,enough,stable,raw,eligible,single,preferred,reference,corrections,tracking:trackTime?observe.reduce((s,r)=>s+r.onTime,0)/trackTime:null,edge:deep&&!tune&&fine.length>0&&(preferred===Math.min(...(session.fineValues||[]))||preferred===Math.max(...(session.fineValues||[]))),agreement,scope:deep?'深入比较；实验性判断':'短时实际比较；优先试用建议',...(tune?{tune:tuneResult(session.start,final,fine,best)}:{})};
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
const api={VERSION,YAW,mean,median,mad,rng,shuffle,roundSens,fromCm,cm360,create,blocks,redTargetSampler,firstMovement,fitGain,recordMetrics,aggregate,refineValues,advance,comparisonStages,durationSeconds,tuneSettings,kindAt,calibrationIssue,hasUsableResults,slowFrame,unstableFrames,analysis,trackingPath,targetAngles};root.Protocol=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
