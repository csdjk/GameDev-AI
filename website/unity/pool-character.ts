import * as T from "three";
import { loadQuinn } from "../catalog/preview-model";

/** Use the actual skinned rig and cached mesh, not CPU-deformed copies. */
export async function createPoolCharacter(parent: T.Group, anchor: T.Vector3, layers: number) {
  const asset = await loadQuinn();
  const { actor: rig, dispose: disposeActor } = asset.instantiate();
  const mixer = new T.AnimationMixer(rig);
  const idle = T.AnimationClip.findByName(asset.animations,"Idle");
  if (!idle) throw Error("Missing Quinn Idle clip");
  mixer.clipAction(idle).play(); mixer.setTime(0);
  rig.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(rig,true), center = box.getCenter(new T.Vector3());
  if(box.isEmpty() || box.max.y-box.min.y < .001) throw Error("Invalid Quinn bounds");
  const height=2.15, scale=height/(box.max.y-box.min.y);
  const holder=new T.Group();
  holder.name="Poolside Quinn";
  holder.position.copy(anchor); holder.rotation.y=.28;
  rig.scale.multiplyScalar(scale);
  rig.position.sub(new T.Vector3(center.x,box.min.y,center.z).multiplyScalar(scale));
  holder.add(rig);
  rig.traverse(node=>{
    node.layers.mask=layers;
    if(!(node instanceof T.Mesh) || node.userData.quinnOutline)return;
    node.name="Poolside Quinn / "+node.name;
    node.castShadow=true;node.receiveShadow=true;
    node.userData.waterPoolBankOccluder=true;
    if(node instanceof T.SkinnedMesh){
      node.computeBoundingSphere();
      if(node.boundingSphere)node.boundingSphere.radius*=1.15;
    }
  });
  parent.add(holder);
  let last=NaN,disposed=false;
  return { holder, update(time:number) {
    if(disposed||time===last)return;last=time;
    mixer.setTime(Math.max(0,time));rig.updateMatrixWorld(true);
  }, dispose() {
    if(disposed)return;disposed=true;
    holder.removeFromParent();mixer.stopAllAction();mixer.uncacheRoot(rig);
    disposeActor();
  }};
}
