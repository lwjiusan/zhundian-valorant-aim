import * as T from 'three';

// All architecture uses metre units. The static meshes are packed into
// spatial batches, so looking at one gallery doesn't draw the whole court.
const block=new T.BoxGeometry(), rods=new Map(), pigments=new Map();
export function group(parent,x=0,y=0,z=0,turn=0){
  const g=new T.Group();
  g.position.set(x,y,z);g.rotation.y=turn;parent.add(g);return g;
}
export function shape(g,geometry,color,x=0,y=0,z=0){
  if(!pigments.has(color))pigments.set(color,color.isMaterial?color:new T.MeshLambertMaterial({color}));
  const o=new T.Mesh(geometry,pigments.get(color));
  o.position.set(x,y,z);g.add(o);o.castShadow=o.receiveShadow=true;
  return o;
}
export function box(g,color,x,y,z,w,h,d){
  const item=shape(g,block,color,x,y,z);item.scale.set(w,h,d);return item;
}
export function rod(g,color,a,b,r,r2=r,k=8,open=false){
  const key=[r2/r,k,open].join('/');
  if(!rods.has(key))rods.set(key,new T.CylinderGeometry(r2/r,1,1,k,1,open));
  const f=new T.Vector3(...b),d=f.clone().sub(new T.Vector3(...a));
  const m=shape(g,rods.get(key),color,...f.addScaledVector(d,-.5).toArray());
  m.scale.set(r,d.length(),r);
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return m;
}
// Tessellate curved roof planes and cloth without imported geometry.
export function surface(n,m,point){
  const a=[],ix=[],uv=[];
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/m;
    a.push(...point(u,v));uv.push(u,v);
    const p=j*(n+1)+i;
    if(i&&j)ix.push(p-n-2,p-n-1,p,p-n-2,p,p-1);
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(ix);geo.setAttribute('position',new T.Float32BufferAttribute(a,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  return geo;
}
const white=new T.Color(0xffffff);
export function bake(root){
  const buckets=new Map();
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(obj=>{
    if(!obj.isMesh||obj.isInstancedMesh||obj.material.map||obj.material.transparent||obj.material.isShaderMaterial)return;
    const m=obj.material;
    const key=[m.side,m.isMeshBasicMaterial?1:0,m.flatShading?1:0].join();
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(obj);
  });
  const pos=new T.Vector3(),norm=new T.Vector3(),c=new T.Color(),mat=new T.Matrix4(),nm=new T.Matrix3();
  for(const items of buckets.values()){
    let nv=0,ni=0;
    for(const {geometry:g} of items){nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count;}
    const ps=new Float32Array(nv*3),ns=new Float32Array(nv*3),cs=new Float32Array(nv*3),
          indices=nv>65535?new Uint32Array(ni):new Uint16Array(ni);
    let start=0,tri=0;
    for(const item of items){
      const {geometry:g,material:m}=item;
      if(!g.attributes.normal)g.computeVertexNormals();
      const {position,normal,color}=g.attributes;
      mat.multiplyMatrices(inverse,item.matrixWorld);
      nm.getNormalMatrix(mat);
      const mirror=mat.determinant()<0;
      for(let j=0;j<position.count;j++){
        const offset=(start+j)*3;
        pos.fromBufferAttribute(position,j).applyMatrix4(mat).toArray(ps,offset);
        norm.fromBufferAttribute(normal,j).applyNormalMatrix(nm).toArray(ns,offset);
        if(color&&m.vertexColors)c.fromBufferAttribute(color,j);else c.copy(white);
        c.multiply(m.color).toArray(cs,offset);
      }
      const index=g.index?.array,len=index?.length??position.count;
      for(let j=0;j<len;j+=3){
        indices[tri++]=start+(index?index[j]:j);
        const b=j+(mirror?2:1),d=j+(mirror?1:2);
        indices[tri++]=start+(index?index[b]:b);
        indices[tri++]=start+(index?index[d]:d);
      }
      start+=position.count;item.removeFromParent();
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(ps,3));
    geo.setAttribute('normal',new T.BufferAttribute(ns,3));geo.setAttribute('color',new T.BufferAttribute(cs,3));
    geo.setIndex(new T.BufferAttribute(indices,1));
    const ref=items[0].material;
    const options={vertexColors:true,side:ref.side};
    const m=ref.isMeshBasicMaterial?new T.MeshBasicMaterial(options):new T.MeshLambertMaterial({...options,flatShading:ref.flatShading});
    const batch=new T.Mesh(geo,m);
    batch.receiveShadow=batch.castShadow=true;root.add(batch);
  }
  // Drop emptied construction groups. Keep foliage instances and textured panels.
  function prune(g){
    for(const o of [...g.children])if(o.isGroup){prune(o);if(!o.children.length)o.removeFromParent();}
  }
  prune(root);root.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false});
}
export function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}
export function canvasMap(w,h,paint){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  paint(c.getContext('2d'),w,h);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;return texture;
}
export function resetKit(){pigments.clear();rods.clear()}
