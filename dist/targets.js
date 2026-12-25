// The timed tests and the local practice range share one target geometry.
// Neither the weapon nor the character animation is an input to these functions.
(function(){
 'use strict';
 const depth=20,eyeHeight=1.65;
 function shot(range,kind,offset){
  const flat=range.mode==='flat',radius=depth*Math.tan((kind==='micro'?.28:.55)*Aim.DEG);
  const originYaw=flat?(range.cursor.x-range.width/2)/range.f:range.yaw;
  const originPitch=flat?(range.cursor.y-range.height/2)/range.f:range.pitch;
  const floorPitch=flat?undefined:Math.atan2(eyeHeight-radius,depth);
  const angles=Protocol.targetAngles(originYaw,originPitch,offset.yaw,offset.pitch,floorPitch);
  const {yaw,pitch}=angles,y=eyeHeight-depth*Math.tan(pitch);
  const target={
   x:depth*Math.tan(yaw),y:flat?y:Math.max(radius,y),z:depth,r:radius,kind,
   u:.5+Math.tan(yaw)/2.5,v:.5+Math.tan(pitch)/1.4
  };
  return {target,angles,originYaw,originPitch};
 }
 function moving(){
  return {x:0,y:eyeHeight,z:depth,r:.34,kind:'track',u:.5,v:.5};
 }
 function track(target,age,seed){
  const p=Protocol.trackingPath(age,seed);
  target.x=depth*Math.tan(p.yaw);
  target.y=eyeHeight-depth*Math.tan(p.pitch);
  target.u=.5+Math.tan(p.yaw)/2.5;
  target.v=.5+Math.tan(p.pitch)/1.4;
 }
 window.AimTargets={shot,moving,track};
})();
