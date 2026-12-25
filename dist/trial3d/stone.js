import * as T from 'three';
import {canvasMap,group,box,shape,rod,random,bake,surface} from './court-kit.js?v=yunxiu1';

// A repeating set of quarried slabs. The grain and vein paths are built once,
// rather than evaluated in a per-pixel shader while timing a test.
function grain(ctx,size,rng,power){
  const image=ctx.getImageData(0,0,size,size),p=image.data;
  const a=new Float32Array(size*size);
  for(let s=2;s<=128;s*=2){
    const n=size/s;
    const grid=Float32Array.from({length:n*n},()=>rng()-.5);
    for(let y=0;y<size;y++){
      const row=Math.floor(y/s),r=row*n,r1=(row+1)%n*n,dy=(y%s)/s;
      for(let x=0;x<size;x++){
        const j=Math.floor(x/s),k=(j+1)%n,dx=(x%s)/s;
        a[y*size+x]+=((1-dy)*(grid[r+j]*(1-dx)+grid[r+k]*dx)+dy*(grid[r1+j]*(1-dx)+grid[r1+k]*dx));
      }
    }
  }
  for(let j=0;j<a.length;j++){
    const v=power*(a[j]+(rng()-.5)*1.9);
    p[j*4]+=v;p[j*4+1]+=v;p[j*4+2]+=v;
  }
  ctx.putImageData(image,0,0);
}
function stone(){
 return canvasMap(1024,1024,(c,w,h)=>{
  const rng=random(1463);
  c.fillStyle='#937e72';c.fillRect(0,0,w,h);
  const palette=['#e1cbb6','#e6d2c3','#eedac4','#e9d7c8','#ead3bc','#f0decd'];
  for(let y=0;y<h;y+=128)for(let j=0;j<4;j++){
    const x=j*256;
    c.fillStyle=palette[Math.floor(rng()*6)];
    c.fillRect(x+1.3,y+1.25,254.5,126.35);
    c.fillStyle='#fff6dfbf';c.fillRect(x+2,y+1.4,252,1.8);c.fillRect(x+2,y,1.3,125);
    c.fillStyle='#97795b3e';c.fillRect(x+2,y+125.7,253,2.1);
    for(let k=0;k<370;k++){
      c.fillStyle=k%4?'#fffbe821':'#9d653d22';
      c.fillRect(x+rng()*256,y+rng()*128,rng()*3,rng()*2.2);
    }
    if(rng()>.34)continue;
    c.beginPath();let px=x+15+rng()*220,py=y;
    c.moveTo(px,py);
    for(let k=0;k<5;k++){px+=rng()*17-8;py+=rng()*9;c.lineTo(px,py)}
    c.lineWidth=.82;c.strokeStyle='#86614967';c.stroke();
  }
  grain(c,w,rng,5.7);
 });
}
export function plaza(parent){
  const texture=stone();texture.repeat.set(5.25,5);
  const ground=shape(parent,new T.PlaneGeometry(42,40),new T.MeshLambertMaterial({map:texture}),0,0,-1.8);
  ground.rotation.x=-Math.PI/2;ground.castShadow=false;
  const g=group(parent,0,.004,-8.06);
  g.scale.set(1.17,1,.755);
  const ring=(r,t,color,h=0)=>{
    const o=shape(g,new T.RingGeometry(r,r+t,196),color,0,h,0);
    o.rotation.x=-Math.PI/2;
  };
  for(const [r,d,col] of [[3.735,.011,0xa78044],[3.746,.159,0x679e8b],[3.905,.012,0xf9d482],
                           [4.142,.016,0xb17c3f],[4.158,.041,0xd5a452],[4.199,.01,0xffdf8d]])ring(r,d,col);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,x=Math.sin(a)*4.18,z=Math.cos(a)*4.18;
    const l=i%4===0?.22:i%2===0?.13:.062;
    const gem=group(g,x,.002,z,a);
    box(gem,0xbb843c,0,0,0,l,.003,l).rotation.y=.785;
    box(gem,0xffdd8f,0,.002,0,l*.7,.003,l*.7).rotation.y=.785;
    if(i%4===0)box(gem,0x397968,0,.004,0,l*.41,.003,l*.41).rotation.y=.785;
  }
  bake(g);
  // Soft occlusion at the edges keeps the floor in contact with the masonry.
  const shade=canvasMap(512,512,(c,w,h)=>{
    for(let i=0;i<4;i++){
      const a=c.createLinearGradient(0,0,0,33);a.addColorStop(0,'#392236a0');a.addColorStop(.27,'#46303b45');a.addColorStop(1,'#38203500');
      c.fillStyle=a;c.fillRect(0,0,w,34);c.translate(w,0);c.rotate(Math.PI/2);
    }
  });
  const ao=shape(parent,new T.PlaneGeometry(33.35,35.6),new T.MeshBasicMaterial({map:shade,depthWrite:false,transparent:true}),0,.007,-1.65);
  ao.rotation.x=-Math.PI/2;ao.castShadow=false;
}
export function northWall(scene){
  const wall=group(scene,0,0,-19.4);
  const warm=canvasMap(512,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    for(const [p,col] of [[0,'#9e7465'],[.048,'#d6b396'],[.21,'#edd3b5'],[.54,'#f6e5cc'],[.91,'#f2dec6'],[1,'#d5bca5']])g.addColorStop(p,col);
    c.fillStyle=g;c.fillRect(0,0,w,h);grain(c,w,random(732),4.6);
  });
  warm.repeat.x=9;
  box(wall,new T.MeshLambertMaterial({map:warm}),0,2.27,-.39,39,3.60,.78);
  box(wall,0x585968,0,.266,-.32,39,.55,.72);
  const rng=random(611),granite=[0x9397a0,0x8d939e,0xa3a2a6,0x96979d];
  for(let row=0;row<2;row++){
    for(let i=-18;i<18;i++){
      const x=i*1.08+row*.54;
      box(wall,granite[Math.floor(rng()*4)],x,.133+row*.259,.058,1.063,.245,.068);
    }
  }
  box(wall,0xbcb8ae,0,.534,.042,39,.06,.18);
  box(wall,0x582e28,0,4.04,-.16,39,.155,.88);
  box(wall,0xbc8d57,0,4.09,.3,39,.04,.05);
  box(wall,0x19383b,0,4.27,-.12,39,.16,1.12).rotation.x=.32;
  box(wall,0x286962,0,4.59,-.65,39,.17,.27);
  box(wall,0x598e7b,0,4.70,-.65,39,.057,.29);
  // Rounded glazed tiles, a raised ridge cap, and brass end plugs.
  for(let i=-61;i<=61;i++){
    const x=i*.308;
    const col=[0x307469,0x44786a,0x347b70,0x23776c][Math.floor(rng()*4)];
    rod(wall,col,[x,4.16,.54],[x,4.56,-.61],.104,.115,9);
    rod(wall,0x84b39b,[x,4.17,.58],[x,4.19,.506],.116,.124,9);
    rod(wall,0x285253,[x,4.17,.589],[x,4.17,.575],.077,.077,8);
    if(i%3===0)rod(wall,0xd3b268,[x,4.17,.604],[x,4.17,.579],.038,.051,6);
  }
  bake(wall);
}
export function createSupport(parent){
  // This plinth follows the pre-existing visual support function. It never
  // changes the target's height or distance from the player's line of sight.
  const pedestal=group(parent);
  const shaft=box(pedestal,0xb19f8c,0,.5,-.06,.96,1,.92);
  const cap=box(pedestal,0xe3ceaf,0,1,-.06,1.05,.095,1.04);
  const band=box(pedestal,0x4b8177,0,1,-.06,.99,.054,.97);
  const foot=box(pedestal,0x8e827a,0,.04,-.06,1.05,.08,1);
  for(const m of [shaft,cap,band,foot])m.castShadow=false;
  pedestal.visible=false;
  return (x,height,z,unit)=>{
    pedestal.visible=height>.025;
    if(!pedestal.visible)return;
    pedestal.position.set(x,0,z-.03);
    pedestal.scale.set(unit*62,1,Math.max(.48,unit*31));
    const h=Math.min(.095,height*.44);
    shaft.position.y=height*.5;shaft.scale.y=height-h*.13;
    cap.position.y=height-h*.5;cap.scale.y=h/.095;
    band.position.y=height-h*1.36;band.scale.y=h/.095;foot.visible=height>.26;
  };
}
