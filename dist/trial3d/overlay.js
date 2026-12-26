import * as T from 'three';

import {killSounds,renderBadge} from './wings.js?v=plume2';

// Independent screen-space layers. The rifle is uploaded only once, not
// repainted to a full-size canvas on every pointer movement.
export function createOverlay(gun,standalone,renderer){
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
  function texture(image){
    const t=new T.Texture(image);
    t.needsUpdate=true;
    renderer.initTexture(t);
    return t;
  }
  let weapons=[texture(gun)];
  function setRecoil(images){weapons=[weapons[0],...images.map(texture)];}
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
  const trace=ui(220,140,0);
  // Pre-render one small atlas. Streaks switch UVs without re-uploading art.
  const count=killSounds.length,cellW=148,cellH=100,res=2;
  const badge=ui(cellW*res*count,cellH*res,3);
  for(let i=0;i<count;i++){
    renderBadge(badge.ctx,i+1,(i+.5)*cellW*res,cellH*res/2,.62*res);
  }
  badge.texture.generateMipmaps=true;
  badge.texture.minFilter=T.LinearMipmapLinearFilter;
  badge.texture.repeat.x=1/count;
  renderer.initTexture(badge.texture);
  let w,h,scale,badgeY,badgeScale,hiddenHit=-1;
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
    badgeScale=.75*Math.min(1.25,Math.max(.8,scale),h/520);
    badgeY=Math.min(h*.91,h-cellH*badgeScale/2-6);
    place(badge,w/2,badgeY,cellW*badgeScale,cellH*badgeScale);
  }
  const tc=trace.ctx;
  const beam=tc.createLinearGradient(0,0,220,140);
  beam.addColorStop(0,'#ffefb300');beam.addColorStop(.45,'#ffed92ab');beam.addColorStop(1,'#fff8dc');
  tc.strokeStyle=beam;tc.shadowColor='#ff6510';tc.shadowBlur=10;tc.lineWidth=3.2;
  tc.beginPath();tc.moveTo(3,3);tc.lineTo(218,138);tc.stroke();
  function draw(renderer,now,shotTime,hitTime,shots,kills,tier,head){
    const elapsed=now-shotTime,age=now-hitTime;
    const uniforms=rifle.material.uniforms;
    // First four distinct recorded poses at 6.525, 6.558, 6.592 and 6.625.
    const frame=elapsed<33?1:elapsed<66?2:elapsed<99?3:elapsed<133?4:0;
    const tail=elapsed<133?0:Math.max(0,1-(elapsed-133)/125)**2;
    uniforms.art.value=weapons[frame]||weapons[0];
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
    // Keep the next target clear even when the player flicks downward.
    const show=tier>0&&hitTime>=0&&age<610&&badgeY>h*.65;
    if(show&&head&&Math.abs(dx)<cellW*badgeScale/2+2*head.z
        &&Math.abs(head.y-badgeY)<cellH*badgeScale/2+2*head.z)hiddenHit=hitTime;
    badge.plane.visible=show&&hiddenHit!==hitTime;
    if(badge.plane.visible){
      badge.texture.offset.x=(tier-1)/count;
      badge.plane.material.opacity=.94*(1-T.MathUtils.smoothstep(age,335,610));
    }
    renderer.render(scene,camera);
  }
  return {resize,draw,setRecoil};
}
