/* 鸣羽 — the same five falcon ranks as the original. The only animation
   is the overlay's opacity fade, so the eye can stay on the next target. */
const levels=[
 ['#96ead7','#27b49f','#126963','#0a4446'],
 ['#a5dcf7','#339cdb','#255796','#19365d'],
 ['#dfc2f9','#ab76ea','#6d42a5','#433461'],
 ['#ffc4c2','#e65c74','#ad3252','#6e283c'],
 ['#ffe59a','#eab34d','#b36b25','#734220']
];
export const killSounds=levels.map((_,i)=>'kill'+(i+1));
export function killTier(kills){return 1+(kills-1)%levels.length;}

export function renderBadge(c,n,x,y,s=1){
 const [tip,base,deep,shade]=levels[n-1];
 const black='#101e2a',white='#f5f7ef';
 c.save();c.translate(x,y);c.scale(s,s);
 c.lineJoin='round';
 function path(d,fill,border=0){
  const p=new Path2D(d);
  if(border){c.lineWidth=border;c.strokeStyle=black;c.stroke(p);}
  c.fillStyle=fill;c.fill(p);
 }
 function gradient(a,b,endX,endY,...colors){
  const g=c.createLinearGradient(a,b,endX,endY);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
 }
 const metal=gradient(0,-50,0,52,tip,base,deep,tip);
 const plate=gradient(0,-38,0,30,white,tip,white,n===5?'#e9bc61':'#94b4c4');
 function pair(draw){
  for(const sign of [1,-1]){
   c.save();c.scale(sign,1);draw();c.restore();
  }
 }

 // Keep the swept feathers, simplifying each blade to three large facets.
 pair(()=>{
  function blade(x,y,angle,length){
   c.save();c.translate(x,y);c.rotate(angle);c.scale(length/70,1);
   path('M0 0 L33 -6 L70 -19 L61 0 L48 8 L17 15 L6 13 Z',shade,4);
   path('M0 0 L33 -6 L70 -19 L50 2 L9 10 Z',gradient(0,0,64,-10,base,tip));
   path('M8 10 L50 2 L70 -19 L61 0 L48 8 L17 15 Z',gradient(10,8,60,0,deep,base));
   path('M16 12 L50 2 L61 0 L48 6 Z',tip);
   c.restore();
  }
  if(n>=4)blade(26,23,.42,n===5?43:36);
  if(n>=3)blade(29,12,.24,n===5?57:n===4?50:41);
  if(n>=2)blade(31,0,.04,[0,42,49,59,68][n-1]);
  blade(30,-13,-.26,[34,49,60,71,78][n-1]);
  if(n===5){
   path('M35 -23 L54 -49 L86 -62 L63 -38 Z',base,3);
   path('M35 -23 L54 -49 L86 -62 L58 -44 Z',tip);
  }
 });

 // Single rank bezel; the crown rises as additional feathers open.
 c.beginPath();c.arc(0,0,47,0,2*Math.PI);c.fillStyle=black;c.fill();
 c.strokeStyle=metal;c.lineWidth=4;c.stroke();
 pair(()=>{
  path('M43 -15 L52 -30 L46 10 L34 24 L39 2 Z',metal,3);
  path('M46 11 L38 34 L13 54 L19 34 Z',metal,3);
  path('M46 11 L33 32 L13 54 L19 34 Z',plate);
  if(n>=2){
   const y=n===5?-59:-41-n*3;
   path('M1 -39 L34 '+y+' L24 -29 L12 -22 Z',base,3);
   path('M1 -39 L34 '+y+' L19 -35 Z',tip);
  }
 });
 if(n>=3){
  const h=[0,0,58,65,71][n-1];
  path('M0 -'+h+' L17 -38 L0 -18 L-17 -38 Z',tip,3);
  path('M0 -'+(h-7)+' L11 -38 L0 -24 L-11 -38 Z',base);
  path('M0 -'+(h-7)+' L11 -38 L0 -24 Z',deep);
 }

 // Retain the original brow, eye stripe and split beak.
 path('M0 -38 L15 -28 L43 -39 L32 -5 L25 10 L13 16 L0 28 L-13 16 L-25 10 L-32 -5 L-43 -39 L-15 -28 Z',black,3);
 pair(()=>{
  path('M0 -37 L18 -26 L27 -26 L12 -8 L0 -3 Z',gradient(0,-39,0,-5,base,shade));
  path('M34 -12 L28 7 L11 18 L14 1 Z',plate);
  path('M29 -5 L27 6 L11 18 L18 6 Z',base);
  path('M5 -12 L42 -38 L33 -16 L9 -4 Z',plate);
  path('M12 -1 L28 -10 L22 -3 L12 2 Z',tip);
  path('M0 -6 L10 2 L8 12 L0 24 Z',plate);
 });
 path('M0 9 L10 2 L8 12 L0 24 Z',n===5?'#da902e':'#7094ac');
 path('M0 -32 L8 -23 L0 -11 L-8 -23 Z',tip,2);
 path('M0 -32 L8 -23 L0 -11 Z',base);

 // Small counter, using the original hand-drawn numerals at a larger size.
 path('M0 25 L12 17 L24 26 L21 49 L0 63 L-21 49 L-24 26 L-12 17 Z',metal,3);
 path('M-20 28 L-12 21 L0 29 L12 21 L20 28 L17 47 L0 58 L-17 47 Z',black);
 const nums=['M-7 33 L0 29 L5 29 L5 49 L-1 49 L-1 35 L-7 38 Z',
 'M-8 29 L5 29 L8 32 L8 39 L4 42 L-3 42 L-3 45 L8 45 L8 49 L-8 49 L-8 41 L-5 38 L3 38 L3 33 L-8 33 Z',
 'M-8 29 L5 29 L8 32 L8 37 L5 39 L8 41 L8 46 L5 49 L-8 49 L-8 45 L3 45 L3 41 L-5 41 L-5 37 L3 37 L3 33 L-8 33 Z',
 'M-6 29 L-1 29 L-4 40 L2 40 L2 32 L7 32 L7 40 L9 40 L9 44 L7 44 L7 49 L2 49 L2 44 L-9 44 L-9 40 Z',
 'M-8 29 L8 29 L8 33 L-3 33 L-3 37 L5 37 L8 40 L8 46 L5 49 L-8 49 L-8 45 L3 45 L3 41 L-8 41 Z'];
 c.transform(1.3,0,-.1,1.16,3.9,-5);
 path(nums[n-1],white);
 c.restore();
}
