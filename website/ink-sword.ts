import * as T from "three";
import { beats, ease, styles, type Contacts, type Style } from "../skills/ink-slash/src/motion";
import { createJian } from "../skills/ink-slash/src/jian";

// The authored frame defines the plane of the sword. At contact correct
// only its direction, keeping the wrist roll and the palm socket intact.
export function inkSword() {
  const blade = createJian();
  const aim = new T.Vector3(),
    edge = new T.Vector3(),
    correction = new T.Quaternion(),
    turn = new T.Quaternion();
  let glow = 0;
  function sample(
    t: number,
    hits: Contacts,
    strokeToRig: T.Matrix4,
    grip: T.Vector3,
    slot: T.Quaternion,
  ) {
    glow = 0;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i],
        age = t - b.at;
      if (age < -b.lead || age > b.tail) continue;
      const weight = 1 - ease(0, age < 0 ? b.lead : b.tail, Math.abs(age));
      glow = Math.max(glow, weight);
      const hit = hits[i];
      if (!hit) continue;
      aim.copy(hit).applyMatrix4(strokeToRig).sub(grip).normalize();
      edge.set(0, 1, 0).applyQuaternion(slot);
      correction.setFromUnitVectors(edge, aim);
      slot.premultiply(turn.identity().slerp(correction, weight ** 3));
    }
  }
  return {
    group: blade.group,
    dispose: blade.dispose,
    sample,
    update(t: number, style: Style) {
      blade.update(t, styles[style].accent, glow);
    },
  };
}
