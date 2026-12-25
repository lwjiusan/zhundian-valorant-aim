import * as T from 'three';

// The petals and small leaves share a cutout atlas. Only the silhouette and
// internal brush strokes are painted. Every spray sits on a branch in 3D.
const tau = 2 * Math.PI;
const V = T.Vector3;
function seeded(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

let leafMaterial;
function sprays() {
  if (leafMaterial) return leafMaterial;
  const random = seeded(40809);
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1024;
  const ctx = sheet.getContext('2d');
  function oval(x, y, w, h, a, color) {
    ctx.beginPath(); ctx.ellipse(x, y, w, h, a, 0, tau);
    ctx.fillStyle = color; ctx.fill();
  }
  const petals = ['#ae375e','#d84477','#ed618c','#ff87a9','#ffaec2','#ffd2d7','#fff6e8'];
  const leaves = ['#122f2b','#204736','#356336','#548438','#87ab43','#b5ce57','#daef81'];
  for (let index = 0; index < 16; index++) {
    ctx.save(); ctx.translate((index%4)*256+128,Math.floor(index/4)*256+128);
    const shrub = index >= 12, sparse = index >= 8 && !shrub;
    const palette = shrub ? leaves : petals;
    const points = [];
    // Uneven crescent-shaped sprays, with smaller buds near the curling tips.
    const n = shrub ? 240 : sparse ? 19 : 68;
    for (let i=0; i<n; ++i) {
      const angle = random()*tau, distance = Math.sqrt(random());
      const x = Math.cos(angle)*distance*96;
      const y = Math.sin(angle)*distance*(index%2 ? 48 : 63)
        + 19*Math.sin(x/35+index) - (1-x*x/9600)*14;
      const k = Math.min(5, Math.max(0, Math.round(2.7-y/35+random()*3-1.55)));
      points.push({x,y,k,r:(13+random()*13)*(1-.32*distance)});
    }
    points.sort((a,b)=>b.y-a.y);
    for (const {x,y,k,r} of points) {
      ctx.save(); ctx.translate(x,y);
      if (shrub) {
        ctx.rotate(x/107+(random()-.5)*1.6);
        ctx.beginPath(); ctx.moveTo(0,r*.5); ctx.quadraticCurveTo(-r*.75,-r*.2,0,-r);
        ctx.quadraticCurveTo(r*.65,-r*.34,0,r*.5); ctx.fillStyle=palette[k]; ctx.fill();
        ctx.beginPath(); ctx.moveTo(0,r*.5); ctx.quadraticCurveTo(-r*.75,-r*.2,0,-r);
        ctx.fillStyle=palette[k+1]; ctx.fill();
      } else {
        ctx.scale(1,.68+random()*.35); ctx.rotate(random()*tau);
        for (let petal=0; petal<5; ++petal) {
          ctx.rotate(tau/5);
          oval(0,-r*.48,r*.38,r*.57,.09, palette[k+(random()<.45?1:0)]);
          oval(-r*.13,-r*.76,r*.18,r*.24,-.23,palette[k+1]);
        }
        oval(0,0,r*.24,r*.24,0,'#d9516a');
        oval(-.06*r,-.08*r,r*.126,r*.126,0,'#ffda8b');
      }
      ctx.restore();
    }
    ctx.restore();
  }
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  leafMaterial = new T.MeshLambertMaterial({
    map:texture, vertexColors:true, alphaTest:.42, side:T.DoubleSide,
    alphaToCoverage:true, emissiveMap:texture, emissive:0x563742
  });
  return leafMaterial;
}

export function blossom(parent, x, y, z, scale=1, flip=1) {
  const group = new T.Group();
  group.name='云岫庭 · 山樱';
  group.position.set(x,y,z); group.scale.setScalar(scale); parent.add(group);
  const random = seeded(9677 + Math.floor(Math.abs(59*x+z)));
  const noise = r => (random()-.5)*2*r;
  // Mirror the control points, keeping the mesh winding intact for batching.
  const point = (a,b,c) => new V(a*flip,b,c);
  const worldEye = new V(-x,1.65-y,-z).multiplyScalar(1/scale);
  const positions=[], colors=[], blooms=[], shades=[], normals=[], uvs=[];
  const wood = new T.Color(0x5a342b);
  const honey = new T.Color(0xbb7a44);
  const up = new V(0,1,0);
  function vertex(pos, color) {
    positions.push(pos.x,pos.y,pos.z); colors.push(color.r,color.g,color.b);
  }
  // Taper the limbs over irregular cross-sections. Carry the same frame and
  // bark grooves down the branch to avoid visible joints at each bend.
  function limb(control, sides, steps) {
    const spine=new T.CatmullRomCurve3(control.map(p=>p[0]));
    const ridges=Array.from({length:sides},()=>[1+noise(.085),1+noise(.33)]);
    let prev, side = new V(0,0,1);
    for(let i=0;i<=steps;i++) {
      const f=i/steps, center=spine.getPoint(f), axis=spine.getTangent(f);
      const along=f*(control.length-1), j=Math.min(control.length-2,Math.floor(along));
      const r=T.MathUtils.lerp(control[j][1],control[j+1][1],along-j);
      side.addScaledVector(axis,-side.dot(axis)).normalize();
      const tangent=axis.clone().cross(side);
      const ring=[];
      for(let k=0;k<sides;k++) {
        const a=k*tau/sides+.27*Math.sin(f*8)+f*.52;
        const norm=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(tangent,Math.sin(a));
        const p=center.clone().addScaledVector(norm,r*ridges[k][0]);
        const sun=Math.max(0,norm.y-.25*norm.x);
        const color=wood.clone().lerp(honey,sun**2*.9).multiplyScalar(ridges[k][1]*(1+noise(.13)));
        ring.push([p,color]);
      }
      if(prev) for(let k=0;k<sides;k++) {
        const next=(k+1)%sides;
        vertex(...prev[k]); vertex(...prev[next]); vertex(...ring[k]);
        vertex(...ring[k]); vertex(...prev[next]); vertex(...ring[next]);
      }
      prev=ring;
    }
  }
  function cluster(center,size,tone,sparse=false,green=false) {
    const index=(green?12:sparse?8:0)+Math.floor(random()*(green||sparse?4:8));
    const rx=(index%4)*.25,ry=.75-Math.floor(index/4)*.25;
    const face=worldEye.clone().sub(center).normalize();
    face.x+=noise(.57); face.z+=noise(.57); face.y+=noise(.37); face.normalize();
    const right=up.clone().cross(face).normalize().applyAxisAngle(face,noise(.62));
    const top=face.clone().cross(right);
    const normal=new V(face.x*.4+noise(.36),.81+noise(.19),face.z*.36).normalize();
    const tint=new T.Color(green ? 0xe2f8c6 : 0xfff6fd).multiplyScalar(tone);
    for (const v of [0,1,3,0,3,2]) {
      const col=v%2,row=v>>1;
      const p=center.clone().addScaledVector(right,(col-.5)*size).addScaledVector(top,(row-.5)*size);
      blooms.push(p.x,p.y,p.z); normals.push(normal.x,normal.y,normal.z);
      const light=row?1.13:.69;
      shades.push(tint.r*light,tint.g*light,tint.b*light);
      uvs.push(rx+.009+col*.232,ry+.009+row*.232);
    }
  }
  function spray(base,tip,size) {
    const shoulder=base.clone().lerp(tip,.48).add(new V(noise(.18),.15+noise(.12),noise(.14)));
    limb([[base,.041*size],[shoulder,.028*size],[tip,.009]],4,3);
    const side=shoulder.clone().add(new V(noise(.51),noise(.43),noise(.59)));
    limb([[shoulder,.024*size],[side,.008]],3,1);
    cluster(side,size*.74,.77+noise(.14));
    cluster(shoulder,size*.97,.68+noise(.12));
    cluster(tip,size,1.13+noise(.16));
    cluster(tip.clone().add(new V(noise(.41),.21+noise(.18),noise(.35))),size*.63,1.35,true);
  }
  function bough(controls,first,rate,weight) {
    const p=controls.map(([a,b,c,r])=>[point(a,b,c),r]);
    const sides=controls[0][3]>.4?13:controls[0][3]>.16?8:6;
    limb(p,sides,(p.length-1)*3);
    for (let n=first;n<p.length;n++) {
      const at=p[n][0];
      const spread=n===p.length-1?.6:1;
      for(let k=0;k<rate;k++) {
        const a=tau*(k/rate+random()*.18);
        const target=at.clone().add(point(spread*(.26+Math.cos(a)*.82),.45+noise(.52),spread*Math.sin(a)*1.3));
        spray(at,target,weight*(1+noise(.2))*spread);
      }
    }
  }
  // A dominant zig-zag running above the gallery, with a drooping streamer
  // and a smaller limb growing back over the roof.
  bough([[0,-.1,0,.72],[-.23,1.4,.1,.53],[.22,3.24,.2,.46],[.12,4.57,.1,.48],
    [.69,5.52,0,.43],[2.42,6.31,-.05,.34],[3.16,7.16,.1,.28],
    [4.13,7.54,.16,.22],[5.24,7.37,0,.18],[6.24,7.89,-.12,.133],
    [7.14,8.65,-.35,.085],[8.11,8.75,-.24,.06],[9.33,9.42,-.52,.026],
    [10.48,9.73,-.28,.008]],9,4,1.52);
  bough([[5.15,7.37,0,.17],[5.8,6.94,.13,.14],[6.19,6.31,.08,.102],
    [7.15,6.5,.11,.078],[8.3,5.97,.03,.055],[9.01,5.97,.18,.046],
    [9.85,5.58,.3,.024],[10.59,5.41,.23,.008]],4,2,1.1);
  bough([[3.1,7.15,.1,.25],[3.65,8.29,.12,.21],[4.72,8.79,.31,.17],
    [5.15,9.61,.57,.13],[6.44,10.08,1.08,.084],[7.3,10.91,1.34,.064],
    [8.21,11.56,1.55,.014]],1,5,1.66);
  bough([[.6,5.43,.05,.39],[1.47,6.29,-1.2,.28],[1.41,7.16,-2.16,.198],
    [2.55,8.37,-2.84,.138],[3.69,8.43,-3.04,.088],[5.13,9.23,-3.31,.05],
    [6.08,9.7,-3.15,.017]],2,5,1.86);
  bough([[2.4,6.32,-.05,.245],[2.2,7.21,.27,.158],[1,8.32,.68,.106],
    [.1,8.58,1.1,.08],[-.8,9.84,1.29,.03],[-2,10.33,1.7,.009]],1,4,1.8);
  bough([[.33,4.96,.11,.24],[1.4,5.08,-.33,.19],[2.36,4.8,-.65,.158],
    [3.04,5.6,-.72,.114],[4.06,5.86,-1.36,.074],[5.18,5.52,-1.56,.055],
    [6.26,5.39,-1.94,.016]],3,3,1.13);
  bough([[3.66,8.34,.12,.16],[2.88,9.72,.53,.128],[3.06,10.48,.95,.085],
    [1.77,11.74,1.4,.063],[1.91,12.51,1.77,.018]],1,4,1.7);
  bough([[6.22,7.92,-.11,.113],[7.03,7.87,-.63,.077],[7.81,7.14,-1.35,.051],
    [8.29,7.12,-1.77,.028],[8.96,6.56,-1.96,.009]],1,3,1.16);
  bough([[7.98,8.71,-.23,.072],[8.5,8.32,-.08,.058],[9.64,8.25,.01,.03],
    [10.85,7.97,.04,.008]],2,2,.86);
  // Grounding stones and clusters of glossy leaves surround the tree roots.
  const stoneGeo=new T.DodecahedronGeometry(1);
  const stoneColors=[0x8e867e,0x657071,0x8e989c,0x827873].map(color=>new T.MeshLambertMaterial({color}));
  for (let i=0;i<16;i++) {
    const a=-1.65+i*.22;
    const size=.19+random()*.42;
    const rock=new T.Mesh(stoneGeo,stoneColors[i%4]);
    rock.position.copy(point(.3+1.29*Math.cos(a),size*.2,1.67*Math.sin(a)));
    rock.scale.set(size*.97,size*1.13,size*.79);
    rock.rotation.set(noise(.5),a,noise(.38));group.add(rock);
  }
  for (let i=0;i<94;i++) {
    const a=noise(1.75), d=.4+random()*1.38, h=Math.max(.15,1.98-d+noise(.39));
    cluster(point(d*Math.cos(a),h,1.13*d*Math.sin(a)),.63+random()*.95,.6+.38*h,false,true);
  }
  for (let i=0;i<371;i++) {
    const d=.55+6.5*random()**3, a=noise(1.75), size=.035+random()*.059;
    const center=point(.54+d*Math.cos(a),.021+random()*.006,(d*.56+1.75)*Math.sin(a));
    const angle=random()*tau;
    const dir=new V(Math.cos(angle)*size,0,Math.sin(angle)*size);
    const side=new V(-dir.z*.56,.006,dir.x*.56);
    const tint=new T.Color([0xfb7e9c,0xffd2db,0xff92b8,0xfabace][i%4]);
    const front=center.clone().add(dir), back=center.clone().sub(dir);
    vertex(front,tint);vertex(back,tint);vertex(center.clone().add(side),tint);
    vertex(front,tint);vertex(center.clone().sub(side),tint);vertex(back,tint);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const trunk=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true}));
  trunk.castShadow=trunk.receiveShadow=true;
  const flowers=new T.BufferGeometry();
  flowers.setAttribute('position',new T.Float32BufferAttribute(blooms,3));
  flowers.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  flowers.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  flowers.setAttribute('color',new T.Float32BufferAttribute(shades,3));
  const canopy=new T.Mesh(flowers,sprays());
  canopy.castShadow=true;
  group.add(trunk,canopy);
  return group;
}
