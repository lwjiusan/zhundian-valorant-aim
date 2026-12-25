/* Original "鸣羽" badge artwork and effects. One drawing routine for the
   vector masters, animated samples, and simulated first-person footage. */
const tau=2*Math.PI, clamp=x=>Math.max(0,Math.min(1,x));
const levels=[
 ['#9effe8','#1fc8ab','#0e756c','#094547','#c1fff6'],
 ['#9beaff','#1eacff','#2252bd','#132e61','#cff9ff'],
 ['#e7bcff','#ad67ff','#6531b9','#382268','#fde4ff'],
 ['#ffc7ca','#ff4f6f','#bd1644','#6c152b','#ffeceb'],
 ['#fff7a8','#ffbc39','#dc6707','#76371a','#ffffde']
];
export const killSounds=levels.map((_,i)=>'kill'+(i+1));
export function killTier(kills){return 1+(kills-1)%levels.length;}
// Coordinates are relative to a shield with a 50-unit radius.
export function renderBadge(c,n,x,y,s,t=440,live=false){
 const [tip,base,deep,shade,white]=levels[n-1];
 const star=n===5;
 const black='#0a1420',slate='#193540';
 const q=clamp(t/1000), pop=Math.sin(Math.min(1,(t+12)/148)*Math.PI),
 flash=Math.exp(-((t-55)**2)/2200),exp=1-Math.exp(-t/112),
 fin=star?Math.exp(-((t-289)**2)/4400):0;
 const reach=live?.67+.33*clamp((t-10)/154)+.08*Math.sin(clamp((t-80)/195)*Math.PI):1;
 c.save();c.translate(x,y);c.scale(s,s);
 function path(p,f,stroke,w=.8){
  const r=new Path2D(p);
  if(stroke){c.lineJoin='miter';c.miterLimit=5;c.strokeStyle=stroke;c.lineWidth=w;c.stroke(r)}
  if(f){c.fillStyle=f;c.fill(r)}
 }
 const line=(p,col,w=1)=>path(p,null,col,w);
 const grad=(a,b,h,k,...f)=>{
   const g=c.createLinearGradient(a,b,h,k);f.forEach((col,i)=>g.addColorStop(i/(f.length-1),col));return g;
 };
 function glow(x,y,r,color,intensity=1,aspect=1){
   c.save();c.translate(x,y);c.scale(1,aspect);c.globalAlpha*=intensity;
   const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,color);g.addColorStop(.35,color+'94');g.addColorStop(1,color+'00');
   c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2);c.restore();
 }
 function both(fn){for(const i of [1,-1]){c.save();c.scale(i,1);fn(i);c.restore()}}
 function arc(r,start,end,f,w,fill=false){
   c.beginPath();c.arc(0,0,r,start,end);if(fill){c.fillStyle=f;c.fill()}else {c.strokeStyle=f;c.lineWidth=w;c.stroke()}
 }
 function glint(a,b,r,col){
   c.save();c.translate(a,b);c.scale(r,r);
   path('M0 -1 L.09 -.11 L.86 0 L.09 .10 L0 1 L-.09 .10 L-.86 0 L-.09 -.11 Z',col);c.restore();
 }
 const plate=grad(0,-43,0,49,'#ffffff',white,'#fcfffb',star?'#ffc14b':'#91b7c8',star?'#fffaad':'#ffffff');
 const gold=grad(0,-53,0,52,white,tip,base,deep,tip);
 const silver=grad(-43,-27,41,18,'#ffffff',tip,'#ffffff',base,white);
 // Bloom under the plate and an expanding ring behind the wings.
 glow(0,0,87,black,.8,.86);
 glow(0,0,72+4*n,base,.32+fin*.26,.87);
 if(live){
   const f=clamp((t-10)/340);
   c.save();c.globalAlpha*=Math.sin(f*Math.PI)*.8;
   arc(34+59*exp,0,tau,tip,.45+2.2*(1-f));
   for(let i=0;i<6;i++)arc(33+50*exp,i*tau/6+.7*f,i*tau/6+.48+.7*f,white,.9);
   c.restore();
   const u=clamp((t-20)/440);
   if(u<1)for(let j=0;j<14+2*n;j++){
     const a=j*2.399, k=48+exp*(19+(j*27.415%53)+n*1.8),l=1+(j*5.737%7)*(1-u);
     c.save();c.globalAlpha*=clamp(2-u*2.2);c.rotate(a);
     c.translate(0,k);c.rotate(u*.46);
     path('M0 '+-l+' L1.15 0 L0 '+l+' L-1.15 0 Z',j%3?tip:'#fff');c.restore();
   }
   const trail=clamp(t/310);
   c.save();c.globalAlpha*=Math.sin(trail*Math.PI);
   glow(0,2,90+70*trail,base,.92,.057);glow(0,2,140,white,.85,.012);c.restore();
 }
 const zoom=live?.93+.07*clamp(t/54)+.12*pop+.055*fin:1;c.scale(zoom,zoom);
 // Hand-cut metal feathers, layered from back to front.
 both(()=>{
   c.translate(32,0);c.scale(reach,1);c.translate(-32,0);
   const blade=(ox,oy,lift,len,width,index)=>{
     c.save();c.translate(ox,oy);c.rotate(lift);
     c.scale(len/70,width/22);
     path('M0 0 L33 -6 L70 -19 L62 -2 L48 8 L17 15 L6 13 Z',black,black,3);
     path('M0 0 L33 -6 L70 -19 L50 2 L9 10 Z',index%2?plate:gold);
     path('M7 9 L50 2 L70 -19 L61 -2 L48 8 L17 15 L6 13 Z',grad(0,0,61,2,shade,deep,base,tip));
     path('M33 -6 L70 -19 L52 -9 L7 4 Z',white);
     path('M16 12 L50 2 L61 -2 L48 8 Z',shade);
     path('M6 13 L48 8 L61 -2 L50 10 L16 16 Z',index%2?tip:base);
     c.restore()
   };
   if(n>=4)blade(26,24,.34,n===5?54:43,14,2);
   if(n>=3)blade(28,13,.16,n===5?72:n===4?57:48,16,1);
   if(n>=2)blade(31,0,-.06,[0,39,52,68,82][n-1],18,0);
   blade(31,-12,-.29,[26,45,61,75,92][n-1],n===1?16:23,1);
   if(n>=3){
     path('M27 -22 L47 -39 L'+(n===5?85:n===4?70:57)+' '+(-36-5*n)+' L54 -35 L35 -18 Z',tip,black,1.5);
     path('M34 -24 L47 -39 L'+(n===5?85:n===4?70:57)+' '+(-36-5*n)+' Z',plate);
   }
   if(star){
     path('M31 -27 L49 -57 L93 -76 L64 -49 Z',gold,black,2);
     path('M31 -27 L49 -57 L93 -76 L55 -50 Z',white);
     path('M50 -28 L91 -48 L125 -68 L96 -37 Z',tip);
     path('M51 17 L71 25 L86 26 L72 32 Z',white);
   }
 });
 // Concentric beveled bezel. The crown and the width grow with the chain.
 arc(49,0,tau,'#081521',1,true);
 arc(47.6,0,tau,silver,2.6);arc(44.6,0,tau,shade,2);
 arc(41.6,0,tau,gold,2.3);
 arc(38.4,0,tau,grad(0,-39,0,39,shade,'#0c1422',deep),1,true);
 glow(0,7,38,base,.5);
 for(let i=0;i<8;i++){
   let v=tau*(i+.5)/8;
   arc(51,v-.295,v+.295,black,4.6);arc(51,v-.295,v+.295,base,2.8);
   arc(51.85,v-.29,v+.29,tip,1);
 }
 both(()=>{
   path('M36 -23 L53 -32 L47 -9 L52 -1 L47 3 L44 16 L36 24 L39 2 Z',black,black,2);
   path('M43 -16 L53 -32 L47 -9 L52 -1 L47 3 L44 16 L40 20 L42 0 Z',gold);
   path('M43 -16 L53 -32 L44 3 L40 20 Z',white);
   // Lower mandibles curl back in towards the number
   path('M46 14 L39 33 L16 54 L5 50 L21 30 L29 29 Z',shade,black,3);
   path('M46 14 L39 33 L15 53 L21 39 Z',plate);
   path('M46 14 L21 39 L15 53 L15 42 L27 29 Z',base);
   path('M41 29 L34 42 L21 51 L30 40 Z',tip);
 });
 // Crystalline crown with a different number of vanes per rank.
 if(n>=2)both(()=>{
   const y=n===5?-68:-42-n*3;
   path('M2 -39 L'+(star?40:32)+' '+y+' L28 -30 L10 -23 Z',gold,black,2.3);
   path('M2 -39 L'+(star?40:32)+' '+y+' L22 -34 Z',white);
 });
 if(n>2){
   const h=[0,0,62,69,79][n-1];
   path('M0 -'+h+' L17 -38 L0 -17 L-17 -38 Z',plate,black,3);
   path('M0 -'+(h-7)+' L11 -39 L0 -23 L-11 -39 Z',base);
   path('M0 -'+(h-7)+' L11 -39 L0 -23 Z',deep);
   path('M0 -'+(h-7)+' L0 -37 L-11 -39 Z',tip);
 }
 // Original forward-facing falcon. Irises stay bright at small sizes.
 path('M0 -40 L15 -30 L43 -40 L32 -5 L25 10 L13 16 L0 28 L-13 16 L-25 10 L-32 -5 L-43 -40 L-15 -30 Z',black,black,2);
 both(()=>{
   path('M0 -39 L18 -26 L29 -26 L12 -8 L0 -3 Z',grad(0,-39,0,-5,base,shade));
   path('M34 -14 L28 7 L11 16 L14 1 Z',plate);
   path('M29 -5 L27 6 L11 16 L18 6 Z',tip);
   path('M12 12 L25 6 L16 18 L9 21 Z',base);
   path('M5 -12 L42 -39 L33 -15 L9 -3 Z',plate);
   path('M5 -12 L42 -39 L30 -25 L8 -7 Z','#fff');
   path('M8 -5 L33 -15 L15 -5 L9 0 Z',shade);
   path('M12 -1 L28 -9 L22 -2 L12 2 Z',tip);
   path('M13 0 L25 -7 L19 -2 Z','#fff');
   path('M4 -17 L16 -25 L10 -26 L5 -24 Z',tip);
   path('M0 -6 L10 2 L8 12 L0 27 Z',plate);
   path('M0 -6 L10 2 L0 9 Z',white);
 });
 path('M0 9 L10 2 L8 12 L0 27 Z',star?'#ee8e22':'#7191ae');
 path('M0 -32 L8 -23 L0 -11 L-8 -23 Z',base,black,2);
 path('M0 -32 L0 -11 L-8 -23 Z',white);
 path('M0 -32 L8 -23 L0 -21 Z',tip);
 // Faceted lower counter, custom numerals.
 path('M0 28 L12 19 L22 28 L18 48 L0 62 L-18 48 L-22 28 L-12 19 Z',gold,black,3);
 path('M-18 29 L-12 22 L0 30 L12 22 L18 29 L15 46 L0 57 L-15 46 Z',black);
 const nums=['M-7 33 L0 29 L5 29 L5 49 L-1 49 L-1 35 L-7 38 Z',
 'M-8 29 L5 29 L8 32 L8 39 L4 42 L-3 42 L-3 45 L8 45 L8 49 L-8 49 L-8 41 L-5 38 L3 38 L3 33 L-8 33 Z',
 'M-8 29 L5 29 L8 32 L8 37 L5 39 L8 41 L8 46 L5 49 L-8 49 L-8 45 L3 45 L3 41 L-5 41 L-5 37 L3 37 L3 33 L-8 33 Z',
 'M-6 29 L-1 29 L-4 40 L2 40 L2 32 L7 32 L7 40 L9 40 L9 44 L7 44 L7 49 L2 49 L2 44 L-9 44 L-9 40 Z',
 'M-8 29 L8 29 L8 33 L-3 33 L-3 37 L5 37 L8 40 L8 46 L5 49 L-8 49 L-8 45 L3 45 L3 41 L-8 41 Z'];
 c.save();c.transform(1,0,-.099,1,3.9,0);path(nums[n-1],white);c.restore();
 if(star||n===4)both(()=>{
   const a=n===5?77:62;
   glow(a,-29,12,tip,.84);glint(a,-29,9,white);
 });
 if(star){
   glow(0,-65,21,tip,.76);glint(0,-66,12,'#ffffff');
   both(()=>{glint(63,28,5,'#fff9be');glint(72,19,3,'#fff');});
 }
 if(live){
   glow(0,-9,72,white,flash*.74+fin*.56,.67);
   const a=clamp((t-50)/300);
   if(a>0&&a<1){
     c.save();c.beginPath();c.arc(0,0,51,0,tau);c.clip();c.rotate(.47);
     const p=a*164-82;
     c.fillStyle=grad(p-22,0,p+22,0,'#ffffff00','#ffffff89','#ffffff00');
     c.fillRect(p-22,-66,44,132);c.restore();
   }
   if(star){
     const a=clamp((t-246)/411);
     c.save();c.globalAlpha*=Math.sin(a*Math.PI);
     both(()=>{for(let i=0;i<5;i++){
       const u=(1-(1-a)**2);
       const x=40+u*(45+i*13),y=(i-2)*(24+u*14);
       glint(x,y,4+4*(1-a),white);glow(x,y,12,tip,.52);
     }});c.restore();
   }
 }
 c.restore();
}
