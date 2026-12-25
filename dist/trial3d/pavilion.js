import * as T from 'three';
import {surface,group,box,rod,shape,bake,canvasMap,random} from './court-kit.js?v=yunxiu1';

const red=0xa03d2e,dark=0x52262a,amber=0xd89743,brass=0xfacd72,ink=0x15383e,jade=0x27766c,cedar=0x762a25;
const columns=(g,x,y,z,h,r)=>{
  rod(g,red,[x,y,z],[x,y+h,z],r,r*.88,12);
  for(const [u,a,b,col] of [[0,.15,1.28,0x665553],[.15,.14,1.14,amber],[.29,.045,1.15,brass],
                            [h-.25,.12,1.13,amber],[h-.13,.055,1.08,brass]]){
    rod(g,col,[x,y+u,z],[x,y+u+a,z],r*b,r*b,10);
  }
};
function bannerTexture(){
  const map=canvasMap(256,768,(c,w,h)=>{
    const gradient=c.createLinearGradient(0,0,w,24);
    ['#095b5c','#17877a','#126560','#0d574f','#1a8170'].forEach((x,i)=>gradient.addColorStop(i/4,x));
    c.fillStyle=gradient;c.beginPath();c.moveTo(0,0);c.lineTo(256,0);c.lineTo(256,660);c.lineTo(128,768);c.lineTo(0,660);c.fill();
    c.lineWidth=13;c.strokeStyle='#ffcb66';c.stroke();
    c.lineWidth=3;c.strokeStyle='#e7b564';c.stroke(new Path2D('M18 0V648L128 738L238 648V0'));
    c.translate(128,379);c.rotate(.48);
    c.fillStyle='#ffe59e';
    c.fill(new Path2D('M-4 122 C-1 -16 -107 4 -36 -157 L-37 -99 L-17 -187 Q0 -152 10 -121 L33 -140 L19 -92 L38 -108 L16 -38 L45 -65 C42 -6 5 16 3 40 L-6 169 L-11 139 L-15 43 L-25 8 L-20 14 Q-9 0 -19 -90 Z'));
    c.fillStyle='#d69e4a';c.fill(new Path2D('M-4 89 Q-24 11 6 -107 L-1 -7 L25 -34 L3 16 Z'));
    c.fillStyle='#f8d680';c.fillRect(-5,-224,8,9);
  });
  map.wrapS=map.wrapT=T.ClampToEdgeWrapping;
  return new T.MeshLambertMaterial({map,side:T.DoubleSide,alphaTest:.5});
}
const silk=bannerTexture();
function pennant(g,x,y,z,r){
  const cloth=group(g,x,y,z,r);
  rod(cloth,brass,[-.67,.02,0],[.67,.02,0],.042);
  const panel=surface(12,12,(a,b)=>[(a-.5)*1.08,-3.06*(1-b),.063*Math.sin(a*6+b*3.5)+.08*(1-b)]);
  shape(cloth,panel,silk);
  rod(cloth,amber,[0,-3,0],[0,-3.44,0],.038,.077);
  rod(cloth,brass,[0,-3.06,0],[0,-3.16,0],.084,.083);
}
function rail(g,x,y,z,width){
  box(g,dark,x,y+.51,z,width,.13,.12);box(g,red,x,y+.57,z,width,.036,.15);
  box(g,red,x,y+.11,z,width,.1,.1);
  for(let j=0;j<6;j++)box(g,cedar,x+width*((j+.5)/6-.5),y+.29,z,.071,.46,.082);
}
function bracket(g,x,y,z){
  box(g,amber,x,y-.2,z,.50,.14,.48);
  box(g,red,x,y-.04,z,.67,.21,.67);
  box(g,dark,x,y+.11,z,.58,.107,.88);
  for(let a of [-1,1]){
    box(g,amber,x+.27*a,y+.054,z+.189,.15,.56,.21).rotation.z=-.79*a;
    box(g,brass,x+.43*a,y+.265,z+.188,.26,.11,.26);
  }
  box(g,cedar,x,y+.24,z,.24,.24,1.2);
  box(g,brass,x,y+.24,z+.61,.21,.2,.03);
}
function span(g,col,points,t,depth){
  for(let j=1;j<points.length;j++){
    const p=points[j-1],q=points[j],dx=q[0]-p[0],dy=q[1]-p[1];
    box(g,col,(p[0]+q[0])*.5,(p[1]+q[1])*.5,p[2],Math.hypot(dx,dy)+.01,t,depth).rotation.z=Math.atan2(dy,dx);
  }
}
// Continuous, upswept eaves. Each rib follows the curvature of the roof.
function roof(g,y,half,depth,rise,curl,step,hip=false){
  const contour=(u,v)=>{
    const s=(2*u-1),edge=curl*Math.pow(Math.abs(s),6)*(1-.84*v);
    const d=hip?half:depth;
    return [s*(half-(hip?half*.87*v:0)),y+rise*(.52*v+.48*v*v)+edge,d-depth*v];
  };
  const mat=new T.MeshLambertMaterial({color:jade,side:T.DoubleSide});
  shape(g,surface(32,6,contour),mat);
  const lip=Array.from({length:33},(_,i)=>contour(i/32,0));
  for(const [col,k,h,z,w] of [[dark,-.19,.29,-.08,.23],[0xb47739,-.228,.034,.042,.058],[ink,-.068,.153,.019,.17],[0x4f9d85,0,.05,.102,.04]]){
    span(g,col,lip.map(([a,b,c])=>[a,b+k,c+z]),h,w);
  }
  const count=Math.ceil(2*half/step);
  for(let i=0;i<=count;i++){
    const [x,h,z]=contour(i/count,0),b=contour(i/count,.53),e=contour(i/count,1);
    const p=[x,h+.027,z+.1];
    rod(g,0x478d7b,p,b,hip?.047:.066,hip?.042:.065,5,true);
    rod(g,0x407e70,b,e,hip?.043:.065,hip?.014:.055,5,true);
    if(!hip){
      rod(g,0x8bb299,[x,h,z+.14],p,.084,.079,7);
      box(g,0xe4ad61,x,h-.161,z+.048,.069,.085,.035);
    }
  }
  if(hip){
    rod(g,0x6fa48c,contour(0,0),contour(0,1),.095,.084,8);
    for(let a of [-1,1]){
      const h=y+curl;
      rod(g,amber,[a*half,h,half],[a*(half+.20),h+.4,half+.2],.088,.01,6);
      rod(g,dark,[a*half,h,half],[a*half,h-.49,half],.021,.021,5);
      rod(g,brass,[a*half,h-.49,half],[a*half,h-.66,half],.051,.117,7);
    }
  }
}
export function gallery(scene,side){
  // Local +Z faces into the practice area.
  const g=group(scene,side*16.65,0,-1.65,-side*Math.PI/2);
  box(g,0xf7dfbf,0,2.95,-2.94,36,6.05,.36);
  box(g,0xe9cead,side*18.24,2.48,-1.6,.48,5,3.1);
  box(g,cedar,side*18.02,2.52,-1.92,.18,4.98,.24);
  box(g,0x876c61,0,.44,-1.28,36,.9,3.92);
  for(let j=0;j<27;j++){
    for(let row=0;row<2;row++)box(g,((j+row)%2?0x89939d:0x99a3ac),j*1.36-18+row*.57,.21+row*.407,.69,1.345,.397,.13);
  }
  box(g,0xbeb7ab,0,.879,-1.12,36,.113,3.94);
  box(g,0x605352,0,.755,.735,36,.064,.138);
  const step=4.43;
  for(let i=-4;i<=4;i++){
    const x=step*i;
    columns(g,x,.92,.04,3.56,.205);bracket(g,x,4.37,.05);
    box(g,cedar,x,2.83,-2.69,.25,4.48,.28);
    if(i===4)continue;
    const mid=x+step*.5;
    rail(g,mid,.94,.15,step);
    box(g,dark,mid,4.337,-2.75,step,.19,.16);
    // Wooden window screens, with warm translucent-looking paper panels.
    if((i+side)%3!==0){
      box(g,cedar,mid,2.52,-2.7,2.8,2.53,.2);
      box(g,0xe8ae72,mid,2.61,-2.58,2.44,2.03,.06);
      for(let k=-4;k<=4;k++)box(g,dark,mid+k*.276,2.64,-2.54,k%4?.04:.072,2.12,.08);
      for(let k=-2;k<=2;k++)box(g,dark,mid,2.63+k*.373,-2.525,2.5,.048,.05);
      box(g,amber,mid,1.30,-2.45,2.96,.077,.30);
    }
    if(i%2===0){
      const z=.06;
      rod(g,amber,[mid,4.54,z],[mid,4,z],.021);
      rod(g,dark,[mid,4,z],[mid,3.19,z],.14);
      rod(g,0xe65c2f,[mid,3.94,z],[mid,3.76,z],.15,.26,10);
      rod(g,0xf26a38,[mid,3.76,z],[mid,3.42,z],.26,.26,10);
      rod(g,0xe65c2f,[mid,3.42,z],[mid,3.24,z],.26,.15,10);
      for(let h of [3.2,3.96])rod(g,brass,[mid,h,z],[mid,h+.047,z],.17);
      rod(g,amber,[mid,3.21,z],[mid,2.92,z],.03,.052);
    }
  }
  box(g,cedar,0,4.71,0,35.8,.45,.38);box(g,0xd18c43,0,4.54,.23,35.8,.038,.17);
  box(g,dark,0,4.96,-.89,36,.18,3.88);
  for(let i=-40;i<=40;i++)box(g,red,i*.435,4.963,-.16,.145,.14,2.62).rotation.x=.13;
  box(g,0x3c7667,0,6.59,-1.93,36.6,.23,.23);
  roof(g,5.18,18.14,1.43,1.38,.95,.268);
  // Rear pitch and ridge close the roof from above.
  box(g,ink,0,5.83,-.95,36,1.25,2.09).rotation.x=.23;
  box(g,jade,0,6.38,-.77,36,.20,1.87).rotation.x=.17;
  for(const p of [-14.9,-7.15,3.1,12.52])pennant(g,p*side,4.65,.44,side*.58);
  bake(g);
}
export function pagoda(scene){
  const g=group(scene,25.6,0,-30.4,.046);
  box(g,0x76928f,0,2.88,0,9.1,5.8,9.1);
  for(let n=0;n<4;n++){
    const w=4.05-.354*n,y=5.25+3.18*n;
    box(g,0xeee1bc,0,y+1.29,0,w*2,2.62,w*2);
    box(g,dark,0,y-.09,0,w*2+.93,.23,w*2+.93);
    box(g,amber,0,y+.041,0,w*2+.97,.068,w*2+.97);
    for(let k=0;k<4;k++){
      const f=group(g,0,0,0,k*Math.PI/2);
      box(f,red,0,y+2.29,w,w*2+.35,.31,.27);
      box(f,amber,0,y+2.19,w+.169,w*2+.35,.069,.153);
      box(f,cedar,0,y+.54,w+.43,w*2+.97,.116,.11);
      const s=w/2;
      for(let i=-2;i<=2;i++){
        const x=i*s;
        box(f,red,x,y+1.09,w,.235,2.18,.29);
        box(f,amber,x,y+2.02,w+.02,.394,.22,.394);
        if(i===2)continue;
        const at=x+s*.5;
        box(f,cedar,at,y+1.41,w+.02,s-.33,1.39,.14);
        box(f,0xffda91,at,y+1.41,w+.10,s-.44,1.23,.03);
        for(let a of [-1,0,1]){
          box(f,dark,at+a*s*.202,y+1.39,w+.134,.056,1.18,.069);
          box(f,red,at+a*s*.29,y+.29,w+.431,.082,.66,.094);
        }
        box(f,dark,at,y+1.7,w+.154,s-.354,.06,.072);
      }
      const half=w+1.42;
      if(k===0)box(f,dark,0,y+2.413,0,half*1.86,.23,half*1.86);
      roof(f,y+2.63,half,half*.87,n===3?2.36:1.45,.89,.315,true);
    }
  }
  rod(g,amber,[0,19.14,0],[0,21.75,0],.21,.026,9);
  for(let i=0;i<5;i++)rod(g,i%2?brass:amber,[0,19.59+i*.27,0],[0,19.72+i*.27,0],.45-i*.07,.31-i*.057,10);
  bake(g);
}
