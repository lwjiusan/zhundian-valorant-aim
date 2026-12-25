import * as T from 'three';

// South gate. The centre of the training court is the origin; the palace faces -Z.
// Everything here is static, so it can share the court's baked batches.
export function buildPortal(parent) {
  const claret=0x792825, vermilion=0xb53b2d, wood=0x622626, edge=0x371e29;
  const sun=0xffdb84, bronze=0xbd712c, darkGold=0x794425, silk=0x147067;
  const mist=0xeed8b8, stone=0x889199, shadow=0x4e5665, marble=0xdfd4ba;
  const tile=0x216663, teal=0x428e81, pine=0x153d45;
  const materials=new Map();
  function put(geo,col,x=0,y=0,z=0) {
    if(!materials.has(col)) materials.set(col,new T.MeshLambertMaterial({color:col}));
    const mesh=new T.Mesh(geo,materials.get(col));
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function box(col,x,y,z,w,h,d) {
    return put(new T.BoxGeometry(w,h,d),col,x,y,z);
  }
  function rod(col,p,q,r,t=r,sides=8) {
    const a=new T.Vector3(...p), b=new T.Vector3(...q);
    const dir=b.clone().sub(a);
    const at=a.lerp(b,.5);
    const geo=new T.CylinderGeometry(t,r,dir.length(),sides);
    const m=put(geo,col,at.x,at.y,at.z);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());
    return m;
  }
  function face(col,points) {
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
    const index=[];
    for(let i=2;i<points.length;i++) index.push(0,i-1,i);
    geo.setIndex(index);
    geo.computeVertexNormals();
    put(geo,col);
  }
  // Relief ornament, cut from gilded plates. All outlines face the entrance.
  function plate(col,x,y,z,scale,xy) {
    const pts=xy.map(([u,v])=>[x+u*scale,y+v*scale,z]);
    const area=pts.reduce((a,[x,y],i)=>a+x*pts[(i+1)%pts.length][1]-y*pts[(i+1)%pts.length][0],0);
    face(col,area>0?pts.reverse():pts);
  }
  const sides=[-1,1];
  function feather(x,y,z,size) {
    plate(bronze,x,y,z,size,[[-.38,-.66],[.04,-.12],[.33,.58],[.12,-.20]]);
    plate(sun,x,y,z-.004,size,[[-.4,-.64],[-.02,.02],[.31,.58],[.01,-.08]]);
    plate(0xffecad,x,y,z-.008,size,[[-.15,-.09],[-.09,.18],[.32,.62],[.13,.26]]);
    plate(sun,x,y,z-.008,size,[[.02,-.16],[.32,.50],[.27,.16],[.17,-.01]]);
    plate(sun,x,y,z-.008,size,[[-.19,-.37],[-.06,-.13],[.2,.02],[.09,-.17]]);
    plate(sun,x,y,z-.008,size,[[-.29,-.34],[-.23,-.04],[-.09,.12],[-.17,-.17]]);
  }
  function column(x,z,base,top,r) {
    box(shadow,x,base+.095,z,r*2.86,.19,r*2.86);
    rod(marble,[x,base+.19,z],[x,base+.34,z],r*1.42,r*1.07);
    rod(vermilion,[x,base+.34,z],[x,top,z],r,r*.95,12);
    for(const [dy,h,c] of [[base+.35,.23,bronze],[base+.54,.04,sun],[base+.69,.035,bronze],[top-.38,.07,bronze],[top-.32,.06,sun]]) {
      rod(c,[x,dy,z],[x,dy+h,z],r*1.045);
    }
    box(wood,x,top-.04,z,r*2.45,.34,r*2.45);
    box(bronze,x,top+.09,z,r*2.65,.086,r*2.65);
  }
  function bracket(x,y,z,w) {
    box(claret,x,y+.07,z,w*.45,.20,.78);
    box(bronze,x,y+.06,z-.405,w*.26,.12,.034);
    box(wood,x,y+.26,z,w,.23,.49);
    box(bronze,x,y+.19,z-.26,w,.044,.047);
    for(const side of sides){
      box(claret,x+side*w*.36,y+.34,z-.19,w*.20,.25,.64);
      box(sun,x+side*w*.36,y+.36,z-.521,w*.115,.13,.028);
    }
  }
  // Curved ridge, eaves and tile cylinders. Roof narrows towards the spine,
  // the eave tips sweep both up and out beyond the dougong brackets.
  function roof(cx,z,width,y,depth,rise,lift,main) {
    const n=Math.round(width/.334), half=width/2;
    function p(i,v) {
      const u=2*i/n-1, curl=Math.pow(Math.abs(u),5);
      return [cx+u*(half-v*depth*.72),y+rise*(.28*v+.72*v*v)+lift*curl*(1-.72*v),z+depth*v-.33*curl*(1-v)];
    }
    const shift=(a,dy,dz=0)=>[a[0],a[1]+dy,a[2]+dz];
    for(let i=0;i<n;i++){
      const a=p(i,0),b=p(i+1,0),pa=p(i,1),pb=p(i+1,1);
      face(edge,[shift(a,-.29),a,b,shift(b,-.29)]);
      face(wood,[shift(a,-.29),shift(b,-.29),shift(pb,-.29),shift(pa,-.29)]);
      face(bronze,[shift(a,-.21,-.012),shift(a,-.17,-.012),shift(b,-.17,-.012),shift(b,-.21,-.012)]);
      const mid=p(i+.5,0);
      rod(tile,shift(mid,0,-.06),shift(mid,.037,.27),.133,.125,7);
      plate(i%4===0?sun:teal,mid[0],mid[1],mid[2]-.078,.079,
        [[.87,.5],[0,1],[-.87,.5],[-.87,-.5],[0,-1],[.87,-.5]]);
      box(i%3?darkGold:bronze,mid[0],mid[1]-.26,mid[2]+.047,.109,.098,.25);
      for(let k=0;k<4;k++) {
        const s=k/4, e=s+.25;
        const a0=p(i,s),a1=p(i,e),b0=p(i+1,s),b1=p(i+1,e);
        const m0=shift(p(i+.5,s),.086),m1=shift(p(i+.5,e),.086);
        face(i%3?tile:0x286e69,[a0,a1,m1,m0]);
        face(i%3?teal:0x519b87,[m0,m1,b1,b0]);
      }
    }
    const end=p(0,1);
    const long=2*(cx-end[0]);
    box(pine,cx,y+rise+.09,z+depth,long+.32,.29,.37);
    box(teal,cx,y+rise+.24,z+depth,long+.35,.071,.4);
    box(darkGold,cx,y+rise+.012,z+depth-.194,long+.09,.052,.045);
    for(const s of sides) {
      const idx=s<0?0:n, corner=p(idx,0);
      const tip=[corner[0]+s*.34,corner[1]+.43,corner[2]-.165];
      rod(pine,corner,tip,.17,.015);
      rod(sun,shift(corner,.06,-.119),shift(tip,.004,-.02),.052,.012,6);
      for(let k=0;k<4;k++)rod(pine,shift(p(idx,k/4),.09),shift(p(idx,(k+1)/4),.09),.135);
      if(main){
        const [x,h,d]=p(idx,1);
        rod(tile,[x-s*.58,h+.09,d],[x+s*.30,h+.23,d],.178,.122);
        rod(teal,[x+s*.30,h+.23,d],[x+s*.49,h+.62,d],.136,.022);
        rod(bronze,shift(corner,-.28),shift(corner,-.51),.029,.067);
        rod(sun,shift(corner,-.51),shift(corner,-.62),.068,.11);
        rod(bronze,shift(corner,-.62),shift(corner,-.79),.017);
      }
    }
  }
  function lantern(x,y,z){
    function band(h,t,b,r,s=r) {rod(b,[x,y-h,z],[x,y-t,z],r,s,10)}
    band(0,.38,bronze,.018);
    band(.37,.48,edge,.173,.239);
    band(.46,.53,sun,.239,.257);
    band(.52,.75,0xee4520,.246,.378);
    band(.75,1.09,0xff722e,.379,.379);
    band(1.09,1.32,0xd72f15,.38,.252);
    band(1.32,1.39,sun,.251);
    band(1.39,1.49,wood,.244,.13);
    band(1.49,1.62,bronze,.043);
    band(1.62,1.73,sun,.07,.051);
    band(1.73,2.04,0xda5c28,.046,.092);
    plate(sun,x,y-.918,z-.39,.235,[[0,1],[.72,0],[0,-1],[-.72,0]]);
  }
  // Gallery wings and their lattice screens.
  for(const s of sides){
    const x=s*11.64;
    box(mist,x,2.44,17.28,11.78,4.93,1.2);
    box(wood,x,4.79,16.10,11.79,.55,1.49);
    box(darkGold,x,4.635,15.34,11.79,.06,.049);
    box(shadow,x,.32,16.68,11.76,.64,.30);
    box(stone,x,.59,16.56,11.76,.23,.30);
    box(marble,x,.74,16.46,11.76,.074,.39);
    box(edge,x,4.04,16.29,11.85,.39,1.01);
    box(claret,x,4.44,15.96,11.85,.45,.77);
    box(bronze,x,4.35,15.55,11.83,.054,.05);
    for(const pos of [8.86,13.81]){
      const q=s*pos;
      box(wood,q,2.36,16.59,3.41,2.4,.26);
      box(0x34434c,q,2.37,16.45,3.16,2.18,.065);
      box(edge,q,1.17,16.38,3.62,.17,.46);
      box(bronze,q,1.23,16.13,3.49,.045,.044);
      for(let i=-4;i<=4;i++)box(claret,q+i*.33,2.36,16.37,i%2?.042:.091,2.26,.097);
      for(const h of [1.55,1.86,2.82,3.17])box(wood,q,h,16.31,3.28,.069,.055);
    }
    for(const pos of [6.36,11.26,16.2])column(s*pos,15.82,.70,4.06,.207);
    for(let k=0;k<8;k++)bracket(s*(6.17+1.44*k),4.115,15.44,.94);
    roof(x,14.99,11.8,4.92,2.85,1.56,.4,false);
    const q=s*11.26;
    box(bronze,q,3.98,15.23,1.49,.076,.08);
    for(const [w,c,z,h] of [[.625,bronze,15.24,1.44],[.572,silk,15.218,1.54]]) {
      plate(c,q,0,z,1,[[-w,3.94],[w,3.94],[w,1.99],[0,h],[-w,1.99]]);
    }
    feather(q,2.72,15.194,1.04);
    rod(sun,[q,1.48,15.23],[q,1.22,15.23],.042,.104);
  }
  // Raised entry and stepped stone apron.
  box(shadow,0,.41,16.22,13.39,.82,3.7);
  box(stone,0,.735,16.12,13.45,.26,3.69);
  box(marble,0,.894,16.05,13.60,.087,3.75);
  for(let i=0;i<6;i++){
    const h=(i+1)*.156,z=12.18+i*.391;
    box(i%2?stone:0x99a1a5,0,h/2,z,7.3,h,.4);
    box(marble,0,h-.039,z-.016,7.34,.069,.433);
  }
  for(const s of sides){
    const q=3.93*s;
    box(stone,q,.46,13.35,.52,.58,2.77).rotation.x=-.365;
    box(marble,q,.76,13.23,.61,.114,2.84).rotation.x=-.365;
    for(const z of [12,14.36]){
      const h=z===12?.68:1.48;
      box(stone,q,h/2,z,.54,h,.54);
      box(marble,q,h,z,.67,.13,.67);
      rod(marble,[q,h+.06,z],[q,h+.32,z],.29,.078);
    }
  }
  // Twin doors, shadowed panels, gold nailheads and circular brass knockers.
  box(claret,0,3.45,17.5,12.3,5.22,2.76);
  box(edge,0,3.13,16.05,4.56,4.61,.28);
  box(bronze,0,1.012,15.83,4.53,.14,.24);
  for(const s of sides) {
    const q=s*1.021;
    box(0x9b2c21,q,3.15,15.893,2.012,4.077,.11);
    for(let i=-2;i<3;i++)box(i%2?vermilion:0xbc4230,q+i*.39,3.15,15.832,.384,4.043,.037);
    for(let k=0;k<5;k++){
      const y=1.43+.832*k;
      box(claret,q,y,15.77,2.016,.107,.09);
      box(0xd35c35,q,y+.069,15.77,2.016,.028,.094);
      for(const x of [-.76,-.38,0,.38,.76])rod(sun,[q+x,y,15.732],[q+x,y,15.665],.078,.037,5);
    }
    rod(darkGold,[s*.43,3.03,15.708],[s*.43,3.03,15.628],.32,.29,12);
    rod(bronze,[s*.43,3.03,15.623],[s*.43,3.03,15.55],.231,.19);
    put(new T.TorusGeometry(.182,.036,5,16),sun,s*.43,2.89,15.51);
    box(edge,s*4.18,3.14,16.02,3.19,4.23,.31);
    box(0xe6cf9e,s*4.18,3.47,15.849,2.96,2.86,.07);
    for(let i=-5;i<=5;i++)box(wood,s*4.18+i*.255,3.47,15.78,.058,2.91,.07);
    for(let i=-4;i<=4;i++)box(claret,s*4.18,3.47+i*.305,15.745,3.03,.054,.059);
    box(wood,s*4.18,1.562,15.825,3.12,.79,.19);
    box(claret,s*4.18,1.56,15.722,2.79,.55,.07);
    column(s*2.53,15.24,.939,5.29,.287);
    column(s*5.79,15.24,.939,5.29,.308);
    lantern(s*4.12,5.39,14.33);
  }
  box(wood,0,5.39,15.35,12.95,.43,1.39);
  box(edge,0,6.34,15.66,12.48,1.1,2.73);
  box(bronze,0,5.32,14.63,12.96,.059,.055);
  box(edge,0,5.953,14.89,13.1,.37,1.25);
  for(let k=-5;k<=5;k++)bracket(1.206*k,5.42,14.38,1.03);
  box(edge,0,5.47,14.27,3.72,1.17,.32);
  box(bronze,0,5.47,14.083,3.58,1.049,.076);
  box(pine,0,5.47,14.026,3.462,.947,.065);
  for(const s of sides){
    box(bronze,s*1.05,5.47,13.978,1.07,.027,.035);
    plate(sun,s*1.39,5.47,13.951,.148,[[0,.6],[1,0],[0,-.6],[-1,0]]);
  }
  feather(0,5.46,13.972,.733);
  roof(0,13.66,14.39,6.38,3.68,2.03,1.08,true);
  // Upper lantern storey and high ridge.
  box(0x883127,0,8.005,17.91,8.14,1.948,3.9);
  for(let i=-3;i<4;i++){
    box(0xffdf9e,i*1.075,8.31,15.93,.898,1.088,.129);
    for(const j of [-1,0,1])box(wood,i*1.075+.211*j,8.31,15.833,.043,1.128,.09);
  }
  box(wood,0,8.45,15.762,8.21,.066,.07);
  box(wood,0,8.924,15.47,9.29,.217,.78);
  box(edge,0,9.48,16.51,9.04,1.07,3.48);
  box(darkGold,0,9.28,14.74,9.09,.079,.081);
  box(wood,0,9.58,14.96,9.57,.17,.52);
  for(let k=-3;k<=3;k++)bracket(k*1.328,8.78,15.063,.998);
  roof(0,14.43,11.71,9.6,3.248,1.923,1.17,true);
  rod(bronze,[0,11.65,17.68],[0,12.78,17.68],.183,.019);
  for(const [h,r] of [[11.88,.30],[12.093,.192],[12.321,.126]])rod(sun,[0,h,17.68],[0,h+.136,17.68],r,r*.65);
}
