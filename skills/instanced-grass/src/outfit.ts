import * as T from "three";

// miHoYoTestTA / OutfitDynamics.ProfileFor. Frequency, damping ratio,
// cone degrees, travel, socket slide, breeze. Distances in normalized metres.
type Profile = [number, number, number, number, number, number];
const profiles: Record<string, Profile> = {
  HairB:[12,.51,32,.40,.004,.039], HairS:[17,.52,27,.076,.004,.011],
  Fringe:[21,.60,14,.032,.002,.0035], EardropS:[21,.32,52,.055,0,.004],
  SkirtS:[13,.57,58,.36,.006,.032], SkirtB:[16,.56,23,.105,.003,.009],
  HemF:[15,.58,87,.103,.009,.008], SleeveB:[15,.57,31,.19,.006,.017],
  ForearmArmTwist:[22,.68,9,.035,.017,.002], UpperArmTwist:[25,.70,6,.021,.01,.001],
  BowknotS:[17,.51,33,.144,.005,.013], LetF:[20,.39,46,.055,.001,.007],
  LetB:[20,.39,46,.055,.001,.007], PendantF:[21,.48,24,.032,.002,.001],
  ArmLetsS:[27,.72,8,.018,.006,.0005], LegBagS:[27,.72,8,.018,.006,.0005],
  WaistBagB:[27,.72,8,.018,.006,.0005],
};
const vec = () => new T.Vector3();

export function outfit(actor:T.Object3D) {
  const body = actor.getObjectByName("Body") as T.SkinnedMesh;
  const {bones,boneInverses} = body.skeleton;
  const {position,skinIndex,skinWeight} = body.geometry.attributes;
  const ends = bones.map(vec), masses = new Float32Array(bones.length);
  const point = vec(), tmp = vec();
  // A pendant or terminal panel may have no child bone. Find its weighted
  // centroid in bind space once rather than guessing the FBX bone axis.
  for (let i=0; i<position.count; i++) {
    point.fromBufferAttribute(position,i).applyMatrix4(body.bindMatrix);
    for (let k=0; k<4; k++) {
      const w = skinWeight.getComponent(i,k);
      if (w<=0) continue;
      const id = skinIndex.getComponent(i,k);
      ends[id].addScaledVector(tmp.copy(point).applyMatrix4(boneInverses[id]),w);
      masses[id]+=w;
    }
  }
  const joints = new Map<T.Object3D,{
    bone:T.Object3D; profile:Profile; tip:T.Vector3; pivot:T.Vector3; anchor:T.Vector3;
    position:T.Vector3; bind:T.Quaternion; rest:T.Vector3; previous:T.Vector3;
    offset:T.Vector3; velocity:T.Vector3; phase:number;
  }>();
  actor.traverse(bone=>{
    const type = bone.name.slice(1).split("_")[0];
    const profile = profiles[type];
    if (!bone.name.startsWith("+") || !profile || (type==="UpperArmTwist" && !bone.name.endsWith("A02"))) return;
    const i=bones.indexOf(bone as T.Bone);
    if (i<0 || masses[i]<.001) return;
    const pivot=vec(), parent=joints.get(bone.parent!);
    const chain = parent?.profile===profile ? parent : undefined;
    if (chain) chain.tip.copy(bone.position);
    joints.set(bone,{bone,profile,tip:ends[i].divideScalar(masses[i]),pivot,anchor:chain?.anchor??pivot,
      position:bone.position.clone(),bind:bone.quaternion.clone(),rest:vec(),previous:vec(),offset:vec(),velocity:vec(),
      phase:joints.size*.39+(bone.name.includes("_L_")?-.44:.44)});
  });
  if (!joints.size) throw Error("Yae costume skeleton missing");
  const bone = (name:string) => actor.getObjectByName("Bip001_"+name)!;
  function guard(a:string,b:string,radius:number,up=0) {
    return {a:bone(a),b:bone(b),radius,up,start:vec(),ab:vec(),inv:0};
  }
  const guards=[guard("Head","Head",.108,.084),guard("Neck","Head",.064),
    guard("Spine1","Neck",.121),guard("Pelvis","Spine1",.133),
    ...["L_","R_"].flatMap(s=>[guard(s+"Thigh",s+"Calf",.079),guard(s+"Calf",s+"Foot",.053),
      guard(s+"UpperArm",s+"Forearm",.044),guard(s+"Forearm",s+"Hand",.035)])];
  const target=vec(),arm=vec(),dir=vec(),start=vec(),d=vec(),normal=vec(),socket=vec();
  const q=new T.Quaternion(), basis=new T.Quaternion(),identity=new T.Quaternion();
  const list=[...joints.values()];
  let ready=false, time=0;
  function integrate(dt:number, wind:number, flow:T.Vector2) {
    if (ready && dt <= 0) return;
    // Remove only our additive offsets. Sample unperturbed animation first.
    for (const j of list) {j.bone.position.copy(j.position);j.bone.quaternion.copy(j.bind);}
    actor.updateWorldMatrix(true,true);
    if (!(dt>0)) {ready=false;return;}
    dt=Math.min(.05,dt);
    const count=Math.ceil(dt*120), h=dt/count;
    time+=dt;
    for (const c of guards) {
      c.start.setFromMatrixPosition(c.a.matrixWorld);
      c.ab.setFromMatrixPosition(c.b.matrixWorld).sub(c.start);
      c.start.y+=c.up;
      c.inv=1/Math.max(1e-8,c.ab.lengthSq());
    }
    for (const j of list) {
      j.pivot.setFromMatrixPosition(j.bone.matrixWorld);
      j.rest.copy(j.tip).applyMatrix4(j.bone.matrixWorld);
    }
    for (const j of list) {
      const [omega,damping,degrees,travel,slide,breeze]=j.profile;
      const soft=Math.min(1,j.rest.distanceTo(j.anchor)/(travel*1.8));
      if (ready) j.offset.addScaledVector(tmp.subVectors(j.rest,j.previous).clampLength(0,.085),-.12-.52*soft);
      else { j.offset.setScalar(0); j.velocity.setScalar(0); }
      j.previous.copy(j.rest);
      const gust=.66*Math.sin(time*1.83)+.29*Math.sin(time*3.16)+.29*Math.sin(time*2.76+j.phase);
      target.set(flow.x*(1+gust),-.14,flow.y*(1+gust)+.36*Math.cos(time*2.06)).multiplyScalar(breeze*soft*wind);
      for (let k=0;k<count;k++) {
        j.velocity.multiplyScalar(1-2*omega*damping*h).addScaledVector(tmp.subVectors(target,j.offset),omega*omega*h);
        j.offset.addScaledVector(j.velocity,h).clampLength(0,travel);
      }
      const b=j.bone;
      b.updateWorldMatrix(true,false);
      socket.setFromMatrixPosition(b.matrixWorld);
      arm.copy(j.tip).applyMatrix4(b.matrixWorld).sub(socket);
      const length=arm.length();
      if (length<.0001) continue;
      start.copy(socket).add(tmp.copy(j.offset).multiplyScalar(.43).clampLength(0,slide));
      dir.copy(j.rest).lerp(point.addVectors(socket,arm),.29).add(j.offset).sub(start);
      arm.normalize();
      for (let pass=0;pass<=2;pass++) {
        if (dir.lengthSq()<1e-10) dir.copy(arm);
        q.setFromUnitVectors(arm,dir.normalize());
        const angle=q.angleTo(identity);
        const cone=degrees*T.MathUtils.DEG2RAD;
        if (angle>cone) q.slerp(identity,1-cone/angle);
        if (pass===2) break;
        point.copy(arm).applyQuaternion(q).multiplyScalar(length).add(start);
        let moved=false;
        for (const c of guards) {
          d.subVectors(point,c.start);
          d.addScaledVector(c.ab,-T.MathUtils.clamp(d.dot(c.ab)*c.inv,0,1));
          if (d.lengthSq()>=c.radius*c.radius) continue;
          normal.subVectors(j.rest,c.start);
          normal.addScaledVector(c.ab,-T.MathUtils.clamp(normal.dot(c.ab)*c.inv,0,1));
          const min=Math.min(normal.length(),c.radius);
          const correction=min-d.dot(normal.normalize());
          if (correction>0) {point.addScaledVector(normal,correction); moved=true;}
        }
        if (!moved) break;
        dir.subVectors(point,start);
      }
      const parent=b.parent!;
      parent.getWorldQuaternion(basis);
      b.quaternion.copy(basis).premultiply(q).premultiply(basis.invert()).multiply(j.bind);
      if (slide) b.position.copy(parent.worldToLocal(start));
    }
    ready=true;
  }
  return {
    integrate,
    reset(){ready=false;time=0;},
    snapshot(){
      const saved=list.map(j=>[j.previous.clone(),j.velocity.clone(),j.offset.clone()]);
      const t=time, r=ready;
      return ()=>{time=t;ready=r;list.forEach((j,i)=>{
        j.previous.copy(saved[i][0]);j.velocity.copy(saved[i][1]);j.offset.copy(saved[i][2]);
      });};
    },
  };
}
