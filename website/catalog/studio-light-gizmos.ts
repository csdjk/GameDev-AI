import * as T from "three";

export type LightVector = [number, number, number];
export type LightGizmoMode = "position" | "target" | "rotation";
export type LightTransform = {kind:string; position:LightVector; target:LightVector};
const roundVector = (v:T.Vector3):LightVector => v.toArray().map(n=>+T.MathUtils.clamp(n,-100,100).toFixed(4)) as LightVector;
export function lightDirection(s:LightTransform) {
  const direction = s.kind === "hemisphere" ? new T.Vector3().fromArray(s.position).negate() :
    new T.Vector3().fromArray(s.target).sub(new T.Vector3().fromArray(s.position));
  if(direction.lengthSq()<1e-8)direction.set(0,-1,0);
  return direction.normalize();
}
export function lightOrientation(s:LightTransform) {
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(new T.Vector3(),lightDirection(s),new T.Vector3(0,1,0)));
}
export function lightAngles(s:LightTransform):LightVector {
  return new T.Euler().setFromQuaternion(lightOrientation(s),"YXZ").toArray().slice(0,3).map(n=>+T.MathUtils.radToDeg(Number(n)).toFixed(2)) as LightVector;
}
export function orientLight(s:LightTransform,q:T.Quaternion) {
  const direction=new T.Vector3(0,0,-1).applyQuaternion(q).normalize();
  const position=new T.Vector3().fromArray(s.position);
  if(s.kind==="hemisphere")s.position=roundVector(direction.multiplyScalar(-Math.max(.01,position.length())));
  else s.target=roundVector(position.addScaledVector(direction,Math.max(.01,position.distanceTo(new T.Vector3().fromArray(s.target)))));
}
export function moveLight(s:LightTransform,base:LightTransform,delta:T.Vector3,mode:"position"|"target") {
  s[mode]=roundVector(new T.Vector3().fromArray(base[mode]).add(delta));
  if(mode==="position"&&(s.kind==="directional"||s.kind==="spot")){
    const moved=new T.Vector3().fromArray(s.position).sub(new T.Vector3().fromArray(base.position));
    s.target=roundVector(new T.Vector3().fromArray(base.target).add(moved));
  }
}
export function canEditLight(kind:string,mode:LightGizmoMode) {
  return mode==="position"?["point","spot","directional"].includes(kind):
    mode==="target"?["spot","directional"].includes(kind):["directional","spot","hemisphere"].includes(kind);
}
export const defaultLightMode=(kind:string):LightGizmoMode=>kind==="directional"||kind==="hemisphere"?"rotation":"position";

/** Editor-only wire shapes, in a separate overlay scene; no lighting, depth,
 * shadow, post-process or reflection passes. The single buffer is reused. */
export function createLightWire() {
  const geometry=new T.BufferGeometry(), position=new T.BufferAttribute(new Float32Array(2048*3),3);
  position.setUsage(T.DynamicDrawUsage);geometry.setAttribute("position",position);
  const material=new T.LineBasicMaterial({color:0xffd589,transparent:true,opacity:.86,depthTest:false,depthWrite:false,toneMapped:false});
  const lines=new T.LineSegments(geometry,material);lines.frustumCulled=false;lines.renderOrder=1;
  let count=0;
  const segment=(a:T.Vector3,b:T.Vector3)=>{if(count+2<=position.count){position.setXYZ(count++,a.x,a.y,a.z);position.setXYZ(count++,b.x,b.y,b.z);}};
  function circle(center:T.Vector3,u:T.Vector3,v:T.Vector3,radius:number,n=36) {
    let previous=center.clone().addScaledVector(u,radius);
    for(let i=1;i<=n;i++){
      const angle=i/n*Math.PI*2,point=center.clone().addScaledVector(u,Math.cos(angle)*radius).addScaledVector(v,Math.sin(angle)*radius);
      segment(previous,point);previous=point;
    }
  }
  function directionArrow(origin:T.Vector3,direction:T.Vector3,length:number) {
    const end=origin.clone().addScaledVector(direction,length);
    segment(origin,end);
    const tangent=new T.Vector3().crossVectors(direction,Math.abs(direction.y)>.95?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
    for(const sign of [-1,1])segment(end,end.clone().addScaledVector(direction,-length*.2).addScaledVector(tangent,length*.09*sign));
  }
  return {lines,update(s:LightTransform&{distance:number;angle:number},root:T.Object3D,anchor:T.Vector3) {
    count=0;
    const unit=Math.max(.001,root.getWorldScale(new T.Vector3()).length()/Math.sqrt(3));
    const origin=root.localToWorld(new T.Vector3().fromArray(s.position));
    const target=root.localToWorld(new T.Vector3().fromArray(s.target));
    const direction=lightDirection(s).transformDirection(root.matrixWorld);
    const u=new T.Vector3().crossVectors(direction,Math.abs(direction.y)>.95?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
    const v=new T.Vector3().crossVectors(direction,u).normalize();
    if(s.kind==="point"){
      const r=(s.distance||6)*unit;
      circle(origin,new T.Vector3(1,0,0),new T.Vector3(0,1,0),r);
      circle(origin,new T.Vector3(1,0,0),new T.Vector3(0,0,1),r);
      circle(origin,new T.Vector3(0,1,0),new T.Vector3(0,0,1),r);
    }else if(s.kind==="spot"){
      const length=(s.distance||6)*unit, r=length*Math.tan(T.MathUtils.degToRad(s.angle));
      const end=origin.clone().addScaledVector(direction,length);
      circle(end,u,v,r);
      for(let i=0;i<8;i++){const a=i*Math.PI/4;segment(origin,end.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)));}
      segment(origin,target);
    }else if(s.kind==="directional"||s.kind==="hemisphere"){
      const length=1.5*unit, radius=.23*unit;
      circle(anchor,u,v,radius,24);
      for(const x of [-1,0,1])directionArrow(anchor.clone().addScaledVector(u,x*.4*unit),direction,length);
      if(s.kind==="directional")segment(anchor,target);
      else circle(root.getWorldPosition(new T.Vector3()),u,v,1.2*unit);
    }
    geometry.setDrawRange(0,count);position.needsUpdate=true;
  },dispose(){geometry.dispose();material.dispose();}};
}
