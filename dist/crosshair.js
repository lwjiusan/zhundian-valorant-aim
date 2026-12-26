(function(root){'use strict';
const colors=['#ffffff','#00ff00','#7fff00','#dfff00','#ffff00','#00ffff','#ff00ff','#ff0000'];
const customColor=/^(?:[\da-f]{6}|[\da-f]{8})$/i;
const decimal=/^(?:\d+(?:\.\d+)?|\.\d+)$/;

function parse(input){
 if(typeof input!=='string')return null;
 const code=input.trim();
 if(code.length>1024)return null;
 const tokens=code.split(';');
 if(tokens.shift()!=='0')return null;
 const sections=new Map(),primary=new Map();
 let fields=new Map();
 for(let i=0;i<tokens.length;){
  const key=tokens[i++];
  if(key==='P'||key==='A'||key==='S'){
   if(sections.has(key))return null;
   fields=key==='P'?primary:new Map();
   sections.set(key,fields);
   continue;
  }
  const value=tokens[i++];
  if(!/^[01]?[a-z]$/.test(key)||value===undefined||(!decimal.test(value)&&!customColor.test(value))||fields.has(key))return null;
  fields.set(key,value);
 }

 function number(key,fallback,max,min=0){
  if(!primary.has(key))return fallback;
  const value=primary.get(key),parsed=Number(value);
  const valid=decimal.test(value)&&parsed>=min&&parsed<=max&&(max===1||Number.isInteger(parsed));
  if(!valid)throw new RangeError(key);
  return parsed;
 }
 function enabled(key,fallback){
  if(!primary.has(key))return fallback;
  const value=primary.get(key);
  if(value!=='0'&&value!=='1')throw new RangeError(key);
  return value==='1';
 }
 function lines(prefix,length,offset,opacity,maxLength,maxOffset){
  const show=enabled(prefix+'b',true),split=enabled(prefix+'g',false);
  const horizontal=number(prefix+'l',length,maxLength);
  const vertical=number(prefix+'v',length,20);
  return {show,horizontal,vertical:split?vertical:horizontal,
   offset:number(prefix+'o',offset,maxOffset),thickness:number(prefix+'t',2,10),
   opacity:number(prefix+'a',opacity,1)};
 }
 try{
  const selected=number('c',0,8),custom=primary.get('u')??'ffffff';
  if(!customColor.test(custom))return null;
  return {
   code,color:selected===8?'#'+custom.slice(0,6):colors[selected],
   outline:enabled('h',true)?number('t',1,6,1):0,outlineOpacity:number('o',.5,1),
   dot:enabled('d',false)?number('z',2,6,1):0,dotOpacity:number('a',1,1),
   lines:[lines('0',6,3,.8,20,20),lines('1',2,10,.35,10,40)]
  };
 }catch(error){
  if(error instanceof RangeError)return null;
  throw error;
 }
}

function draw(ctx,profile,x,y,scale=1){
 ctx.save();
 ctx.translate(x,y);
 ctx.scale(scale,scale);
 const groups=[];
 for(const {show,horizontal,vertical,offset,thickness,opacity} of profile.lines){
  if(!show||!thickness||!opacity)continue;
  const half=thickness/2,rectangles=[];
  if(horizontal)rectangles.push([-offset-horizontal,-half,horizontal,thickness],[offset,-half,horizontal,thickness]);
  if(vertical)rectangles.push([-half,-offset-vertical,thickness,vertical],[-half,offset,thickness,vertical]);
  groups.push({rectangles,opacity});
 }
 if(profile.dot&&profile.dotOpacity)groups.push({rectangles:[[-profile.dot/2,-profile.dot/2,profile.dot,profile.dot]],opacity:profile.dotOpacity});
 if(profile.outline&&profile.outlineOpacity){
  const half=profile.outline/2;
  ctx.beginPath();
  for(const {rectangles} of groups){
   for(const [left,top,width,height] of rectangles)ctx.rect(left-half,top-half,width+2*half,height+2*half);
  }
  ctx.lineWidth=profile.outline;
  ctx.strokeStyle='#000';
  ctx.globalAlpha=profile.outlineOpacity;
  ctx.stroke();
 }
 ctx.fillStyle=profile.color;
 for(const {rectangles,opacity} of groups){
  ctx.beginPath();
  for(const rectangle of rectangles)ctx.rect(...rectangle);
  ctx.globalAlpha=opacity;
  ctx.fill();
 }
 ctx.restore();
}

function paint(canvas,profile,width,height){
 const density=Math.min(root.devicePixelRatio||1,2);
 canvas.width=Math.round(width*density);
 canvas.height=Math.round(height*density);
 const ctx=canvas.getContext('2d');
 ctx.setTransform(density,0,0,density,0,0);
 const visible=profile.lines.filter(line=>line.show&&line.thickness&&line.opacity);
 const extent=axis=>2*(Math.max(profile.dot/2,...visible.map(line=>line[axis]?line.offset+line[axis]:0),...visible.map(line=>line.thickness/2))+profile.outline);
 const scale=Math.min(1,(width-4)/extent('horizontal'),(height-4)/extent('vertical'));
 draw(ctx,profile,width/2,height/2,scale);
}

const defaultPreview={color:'#e8efe8',outline:1,outlineOpacity:.5,dot:0,lines:[{show:true,horizontal:6,vertical:6,thickness:1.5,offset:3,opacity:1}]};
// A local color choice never rewrites the imported code or its geometry.
function colorOverride(value){
 return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;
}
function withColor(profile,value){
 const color=colorOverride(value);
 return color?{...(profile??defaultPreview),color}:profile;
}
const api={parse,draw,paint,defaultPreview,colorOverride,withColor};
root.Crosshair=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
