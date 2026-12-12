import assert from "node:assert/strict";
import {test} from "node:test";
import * as T from "three";
import {lightDirection,lightOrientation,orientLight,moveLight,lightAngles,createLightWire,canEditLight} from "../../website/catalog/studio-light-gizmos.ts";
test("Moving a directional or spot light preserves its direction",()=>{
 for(const kind of ["directional","spot","point"]){
  const base={kind,position:[-2,3,4],target:[0,.5,0]}, next=structuredClone(base);
  moveLight(next,base,new T.Vector3(1,2,-.5),"position");
  assert.deepEqual(next.position,[-1,5,3.5]);
  if(kind!=="point")assert.ok(lightDirection(next).distanceTo(lightDirection(base))<1e-8);
  else assert.deepEqual(next.target,base.target);
 }
});
test("Rotating lights preserves target distance and supports hemisphere direction",()=>{
 for(const kind of ["directional","spot","hemisphere"]){
  const base={kind,position:[-2,3,4],target:[0,.5,0]}, next=structuredClone(base);
  const q=new T.Quaternion().setFromEuler(new T.Euler(.4,-.6,0,"YXZ"));
  orientLight(next,q);
  assert.ok(lightDirection(next).distanceTo(new T.Vector3(0,0,-1).applyQuaternion(q))<.0001);
  assert.ok(lightDirection(next).distanceTo(new T.Vector3(0,0,-1).applyQuaternion(lightOrientation(next)))<.0001);
  assert.ok(lightAngles(next).every(Number.isFinite));
  const distance=s=>kind==="hemisphere"?new T.Vector3().fromArray(s.position).length():new T.Vector3().fromArray(s.position).distanceTo(new T.Vector3().fromArray(s.target));
  assert.ok(Math.abs(distance(base)-distance(next))<.0001);
 }
 assert.equal(canEditLight("point","rotation"),false);
 assert.equal(canEditLight("hemisphere","position"),false);
});
test("Light wire shapes reuse one finite buffer and never use the beauty scene",()=>{
 const root=new T.Group();root.scale.setScalar(2);root.updateMatrixWorld(true);
 const helper=createLightWire();
 const buffer=helper.lines.geometry.getAttribute("position");
 for(const kind of ["directional","point","spot","hemisphere"]){
  helper.update({kind,position:[-2,3,4],target:[0,.5,0],distance:5,angle:35},root,new T.Vector3(1,2,3));
  assert.equal(helper.lines.geometry.getAttribute("position"),buffer);
  assert.ok(helper.lines.geometry.drawRange.count>0);
  assert.ok(buffer.array.every(Number.isFinite));
 }
 assert.equal(helper.lines.material.depthTest,false);
 helper.dispose();
});