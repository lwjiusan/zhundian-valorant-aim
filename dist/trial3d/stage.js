import * as T from 'three';
import {bake,group,shape,rod,random,resetKit} from './court-kit.js?v=yunxiu1';
import {plaza,northWall,createSupport} from './stone.js?v=yunxiu1';
import {gallery,pagoda} from './pavilion.js?v=yunxiu1';
import {blossom} from './blossom.js?v=yunxiu1';
import {buildPortal} from './portal.js?v=yunxiu1';

const mountains=await new T.TextureLoader().loadAsync(new URL('./horizon.png',import.meta.url).href);
mountains.colorSpace=T.SRGBColorSpace;
function cloudSea(scene){
  // A cylindrical distant landscape wraps behind the physical courtyard.
  // Fade to a continuous zenith, and crossfade the two panorama edges.
  const sky=new T.Mesh(new T.SphereGeometry(145,64,40),new T.ShaderMaterial({
    uniforms:{mountains:{value:mountains}},side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 v;
      void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
    `,
    fragmentShader:`
      varying vec3 v;
      uniform sampler2D mountains;
      void main(){
        vec3 d=normalize(v);
        // Use continuous angular derivatives at the cylindrical join so mip
        // selection never picks a bright, low-resolution strip on a turn.
        float u=fract(atan(d.x,-d.z)/3.14159265+.407);
        vec2 tangent=vec2(-d.z,d.x)*(.9/3.14159265)/max(.0001,dot(d.xz,d.xz));
        float h=asin(clamp(d.y,-1.,1.));
        float y=clamp(.196+h*1.045,0.015,.998);
        vec2 dx=vec2(dot(tangent,dFdx(d.xz)),dFdx(y)),dy=vec2(dot(tangent,dFdy(d.xz)),dFdy(y));
        vec3 c=textureGrad(mountains,vec2(.1+u*.9,y),dx,dy).rgb;
        if(u>.89)c=mix(c,textureGrad(mountains,vec2(.1+(u-1.)*.9,y),dx,dy).rgb,smoothstep(.89,1.,u));
        c=mix(c,vec3(.011,.317,.676),smoothstep(.60,.82,h));
        c=mix(c,vec3(.012,.235,.52),smoothstep(.85,1.55,h));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  sky.position.y=1.65;sky.renderOrder=10;scene.add(sky);
}
function pine(parent,x,y,z,size){
  const g=group(parent,x,y,z);
  const rand=random(333);
  g.scale.setScalar(size);
  const needles=new T.DodecahedronGeometry(1,0);
  rod(g,0x5a3b2c,[0,0,0],[-.76,3,0],.31,.21);
  rod(g,0x5a3b2c,[-.76,3,0],[.36,5,.25],.255,.165);
  rod(g,0x5a3b2c,[.36,5,.25],[.12,6.5,0],.17,.076);
  for(let i=0;i<7;i++){
    const f=i/6,s=i%2?1:-1;
    const tip=[s*(3.1-f*2.9),3.87+f*2.7,(rand()-.5)*2];
    rod(g,0x543626,[i<3?-.68:.24,i<3?3:4.8,0],tip,.145,.07);
    for(let j=0;j<13;j++){
      const a=rand()*Math.PI*2,d=rand()*1.35;
      const crown=shape(g,needles,[0x275f50,0x356f52,0x5b8d4d,0x85a642][j%4],tip[0]+Math.cos(a)*d,tip[1]+.17*(j%4)-.22*d,tip[2]+Math.sin(a)*d);
      crown.scale.set(.6+rand()*.5,.22+rand()*.19,.74);crown.rotation.y=a;
    }
  }
  bake(g);
}
export function buildStage(scene,renderer){
  // All scenery is static. Bake the sun's shadow only on the initial render.
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  scene.background=new T.Color(0x93d4f9);
  cloudSea(scene);
  scene.fog=new T.FogExp2(0xbce6f7,.0052);
  const sun=new T.DirectionalLight(0xffefda,1.97);
  sun.position.set(-18,39,17);sun.target.position.set(0,0,-3);
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{near:1,far:100,left:-29,right:29,top:29,bottom:-29});
  sun.shadow.normalBias=.013;sun.shadow.bias=-.00013;sun.shadow.radius=1.17;
  scene.add(sun,sun.target,new T.HemisphereLight(0xe1edff,0xffdfce,2.01));
  const bounce=new T.DirectionalLight(0xffeddd,.43);bounce.position.set(2,1,5);scene.add(bounce);
  plaza(scene);northWall(scene);
  for(const side of [-1,1])gallery(scene,side);
  pagoda(scene);
  const rear=group(scene);buildPortal(rear);bake(rear);
  bake(blossom(scene,-15.55,0,-13.55,.96,1));
  bake(blossom(scene,15.25,0,10.8,.82,-1));
  pine(scene,15.2,0,-22,1.16);pine(scene,-12.1,0,-23,.92);
  pine(scene,14.7,-.14,-17.8,.48);
  const support=createSupport(scene);
  resetKit();return support;
}
