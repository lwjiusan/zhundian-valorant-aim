/* Lightweight, dependency-free WebGL room. Measurement stays in protocol.js. */
(function(){'use strict';
const A=window.Aim,C=window.Crosshair;
function mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o;}
function model(x,y,z,s=1){return new Float32Array([s,0,0,0,0,s,0,0,0,0,s,0,x,y,z,1]);}
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
// Static warm lighting is baked into the room mesh. Targets use the original shader path.
function warmRoom(verts,cube){
 const concrete=[.405,.374,.345],wall=[.46,.412,.366],ceiling=[.37,.33,.296];
 const beam=[.45,.401,.348],plinth=[.42,.377,.329],rail=[.58,.519,.441];
 const wood=[.54,.363,.218],lamp=[1,.955,.866],lane=[.62,.244,.196],mark=[.49,.152,.128];
 const lightTint=[.055,.014,-.037];

 function litColor([x,y,z],normal,base){
  const floor=normal[1]>.5;
  const ceilingFace=normal[1]<-.5;
  const side=Math.abs(normal[0])>.5;
  const facing=floor?1:ceilingFace?.62:side?.80:.86;
  const depth=.90+.10*Math.min(1,Math.max(0,z/27));
  const wash=side?.34*Math.exp(-((y-6.35)**2)/4)*(.64+.36*Math.cos((z-13)*.36)**2):0;
  const backLight=.16*Math.exp(-(x*x)/104-((y-4.8)**2)/30-((z-28)**2)/25);
  const floorLight=floor?(.13+.15*Math.exp(-((Math.abs(x)-6.5)**2)/12))*(.76+.24*Math.cos((z-8)*.33)):0;
  const variation=.028*Math.sin(x*.51+z*.36)*Math.cos(z*.31+y*.43);
  const light=facing*depth+wash+backLight+floorLight+variation;
  const warmth=wash+floorLight+backLight;
  return base.map((channel,i)=>channel*light+warmth*lightTint[i]);
 }

 function surface(origin,u,v,columns,rows,normal,color){
  const sample=(column,row)=>origin.map((c,i)=>c+u[i]*column/columns+v[i]*row/rows);
  for(let row=0;row<rows;row++){
   for(let column=0;column<columns;column++){
    const quad=[sample(column,row),sample(column+1,row),sample(column+1,row+1),sample(column,row+1)];
    for(const i of [0,1,2,0,2,3])verts.push(...quad[i],...normal,...litColor(quad[i],normal,color),0);
   }
  }
 }

 surface([-14.5,0,-4],[29,0,0],[0,0,32],22,24,[0,1,0],concrete);
 surface([-14.5,9.5,-4],[29,0,0],[0,0,32],22,24,[0,-1,0],ceiling);
 surface([-14.5,0,28],[29,0,0],[0,9.5,0],22,9,[0,0,-1],wall);

 for(const side of [-1,1]){
  const x=side*14.5;
  surface([x,0,-4],[0,0,32],[0,9.5,0],24,9,[-side,0,0],wall);
  const ledgeX=side<0?-14.48:11.84;
  const railX=side<0?-11.84:11.76;
  cube(ledgeX,0,5,2.64,2.47,13,plinth);
  cube(ledgeX,2.45,4.98,2.66,.07,13.04,beam);
  for(const z of [5,11.5,17.92])cube(railX,2.52,z,.065,1.11,.065,rail);
  cube(railX,3.58,5,.065,.07,13,rail);

  for(const z of [9,17,25]){
   cube(side<0?-14.49:13.90,0,z,.59,9.5,.55,beam);
  }
  const slatsX=side<0?-14.46:14.34;
  cube(slatsX,6.85,10.8,.10,1.68,4.4,plinth);
  for(let z=10.92;z<15.11;z+=.22)cube(slatsX-side*.07,6.92,z,.13,1.54,.09,wood);
  cube(slatsX-side*.04,6.79,10.8,.16,.09,4.4,beam);
  cube(slatsX-side*.04,6.775,10.83,.10,.015,4.35,[.87,.69,.50],1);

  cube(side<0?-11.1:8.4,0,24,2.7,1.78,2.5,plinth);
  cube(side<0?-11.1:8.4,1.77,24,2.7,.04,2.5,beam);
  cube(side*7.6,.003,3,.032,.008,21,lane,.60);

  const lampX=side<0?-7.12:6.38;
  for(const z of [5,16,24]){
   cube(lampX-.09,9.29,z-.09,.91,.20,3.06,beam);
   cube(lampX,9.262,z,.73,.04,2.88,lamp,1);
  }
 }

 for(const z of [10,19,26]){
  cube(-14.5,8.72,z,29,.78,.59,beam);
  cube(-14.5,8.70,z-.035,29,.055,.08,ceiling);
 }
 const seam=[.402,.363,.321];
 for(let x=-12;x<=12;x+=3)cube(x,0,27.985,.024,9.49,.02,seam,.70);
 for(const y of [2.6,5.3,7.9])cube(-14.49,y,27.98,28.98,.022,.022,seam,.70);
 for(let i=-1;i<=1;i++)cube(i*.79-.18,5.3,27.91,.36,1.18,.08,mark,.78);
}

// Static coloured surfaces share the room buffer and draw call. The ball plane
// is at z=20, well in front of both rooms, including the closest ridge.
function surface(verts,columns,section){
 const vertex=([x,y,z,[r,g,b]])=>verts.push(x,y,z,0,1,0,r/255,g/255,b/255,0);
 let left=section(columns[0]);
 for(let i=1;i<columns.length;i++){
  const right=section(columns[i]);
  for(let j=1;j<left.length;j++){
   vertex(left[j-1]);vertex(right[j-1]);vertex(left[j]);
   vertex(left[j]);vertex(right[j-1]);vertex(right[j]);
  }
  left=right;
 }
}
function mixRGB(a,b,t){return a.map((v,i)=>v+(b[i]-v)*t);}
function sandStudio(verts){
 const columns=[-33,-32,-31.5,-30.5,-28,-24,-20,-16,-12,-8,-4,0,5,10,15,20,25,28,30.5,31.5,32,33];
 const levels=[-7,-6.8,-6.3,-5,-2,2,6,10,14,18,22,26,29];
 const plaster=(l)=>[l,l-17,l-33];
 const shade=(x,y)=>{
  const light=37*Math.exp(-(((x+21)/20)**2+((y-18)/17)**2));
  return 185-.46*x+light-19*Math.exp(-(y+7)*2)-29*Math.exp(-Math.abs(32-Math.abs(x)));
 };
 for(const side of [-1,1]){
  surface(verts,columns,x=>levels.map(y=>[x,y,28*side,plaster(shade(x,y))]));
  // Stone returns with a recessed, shadowed inner edge.
  for(const end of [-1,1]){
   surface(verts,[[32,28,-38],[32,27.6,-22],[32,26.6,0],[32.06,26.54,8],[33,26.54,10]],
    ([x,z,offset])=>levels.map(y=>[side*x,y,end*z,plaster(185-11*side+offset-16*Math.exp(-(y+7)))]));
  }
  surface(verts,[-28,-26,-18,0,18,26,28],z=>levels.map(y=>[33*side,y,z,plaster(164-11*side+Math.abs(z)*.55-12*Math.exp(-(y+7)))]));
 }
 surface(verts,columns,x=>[-28,-27.7,-27,-26,-23,-18,-12,0,12,18,23,26,27,27.7,28].map(z=>{
  const edge=28-Math.abs(z);
  const l=191-.48*x-37*Math.exp(-edge*1.8)-14*Math.exp(-(33-Math.abs(x)))-.41*edge;
  return [x,-7,z,[l,l-19,l-37]];
 }));
 surface(verts,[-33,33],x=>[-28,28].map(z=>[x,29,z,[209,193,177]]));
}

// Heights are slopes from the eye. Periodic ridges meet at the back of the
// terrace, so turning all the way around never reveals a seam.
function ridge(a,near){
 const t=near?a+.36:a;
 const valley=Math.exp(-6.5*(1-Math.cos(a)));
 const detail=.010*Math.sin(9*t)+.005*Math.sin(21*t)+.002*Math.sin(53*t)+.0015*Math.sin(115*t);
 return (near?.087:.024)+(near?.17:.205)*valley+detail;
}
function mistTerrace(verts){
 const angles=n=>Array.from({length:n+1},(_,i)=>2*Math.PI*i/n);
 const ring=angles(320),dome=angles(48);
 const sky=[197,219,207],haze=[187,211,199];
 const layer=(radius,profile,columns=ring)=>surface(verts,columns,a=>profile(a).map(([slope,color])=>
  [radius*Math.sin(a),1.65-radius*slope,radius*Math.cos(a),color]));
 layer(54,()=>[[-1,[185,211,198]],[-.47,[191,216,203]],[0,sky],[.3,sky],[1,haze]],dome);
 surface(verts,dome,a=>[[0,55.65,0,[185,211,198]],[54*Math.sin(a),55.65,54*Math.cos(a),[185,211,198]]]);
 layer(49,a=>{
  const h=ridge(a,false),peak=mixRGB([178,205,191],sky,Math.min(1,h*4.5));
  return [[h,peak],[h+.035,mixRGB(peak,[168,197,183],.25)],[h+.12,haze],[.48,haze]];
 });
 layer(43,a=>{
  const h=ridge(a,true),fade=Math.min(1,Math.max(0,(h-.08)*5.5));
  const peak=mixRGB([153,185,171],sky,fade);
  const water=mixRGB([145,177,163],[174,200,187],.5+.5*Math.cos(4*a));
  return [[h,mixRGB(peak,haze,.46)],[h+.032,peak],[h+.088,haze],[h+.12,mixRGB(haze,water,.2)],[.415,water],[.67,water]];
 });
 surface(verts,[-33,0,33],x=>[-25,0,25].map(z=>[x,-10.55,z,
  mixRGB([144,164,153],[185,199,184],Math.abs(z)/25)]));
}

function mountReticle(canvas,crosshair){
 const reticle=document.createElement(crosshair?'canvas':'div');
 reticle.className=crosshair?'gl-reticle custom-reticle':'gl-reticle';
 reticle.setAttribute('aria-hidden','true');
 if(crosshair)C.paint(reticle,crosshair,144,144);
 canvas.after(reticle);
 return reticle;
}
window.mountReticle=mountReticle;
class GLRange{
 constructor(canvas,preview=false,crosshair=null){this.canvas=canvas;this.preview=preview;this.gl=canvas.getContext('webgl',{antialias:true,alpha:false,powerPreference:'high-performance'});if(!this.gl)throw Error('WebGL unavailable');this.mode='fps';this.yaw=0;this.pitch=0;this.sens=.4;this.targets=[];this.flashes=[];this.cursor={x:0,y:0};const gl=this.gl;
 const vs='attribute vec3 aPos; attribute vec3 aNorm; attribute vec3 aColor; attribute float aLight; uniform mat4 uVP; uniform mat4 uModel; varying vec3 vPos; varying vec3 vNorm; varying vec3 vColor; varying float vLight; void main(){vec4 world=uModel*vec4(aPos,1.0);vPos=world.xyz;vNorm=aNorm;vColor=aColor;vLight=aLight;gl_Position=uVP*world;}';
 const finish=['sand','mist'].includes(canvas.dataset.background)?'0.996+0.008*grain':'0.988+0.024*grain';
 const fs='precision mediump float; varying vec3 vPos; varying vec3 vNorm; varying vec3 vColor; varying float vLight; uniform vec3 uTint; uniform float uGlow; uniform float uBakedRoom; void main(){if(uBakedRoom>0.5){vec2 px=mod(floor(gl_FragCoord.xy),31.0);float grain=fract((px.x*px.y+px.x*17.0+px.y*13.0)*0.071);gl_FragColor=vec4(vColor*('+finish+'),1.0);return;}vec3 n=normalize(vNorm);float light=0.29+0.55*max(0.0,dot(n,normalize(vec3(-0.5,0.9,-0.45))))+0.20*max(0.0,dot(n,normalize(vec3(0.7,0.4,0.2))));float pool=0.17*exp(-0.007*(vPos.x*vPos.x+(vPos.z-15.0)*(vPos.z-15.0)));vec3 base=vColor*uTint;float grain=fract(sin(dot(vPos.xz+vPos.yy,vec2(127.1,311.7)))*43758.5453)*0.035;vec3 color=base*(light+pool+grain);if(n.y>0.8&&vPos.y<0.2){vec2 tile=abs(fract(vPos.xz/2.0+0.5)-0.5);float seam=1.0-smoothstep(0.003,0.009,min(tile.x,tile.y));color=mix(color,color*0.54,seam);}float emissive=max(uGlow,vLight);color=mix(color,base*1.12,emissive);float fog=clamp(length(vPos-vec3(0.0,1.65,0.0))/85.0,0.0,0.55);color=mix(color,vec3(0.055,0.085,0.105),fog*(1.0-emissive));gl_FragColor=vec4(color,1.0);}';
 this.program=gl.createProgram();gl.attachShader(this.program,shader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(this.program,shader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error('Room shader unavailable');this.loc={};for(const n of ['aPos','aNorm','aColor','aLight'])this.loc[n]=gl.getAttribLocation(this.program,n);for(const n of ['uVP','uModel','uTint','uGlow','uBakedRoom'])this.loc[n]=gl.getUniformLocation(this.program,n);
 const verts=[];
 const cube=(x,y,z,w,h,d,color,emission=0)=>{
  const p=[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],[x,y,z+d],[x+w,y,z+d],[x+w,y+h,z+d],[x,y+h,z+d]];
  const faces=[[[0,1,2,3],[0,0,-1]],[[5,4,7,6],[0,0,1]],[[4,0,3,7],[-1,0,0]],[[1,5,6,2],[1,0,0]],[[3,2,6,7],[0,1,0]],[[4,5,1,0],[0,-1,0]]];
  for(const [ids,n] of faces){
   const light=n[1]>.5?1.04:n[1]<-.5?.68:n[2]<-.5?.88:.80;
   const faceColor=preview||emission>=.5?color:color.map(channel=>channel*light);
   for(const i of [0,1,2,0,2,3])verts.push(...p[ids[i]],...n,...faceColor,emission);
  }
 };
 if(preview){
 cube(-18,-.15,-5,36,.15,38,[.30,.34,.36]);cube(-18,0,28,36,10,.4,[.32,.38,.42]);cube(-15,0,-4,.5,10,32,[.24,.29,.33]);cube(14.5,0,-4,.5,10,32,[.24,.29,.33]);cube(-15,9.5,-4,30,.4,32,[.19,.24,.28]);
 for(let x=-15;x<16;x+=3)cube(x,0,27.96,.035,9,.035,[.12,.17,.20]);for(let y=0;y<10;y+=3)cube(-16,y,27.94,32,.035,.04,[.12,.17,.20]);
 for(const x of [-14.5,13.9])for(const z of [0,8,16,24])cube(x,0,z,.6,9.5,.7,[.19,.24,.28]);
 for(const z of [1,9,17,25])cube(-14.5,8.6,z,29,.5,.4,[.20,.25,.29]);
 for(const x of [-7,6.5])for(const z of [3,12,21])cube(x,9.18,z,.7,.05,3.4,[.80,.88,.90],1);
 cube(-10,0,23,2.7,2.2,3,[.35,.40,.43]);cube(8.1,0,24,3,1.7,2.6,[.35,.40,.43]);cube(-13.8,0,9,2,2.5,10,[.27,.33,.37]);cube(11.8,0,9,2,2.5,10,[.27,.33,.37]);
 for(const x of [-11.9,11.8]){cube(x,2.5,9,.08,1.2,.08,[.54,.60,.63]);cube(x,2.5,18,.08,1.2,.08,[.54,.60,.63]);cube(x,3.65,9,.08,.06,9.1,[.58,.64,.66]);}
 for(const x of [-7.6,7.6])cube(x,.006,3,.035,.01,22,[.85,.22,.28],.45);cube(-7.6,.007,25,15.2,.01,.035,[.85,.22,.28],.45);
 for(let i=0;i<3;i++)cube(-1.8+i*.8,5.3,27.87,.4,1.1,.04,[.65,.27,.30],.15);
 }else if(canvas.dataset.background==='sand')sandStudio(verts);
 else if(canvas.dataset.background==='mist')mistTerrace(verts);
 else warmRoom(verts,cube);
 this.room=this.buffer(verts);const sphere=[];for(let j=0;j<16;j++)for(let i=0;i<24;i++){const point=(a,b)=>{const u=a/24*Math.PI*2,v=b/16*Math.PI;return[Math.sin(v)*Math.cos(u),Math.cos(v),Math.sin(v)*Math.sin(u)];};const p=[point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)];for(const k of [0,1,2,0,2,3])sphere.push(...p[k],...p[k],1,1,1,0);}this.sphere=this.buffer(sphere);
 this.reticle=mountReticle(canvas,crosshair);this.resize();
 }
 buffer(data){const gl=this.gl,b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return{buffer:b,count:data.length/10};}
 bind(mesh){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);for(const[n,size,offset]of[['aPos',3,0],['aNorm',3,12],['aColor',3,24],['aLight',1,36]]){gl.enableVertexAttribArray(this.loc[n]);gl.vertexAttribPointer(this.loc[n],size,gl.FLOAT,false,40,offset);}}
 resize(){const r=this.canvas.getBoundingClientRect();this.width=r.width||800;this.height=r.height||450;this.dpr=Math.min(devicePixelRatio||1,1.7);this.canvas.width=Math.round(this.width*this.dpr);this.canvas.height=Math.round(this.height*this.dpr);let w=this.width,h=w*9/16;if(h>this.height){h=this.height;w=h*16/9;}this.v={x:(this.width-w)/2,y:(this.height-h)/2,w,h};this.f=w/(2*Math.tan(A.FOV*A.DEG/2));this.cursor={x:this.width/2,y:this.height/2};}
 reset(){A.Range.prototype.reset.call(this);}
 move(x,y){A.Range.prototype.move.call(this,x,y);}
 aimError(t){return A.Range.prototype.aimError.call(this,t);}
 draw(){const gl=this.gl,v=this.v;gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clearColor(.028,.045,.058,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.viewport(Math.round(v.x*this.dpr),Math.round(v.y*this.dpr),Math.round(v.w*this.dpr),Math.round(v.h*this.dpr));gl.useProgram(this.program);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);const co=Math.cos(this.yaw),si=Math.sin(this.yaw),cp=Math.cos(this.pitch),sp=Math.sin(this.pitch),view=new Float32Array([co,si*sp,-si*cp,0,0,cp,sp,0,-si,co*sp,-co*cp,0,0,-1.65*cp,-1.65*sp,1]),fx=1/Math.tan(A.FOV*A.DEG/2),n=.1,f=100,projection=new Float32Array([fx,0,0,0,0,fx*16/9,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0]);gl.uniformMatrix4fv(this.loc.uVP,false,mul(projection,view));gl.uniformMatrix4fv(this.loc.uModel,false,model(0,0,0));gl.uniform3f(this.loc.uTint,1,1,1);gl.uniform1f(this.loc.uGlow,0);gl.uniform1f(this.loc.uBakedRoom,this.preview?0:1);this.bind(this.room);gl.drawArrays(gl.TRIANGLES,0,this.room.count);gl.uniform1f(this.loc.uBakedRoom,0);this.bind(this.sphere);for(const t of this.targets){const color=t.kind==='track'?[1,.43,.15]:[1,.27,.34];gl.uniform3fv(this.loc.uTint,color);gl.uniform1f(this.loc.uGlow,.82);gl.uniformMatrix4fv(this.loc.uModel,false,model(t.x,t.y,t.z,t.r));gl.drawArrays(gl.TRIANGLES,0,this.sphere.count);const length=Math.hypot(t.x,t.y-1.65,t.z),shift=t.r*.89;gl.uniform3f(this.loc.uTint,1,.95,.88);gl.uniform1f(this.loc.uGlow,1);gl.uniformMatrix4fv(this.loc.uModel,false,model(t.x-t.x/length*shift,t.y-(t.y-1.65)/length*shift,t.z-t.z/length*shift,t.r*.35));gl.drawArrays(gl.TRIANGLES,0,this.sphere.count);}}
 destroy(){this.reticle?.remove();this.gl.getExtension('WEBGL_lose_context')?.loseContext();}
}
// The flat experience and browsers without WebGL use the same camera projection
// with fewer surfaces. No background draws into the cursor or target layers.
function drawBackdrop(){
 const {ctx:c,v}=this;
 const gradient=(...colors)=>{
  const g=c.createLinearGradient(0,v.y,0,v.y+v.h);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
 };
 const floor=(y,z,fill)=>this.polygon([[-33,z],[33,z],[33,-z],[-33,-z]].map(([x,z])=>({x,y,z})),fill);
 if(this.canvas.dataset.background==='sand'){
  const light=c.createRadialGradient(v.x+v.w*.18,v.y,0,v.x+v.w*.18,v.y,v.w*.88);
  light.addColorStop(0,'#e4d4c4');light.addColorStop(1,'#ad9b8a');
  c.fillStyle=light;c.fillRect(v.x,v.y,v.w,v.h);
  const wall=(x,z,u,w,fill)=>this.polygon([{x,y:-7,z},{x:u,y:-7,z:w},{x:u,y:29,z:w},{x,y:29,z}],fill);
  for(const side of [-1,1]){
   wall(33*side,-28,33*side,28,'#b09d8b');
   for(const end of [-1,1]){
    wall(32*side,28*end,32*side,26.54*end,side<0?'#baa691':'#907d6b');
    wall(32*side,26.54*end,33*side,26.54*end,side<0?'#d3bea7':'#c3ad96');
   }
  }
  floor(-7,28,gradient('#6c5d50','#998774','#c4b09c'));
 }else{
  c.fillStyle=gradient('#bdd7ca','#c5dbcf','#a6c1b4');c.fillRect(v.x,v.y,v.w,v.h);
  for(const near of [false,true]){
   const r=near?43:49,points=[];
   for(let i=-72;i<=72;i++){
    const a=this.yaw+i*Math.PI/144;
    points.push({x:r*Math.sin(a),y:1.65-r*ridge(a,near),z:r*Math.cos(a)});
   }
   this.polygon(points.concat(points.slice().reverse().map(p=>({...p,y:-58}))),
    near?gradient('#bdd5ca','#a6c2b5','#b7cfc1'):'#b8d2c5');
  }
  floor(-10.55,25,gradient('#d1e0d4','#b9c7b8','#a8b9ae'));
 }
}
window.makeRange=function(id,mode='fps',preview=false,crosshair=null,background='original'){
 let canvas=document.getElementById(id);
 if(canvas.dataset.used){
  canvas.parentNode.querySelectorAll('.gl-reticle').forEach(x=>x.remove());
  const copy=canvas.cloneNode(false);canvas.replaceWith(copy);canvas=copy;
 }
 canvas.dataset.used='1';
 if(!preview)canvas.dataset.background=background;
 if(mode==='fps'){
  try{return new GLRange(canvas,preview,crosshair);}
  catch(e){
   console.warn('Using canvas room:',e.message);
   const copy=canvas.cloneNode(false);canvas.replaceWith(copy);canvas=copy;
  }
 }
 const range=new A.Range(canvas,preview);
 range.mode=mode;
 if(mode==='fps')range.crosshair=crosshair;
 if(!preview&&(background==='sand'||background==='mist'))range.drawBackdrop=drawBackdrop;
 return range;
};
})();
