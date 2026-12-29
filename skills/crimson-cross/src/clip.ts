import * as T from "three";
import { DURATION, FPS, OPENING, scoreFrame } from "./score";
import type { choreography } from "./choreography";

// Several unweighted links (including the upper arms and thighs) sit
// between skin joints. Traverse the hierarchy instead of skeleton.bones.
export function bakeClip(rig: ReturnType<typeof choreography>, withSword = false) {
  const pelvis = rig.actor.getObjectByName("pelvis")!;
  const positions: number[] = [],
    times: number[] = [];
  const tracks: T.KeyframeTrack[] = [];
  const parts: { node: T.Object3D; values: number[]; last: T.Quaternion }[] = [];
  function collect(node: T.Object3D) {
    if (node === rig.blade.parent) return;
    parts.push({ node, values: [], last: new T.Quaternion() });
    node.children.forEach(collect);
  }
  collect(pelvis);
  // The hilt can roll inside the grip. Include the weapon only when
  // the clip is exported with it, keeping the body clip retargetable.
  if (withSword) parts.push({ node: rig.blade, values: [], last: new T.Quaternion() });
  const rate = FPS * 4;
  const q = new T.Quaternion();
  for (let i = 0; i <= Math.round(DURATION * rate); i++) {
    const t = i / rate;
    rig.pose(scoreFrame(t));
    times.push(t);
    pelvis.position.toArray(positions, positions.length);
    for (const { node, values, last } of parts) {
      q.copy(node.quaternion).normalize();
      if (i && q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      q.toArray(values, values.length);
      last.copy(q);
    }
  }
  tracks.push(new T.VectorKeyframeTrack("pelvis.position", times, positions));
  for (const { node, values } of parts) {
    const track = new T.QuaternionKeyframeTrack(node.name + ".quaternion", times, values);
    // Keep static finger poses for an unmodified Quinn rest skeleton.
    if (values.every((v, i) => v === values[i % 4])) {
      track.times = new Float32Array([0, DURATION]);
      track.values = track.values.slice(0, 8);
    }
    tracks.push(track);
  }
  rig.pose(OPENING);
  return new T.AnimationClip("CrimsonCross", DURATION, tracks);
}
