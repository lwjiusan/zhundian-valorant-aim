import * as T from 'three';
import {bake,box,canvasMap,group,random,resetKit,rod,shape} from './court-kit.js?v=yunxiu1';

// 云岫庭 · 静院. The eye is fixed, so light and contact shadows can be baked
// directly into the surfaces. No shadow pass, lights, or panorama download.
const PI=Math.PI,TAU=PI*2;
const stone=new Map();
function pigment(color){
  if(!stone.has(color))stone.set(color,new T.MeshBasicMaterial({color}));
  return stone.get(color);
}
function block(g,color,...dims){return box(g,pigment(color),...dims);}
function ramp(c,xy,stops){
  const p=c.createLinearGradient(...xy);
  for(const [k,v] of stops)p.addColorStop(k,v);
  return p;
}
function grain(c,w,h){
  const rng=random(144);
  const pixels=c.getImageData(0,0,w,h);
  const p=pixels.data;
  for(let i=0;i<p.length;i+=4){
    const n=(rng()-.5)*5;
    p[i]+=n;p[i+1]+=n;p[i+2]+=n;
  }
  c.putImageData(pixels,0,0);
}
function wash(c,w,h,xy,stops){
  c.fillStyle=ramp(c,xy,stops);c.fillRect(0,0,w,h);
}

// A surround of overlapping ridgelines. The peaks are outside the aiming area.
function landscape(scene,details){
  const sky=new T.SphereGeometry(149,48,24);
  const colors=[],p=sky.attributes.position;
  const haze=new T.Color(0xfff3dc),blue=new T.Color(0x85bdcf),top=new T.Color(0x5a9cbb);
  const sun=new T.Vector3(.54,.487,-1).normalize();
  for(let i=0;i<p.count;i++){
    const ray=new T.Vector3().fromBufferAttribute(p,i).normalize();
    const col=haze.clone().lerp(blue,T.MathUtils.smoothstep(ray.y,.08,.65))
       .lerp(top,T.MathUtils.smoothstep(ray.y,.65,1));
    col.lerp(new T.Color(0xffecd3),.56*Math.pow(Math.max(0,ray.dot(sun)),16));
    colors.push(...col.toArray());
  }
  sky.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  scene.add(new T.Mesh(sky,new T.MeshBasicMaterial({side:T.BackSide,vertexColors:true})));
  const disc=new T.Mesh(new T.CircleGeometry(5.6,64),pigment(0xfff7df));
  disc.position.copy(sun).multiplyScalar(133);scene.add(disc);
  const hills=group(scene),fine=group(details);
  for(const [layer,distance,base,color,mist] of [
    [0,104,.406,0xabc5c5,0xffefdc],[1,83,.334,0x8caeb3,0xe3e6d7],
    [2,67,.194,0x75979b,0xd4e0d8],[3,49,.08,0x698c8c,0xbad0c4]]){
    const n=360,vertices=[],inks=[],index=[];
    for(let i=0;i<=n;i++){
      const a=TAU*i/n,b=a+layer*1.828;
      let height=base+.043*Math.cos(6*b+1.8)+.035*Math.cos(12*b-.4)
        +.019*Math.sin(21*b)+.011*Math.sin(36*b+.6)+.005*Math.cos(77*b)+.003*Math.sin(197*b);
      // Keep the warm patch of sky open around the sun.
      if(layer<2)height-=.115*Math.pow(Math.max(0,Math.cos(a-.51)),48);
      for(const t of [0,.36,1]){
        vertices.push(distance*Math.sin(a),1.65+distance*(height-t*(height+.17)),-distance*Math.cos(a));
        const haze=t===0?0:t===1?1:.8;
        const tint=new T.Color(color).lerp(new T.Color(mist),haze);
        inks.push(...tint.toArray());
      }
      const k=i*3;
      if(i)for(const j of [k,k+1])index.push(j-3,j-2,j,j,j-2,j+1);
    }
    const m=new T.BufferGeometry();
    m.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    m.setAttribute('color',new T.Float32BufferAttribute(inks,3));m.setIndex(index);
    const ridge=new T.Mesh(m,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
    (layer===1||layer===2?fine:hills).add(ridge);
  }
  bake(hills);bake(fine);
}
function paving(scene){
  const size=44;
  const map=canvasMap(1024,1024,(c,w,h)=>{
    wash(c,w,h,[0,0,w,h],[[0,'#d3cfbb'],[.4,'#dedbcd'],[1,'#c4c8bf']]);
    const rng=random(314);
    for(let j=-1;j<14;j++)for(let i=-1;i<11;i++){
      const x=(i+.5*(j%2))*w/11,y=j*h/14;
      c.fillStyle=rng()>.5?'#76776309':'#fff6df15';c.fillRect(x,y,w/11,h/14);
      c.lineWidth=.5;c.strokeStyle='#706f6730';c.strokeRect(x,y,w/11,h/14);
    }
    // Broad light cast across the floor from the open west corner.
    wash(c,w,h,[w*.38,h*.39,w*.55,h*.07],[[0,'#56718365'],[.53,'#56718344'],[.58,'#445c6b00'],[1,'#fff5d91b']]);
    for(let i=0;i<4;i++){
      const edge=i%2?64:39;
      wash(c,w,h,[0,edge-2,0,edge+132],[[0,'#39526098'],[.12,'#36515e49'],[1,'#4d687600']]);
      c.translate(w,0);c.rotate(PI/2);
    }
    grain(c,w,h);
  });
  map.anisotropy=4;
  const floor=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({map}));
  floor.rotation.x=-PI/2;scene.add(floor);
  return map;
}
function plaster(side){
  return canvasMap(1024,256,(c,w,h)=>{
    wash(c,w,h,[0,0,0,h],[[0,'#9aaaaa'],[.085,'#cccec3'],[.28,'#e0e0d3'],[.7,'#d9d9cc'],[.94,'#c4c9c0'],[1,'#a4b3ae']]);
    wash(c,w,h,[0,0,w,0],[[0,'#344c5a66'],[.14,'#61889520'],[.6,'#fff3d82a'],[.94,'#ecdfc51d'],[1,'#465e6950']]);
    c.fillStyle='#516e793c';c.beginPath();c.moveTo(0,0);c.lineTo(w*.17,0);c.lineTo(w*.29,h);c.lineTo(0,h);c.fill();
    if(side){c.fillStyle='#708d9836';c.fillRect(0,0,w,h);}
    grain(c,w,h);
  });
}
function eaves(g,width,y){
  // Tapered bands under a shallow, gently upturned roof.
  for(const [rise,overhang,tone] of [[-.15,.23,0x937961],[-.075,.39,0xc1a07a],[0,.59,0x455d61],[.124,.65,0x516f72],[.32,-.24,0x6a8787]]){
    const ps=[],idx=[];
    for(let i=0;i<=48;i++){
      const t=i/24-1,lift=.46*t**8,x=t*(width/2+.3);
      const k=i*4,base=y+lift+rise;
      ps.push(x,base,overhang,x,base+.135,overhang,x,base,-.84,x,base+.135,-.84);
      if(i)idx.push(k-4,k,k+1,k-4,k+1,k-3,k-2,k,k-4,k-2,k+2,k);
    }
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(ps,3));geom.setIndex(idx);
    geom.computeVertexNormals();
    shape(g,geom,new T.MeshBasicMaterial({color:tone,side:T.DoubleSide}));
  }
}
function wall(scene,texture,turn,distance,width,windows){
  const g=group(scene,distance*Math.sin(-turn),0,-distance*Math.cos(turn),turn);
  const h=windows?7.12:6.35;
  const panel=new T.Shape();
  panel.moveTo(-width/2,0);panel.lineTo(width/2,0);
  panel.lineTo(width/2,h);panel.lineTo(-width/2,h);panel.closePath();
  if(windows)for(const side of [-1,1]){
    const x=side*15.55,y=3.47,r=2.24;
    const hole=new T.Path();hole.absarc(x,y,r,0,TAU,true);panel.holes.push(hole);
    const ring=shape(g,new T.RingGeometry(r-.07,r+.105,96),pigment(0x557170),x,y,.03);
    ring.renderOrder=1;
    shape(g,new T.RingGeometry(r+.1,r+.14,96),pigment(0xb9a885),x,y,.04);
    const inset=new T.CylinderGeometry(r-.07,r-.07,.55,96,1,true);
    shape(g,inset,new T.MeshBasicMaterial({color:0x7d918c,side:T.BackSide}),x,y,-.246).rotation.x=PI/2;
    for(let i=0;i<4;i++){
      block(g,i%2?0xa38466:0x927962,side*(18.29+i*.22),3.55,.07,.13,6.84,.23);
    }
  }
  const geo=new T.ShapeGeometry(panel,48),uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/width+.5,uv.getY(i)/h);
  shape(g,geo,new T.MeshBasicMaterial({map:texture}));
  // Low, plain plinth. The brightest edge stays below the target band.
  block(g,0x899b98,0,.15,.05,width,.3,.13);
  block(g,0xadb7ad,0,.35,.075,width,.1,.19);
  block(g,0x768d8c,0,.03,.275,width,.06,.48);
  block(g,0x8b7866,0,h-.11,.01,width,.27,.28);
  for(const s of [-1,1])block(g,0x78695a,s*(width/2-1.7),h+.028,-.05,3.4,.45,.22);
  eaves(g,width,h);
  if(!windows){
    for(let i=-2;i<=2;i++){
      block(g,0x8f897a,i*7.35,h/2,.135,.26,h,.36);
      block(g,0xb19a7e,i*7.35,h/2,.331,.205,h,.04);
    }
    block(g,0x839696,0,.22,.86,width,.44,1.33);
    block(g,0xb8bcae,0,.47,.86,width,.065,1.38);
    block(g,0x9ca9a3,0,.114,1.64,width,.228,.56);
  }
  bake(g);
}

// Small stone islands and clipped pines are only visible through the side openings.
function islands(details){
  const g=group(details),rock=new T.IcosahedronGeometry(1,0);
  for(const side of [-1,1]){
    const isle=group(g,side*19.4,.93,-24.45);
    isle.scale.set(side,side===1 ? .85 : 1,1);
    const trunk=(a,b,r)=>rod(isle,pigment(0x58685e),a,b,r,r*.54);
    trunk([.4,0,0],[.72,1.9,0],.17);
    trunk([.72,1.9,0],[-.27,2.9,.05],.105);
    trunk([-.27,2.9,.05],[.38,3.72,0],.077);
    trunk([.69,1.74,0],[-1.42,2.25,0],.091);
    trunk([-.11,2.74,0],[1.48,3.19,0],.065);
    const rng=random(189+side);
    for(const [x,y,s] of [[-1.56,2.25,1.26],[1.38,3.15,1.04],[.26,3.83,1.28],[-.71,2.94,.92]]){
      for(let j=0;j<13;j++){
        const t=(j/12-.5)*1.78;
        const leaf=shape(isle,rock,pigment([0x557870,0x608073,0x739277][j%3]),
          x+t*s,y+s*(.25-.22*Math.abs(t)+rng()*.19),rng()*.36);
        leaf.scale.set(s*(.38+rng()*.17),s*(.17+rng()*.13),.45);
        leaf.rotation.y=t;
      }
    }
    for(let i=-3;i<=3;i++){
      const b=shape(isle,rock,pigment(i%2?0x899e92:0x788f87),i*1.18,-rng()*.62,.58);
      b.scale.set(1.65,1.35,.7);
    }
  }
  bake(g);
}
function supportFor(scene){
  const base=group(scene);
  const face=block(base,0xb4bcb1,0,.5,0,1,1,1);
  const lip=block(base,0xd2d4c5,0,1,0,1.042,.042,1.045);
  const edge=block(base,0x9eaaa4,-.455,.5,.505,.07,1,.01);
  base.visible=false;
  return (x,height,z,unit)=>{
    base.visible=height>.025;
    if(!base.visible)return;
    base.position.set(x,0,z-.034);
    base.scale.set(unit*61,1,Math.max(.48,unit*31));
    const band=Math.min(.042,height*.42);
    face.scale.y=height;face.position.y=height/2;
    lip.position.y=height-band/2;lip.scale.y=band;
    edge.position.y=height/2;edge.scale.y=height;
  };
}
export function buildStage(scene){
  const details=group(scene);
  landscape(scene,details);
  const ground=paving(scene),main=plaster(false),side=plaster(true);
  wall(scene,main,0,20.35,38.5,true);
  wall(scene,side,PI,20.35,38.5,false);
  for(const s of [-1,1])wall(scene,side,s*PI/2,19.25,40.7,false);
  islands(details);
  const support=supportFor(scene);
  support.setQuality=quality=>{
    const high=quality!=='smooth';
    if(details.visible===high)return;
    details.visible=high;
    ground.anisotropy=details.visible?4:1;
    ground.needsUpdate=true;
  };
  stone.clear();resetKit();
  return support;
}
