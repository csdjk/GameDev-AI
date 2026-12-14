import * as T from "three";

// Call once on the fresh asset, before any samplers share its clips.
export function normalizeQuinnWalk(actor: T.Object3D, animations: T.AnimationClip[]) {
  // Idle and Running already face +Z. Only Walking was exported along
  // +X. Transform the clip in the pelvis parent's basis BEFORE blending:
  // rotating the whole actor also rotates the other two clips mid-stride.
  const pelvis = actor.getObjectByName("pelvis")!;
  const parent = pelvis.parent!.getWorldQuaternion(new T.Quaternion());
  const correction = parent.clone().invert()
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), -Math.PI/2))
    .multiply(parent);
  const walking = T.AnimationClip.findByName(animations,"Walking");
  if (!walking) throw Error("Missing Quinn clip: Walking");
  const q = new T.Quaternion(), pos = new T.Vector3();
  for (const track of walking.tracks) {
    const v = track.values;
    if (track.name === "pelvis.quaternion")
      for (let i=0; i<v.length; i+=4) q.fromArray(v,i).premultiply(correction).normalize().toArray(v,i);
    if (track.name === "pelvis.position")
      for (let i=0; i<v.length; i+=3) pos.fromArray(v,i).applyQuaternion(correction).toArray(v,i);
  }
}
