import * as T from 'three';

import {renderBadge} from './wings.js?v=yunxiu1';

// Independent screen-space layers. The rifle is uploaded only once, not
// repainted to a full-size canvas on every pointer movement.
export function createOverlay(images,standalone,renderer){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,10);
  camera.position.z=1;
  const create=(material,order)=>{
    const obj=new T.Mesh(new T.PlaneGeometry(1,1),material);
    obj.renderOrder=order;
    obj.frustumCulled=false;
    scene.add(obj);
    return obj;
  };
  const params={depthTest:false,depthWrite:false,transparent:true};
  const weapons=Array.from({length:5},(_,i)=>{
    const t=new T.Texture(images['weapon/'+i]);
    t.needsUpdate=true;
    renderer.initTexture(t);
    return t;
  });
  const rifle=create(new T.ShaderMaterial({
    ...params,
    uniforms:{screen:{value:new T.Vector2()},hole:{value:new T.Vector3(-100,-100,0)},art:{value:weapons[0]}},
    vertexShader:`
      varying vec2 texCoord;
      varying vec2 xy;
      uniform vec2 screen;
      void main(){
        texCoord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        xy=(1.+gl_Position.xy*vec2(1.,-1.))*.5*screen;
      }`,
    fragmentShader:`
      varying vec2 texCoord;
      varying vec2 xy;
      uniform sampler2D art;
      uniform vec3 hole;
      void main(){
        vec4 c=texture2D(art,texCoord);
        // A low target stays readable, without fading the entire rifle.
        if(hole.z>0.)c.a*=smoothstep(hole.z*1.45,hole.z*3.6,length(xy-hole.xy));
        gl_FragColor=c;
      }`
  }),1);
  const ui=(w,h,order)=>{
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    const texture=new T.CanvasTexture(c);
    texture.colorSpace=T.SRGBColorSpace;
    texture.generateMipmaps=false;
    texture.minFilter=T.LinearFilter;
    const plane=create(new T.MeshBasicMaterial({...params,map:texture}),order);
    return {plane,ctx:c.getContext('2d'),texture};
  };
  // Both timed modes use the classic DOM reticle, separate from this scene.
  const reticle=standalone?ui(192,192,5):null;
  const badge=ui(640,440,3),status=ui(720,106,2),feed=ui(480,238,3),trace=ui(220,140,0);
  let w,h,scale;
  function place(item,x,y,width,height){
    item.plane.scale.set(2*width/w,2*height/h,1);
    item.plane.position.set(2*x/w-1,1-2*y/h,0);
  }
  function resize(width,height){
    w=width;h=height;scale=Math.min(w/1576,h/886);
    rifle.material.uniforms.screen.value.set(w,h);
    if(reticle){
      const ctx=reticle.ctx;
      ctx.clearRect(0,0,192,192);
      ctx.fillStyle='#181615';ctx.beginPath();ctx.arc(96,96,5.6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#fffef3';ctx.beginPath();ctx.arc(96,96,3.6,0,Math.PI*2);ctx.fill();
      reticle.texture.needsUpdate=true;
      place(reticle,w/2,h/2,96,96);
    }
    place(badge,w/2,h*.825,320*scale,220*scale);
    place(status,w/2,43*scale,360*scale,53*scale);
    place(feed,w-141*scale,(standalone?132:158)*scale,240*scale,119*scale);
  }
  const tc=trace.ctx;
  const beam=tc.createLinearGradient(0,0,220,140);
  beam.addColorStop(0,'#ffefb300');beam.addColorStop(.45,'#ffed92ab');beam.addColorStop(1,'#fff8dc');
  tc.strokeStyle=beam;tc.shadowColor='#ff6510';tc.shadowBlur=10;tc.lineWidth=3.2;
  tc.beginPath();tc.moveTo(3,3);tc.lineTo(218,138);tc.stroke();
  function polygon(c,color,points){
    c.beginPath();for(const [x,y] of points)c.lineTo(x,y);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function drawMedal(age,tier){
    // Only this decorative texture is limited to the preview's 60 Hz.
    // The final sparkles settle later on the gold tier. Fade in WebGL.
    const frame=Math.min(tier===5?40:28,Math.floor(age*60/1000));
    if(badge.tier===tier&&badge.frame===frame)return;
    badge.tier=tier;
    badge.frame=frame;
    badge.ctx.clearRect(0,0,640,440);
    renderBadge(badge.ctx,tier,320,225,1.58,frame*1000/60,true);
    badge.texture.needsUpdate=true;
  }
  let entries=[];
  function killFeed(time,tier){
    entries.unshift({time,tier});
    entries.length=Math.min(3,entries.length);
    const c=feed.ctx;
    c.clearRect(0,0,480,238);
    entries.forEach((entry,i)=>{
      c.save();c.translate(0,74*i+6);
      polygon(c,'#132729ad',[[7,1],[479,1],[479,63],[7,63],[0,32]]);
      polygon(c,'#429f91dc',[[14,4],[305,4],[285,60],[14,60],[4,32]]);
      polygon(c,'#d95456ed',[[310,4],[475,4],[475,60],[290,60]]);
      c.textAlign='center';c.fillStyle='white';c.font='bold 28px "Microsoft YaHei"';
      c.fillText('你',60,42);
      c.fillText('爆头',352,42);
      c.font='bold 24px Arial';c.fillText('×'+entry.tier,434,42);
      polygon(c,'#fafffa',[[120,23],[162,23],[169,18],[183,18],[183,22],[228,22],[233,26],[254,26],[254,31],[210,31],[217,44],[204,45],[196,32],[176,32],[168,46],[159,46],[162,32],[149,32],[122,42]]);
      c.restore();
    });
    feed.texture.needsUpdate=true;
  }
  let lastShots=-1;
  function statistics(kills,shots){
    const c=status.ctx;
    c.clearRect(0,0,720,106);
    polygon(c,'#10272ad6',[[1,8],[719,8],[677,80],[409,80],[360,101],[311,80],[43,80]]);
    polygon(c,'#7fe4d5',[[1,8],[338,8],[338,13],[5,13]]);
    polygon(c,'#ff686a',[[382,8],[719,8],[714,13],[382,13]]);
    c.fillStyle='#c9e8e2';c.font='bold 26px "Microsoft YaHei"';c.textAlign='center';
    c.fillText('爆头',112,55);c.fillText('射击',505,55);
    c.fillStyle='#fff';c.font='bold 42px Arial';c.fillText(kills,210,59);c.fillText(shots,600,59);
    c.font='bold 38px Arial';c.fillText(shots?Math.round(kills/shots*100)+'%':'—',360,63);
    status.texture.needsUpdate=true;
  }
  function draw(renderer,now,shotTime,hitTime,shots,kills,tier,head){
    const elapsed=now-shotTime,age=now-hitTime;
    const uniforms=rifle.material.uniforms;
    // First four distinct recorded poses at 6.525, 6.558, 6.592 and 6.625.
    const frame=elapsed<33?1:elapsed<66?2:elapsed<99?3:elapsed<133?4:0;
    const tail=elapsed<133?0:Math.max(0,1-(elapsed-133)/125)**2;
    uniforms.art.value=weapons[frame];
    const left=w/2+(60+7*tail)*scale,top=h/2+(17+4*tail)*scale;
    // Fill the right edge on ultrawide displays without changing the FOV.
    const wid=Math.max(732*scale,w-left+2),hei=430*scale;
    rifle.scale.set(2*wid/w,2*hei/h,1);
    rifle.position.set((2*left+wid)/w-1,1-(2*top+hei)/h,0);
    if(head)uniforms.hole.value.copy(head);else uniforms.hole.value.z=0;
    // A new target can appear in the same frame as the previous shot.
    // Don't draw the tracer through the new aim point.
    const dx=head?head.x-w/2:0,dy=head?head.y-h/2:0;
    const along=Math.max(0,Math.min(1,(dx*155+dy*104)/(155*155+104*104)/scale));
    const overlaps=head&&Math.hypot(dx-along*155*scale,dy-along*104*scale)<head.z*1.6+3*scale;
    trace.plane.visible=elapsed<31&&!overlaps;
    if(trace.plane.visible){
      place(trace,w/2+76*scale,h/2+53*scale,155*scale,104*scale);
      trace.plane.material.opacity=Math.min(1,(31-elapsed)/20);
    }
    status.plane.visible=standalone&&document.getElementById('task').value!=='track';
    if(lastShots!==shots){
      if(standalone)statistics(kills,shots);
      lastShots=shots;
    }
    badge.plane.visible=tier>0&&hitTime>=0&&age<810;
    if(badge.plane.visible){
      drawMedal(Math.max(0,age),tier);
      badge.plane.material.opacity=Math.min(1,(810-age)/220);
    }
    if(!tier||hitTime<0)entries.length=0;
    else if(age<2000&&entries[0]?.time!==hitTime){
      entries=entries.filter(e=>now-e.time<2000);
      killFeed(hitTime,tier);
    }
    feed.plane.visible=age<2000&&entries.length>0;
    feed.plane.material.opacity=Math.min(1,(2000-age)/300);
    renderer.render(scene,camera);
  }
  return {resize,draw};
}
