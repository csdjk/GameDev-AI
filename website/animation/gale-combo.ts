import * as T from "three";
import { loadQuinn } from "../catalog/preview-model";
import { bindSwordRig } from "../../skills/instanced-grass/src/sword-rig";
import { perform } from "./object";
import { cross, fps, jab, last, lead, rear, torso } from "./gale-poses";

import { arm, stance } from "./quinn-motion";

export function bindGaleCombo(actor: T.Object3D) {
  actor.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const move = stance(actor, rig, torso, lead, rear, (f, lift) =>
    f > 75 && f < 155
      ? 1 - T.MathUtils.smoothstep(f, 75, 85) + T.MathUtils.smoothstep(f, 144, 155)
      : 1 - T.MathUtils.smoothstep(lift, 0.005, 0.115));
  const leftHand = arm(rig.left.parent!, rig.left, rig.forearm, rig.leftHand, jab);
  const rightHand = arm(rig.shoulder, rig.arm, rig.elbow, rig.hand, cross);
  // Use the existing fitted fingers without attaching a prop. Curl the middle
  // and distal joints around the empty palm, keeping each thumb outside.
  const q = new T.Quaternion(), Z = new T.Vector3(0,0,1);
  for (const { b, q: grip } of rig.fingers) {
    b.quaternion.copy(grip);
    if (!b.name.startsWith("thumb_")) {
      b.quaternion.multiply(q.setFromAxisAngle(Z, b.name.includes("_01_") ? -0.24 : -0.14));
    }
    rig.leftHand.getObjectByName(b.name.replace(/_r$/, "_l"))!.quaternion.copy(b.quaternion);
  }
  return (seconds: number) => {
    const f = T.MathUtils.clamp(seconds * fps,0,last);
    move(f);
    leftHand(f);
    rightHand(f);
    actor.updateMatrixWorld(true);
  };
}

export async function createGaleCombo() {
  const instance = (await loadQuinn()).instantiate();
  try {
    const sample = bindGaleCombo(instance.actor);
    const motion = perform(instance.actor, last / fps, sample, instance.dispose);
    return { ...motion, keyTimes: Array.from({ length: last + 1 }, (_, i) => i / fps) };
  } catch (error) {
    instance.dispose();
    throw error;
  }
}
