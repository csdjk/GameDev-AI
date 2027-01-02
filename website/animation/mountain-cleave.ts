import * as T from "three";
import type { QuinnLight } from "../../skills/instanced-grass/src/quinn-npr";
import { loadQuinn } from "../catalog/preview-model";
import { bindSwordRig } from "../../skills/instanced-grass/src/sword-rig";
import { createJian } from "../../skills/ink-slash/src/jian";
import { followPommel } from "./jian-tassel";
import { perform } from "./object";
import { arm, stance } from "./quinn-motion";
import { body, endFrame, free, gripAngle, hz, left, right, swordArm } from "./mountain-poses";

const Y = new T.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
export const duration = endFrame / hz;
export const bladeLength = 1.45;

export function bindMountain(actor: T.Object3D) {
  actor.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const move = stance(actor, rig, body, left, right);
  const guard = arm(rig.left.parent!, rig.left, rig.forearm, rig.leftHand, free);
  const carry = arm(rig.shoulder, rig.arm, rig.elbow, rig.hand, swordArm);
  const { hand, socket } = rig;
  hand.add(socket);
  for (const { b, q } of rig.fingers) b.quaternion.copy(q);
  const fingers = ["index", "middle", "ring", "pinky", "thumb"];
  const curl = [
    [0.02, 0.02, 0.02],
    [0.02, 0.02, 0.02],
    [1.41, 1.54, 0.89],
    [1.32, 1.49, 0.8],
    [0.84, 0.47, 0.75],
  ];
  for (const [i, name] of fingers.entries())
    for (let j = 0; j < 3; j++) {
      const b = rig.leftHand.getObjectByName(name + "_0" + (j + 1) + "_l")!;
      const rest = b.quaternion.clone();
      b.rotation.set(0, 0, -curl[i][j]);
      if (i === 4 && j === 0) b.quaternion.premultiply(rest);
    }
  const sword = createJian(),
    blade = sword.group;
  blade.name = "MountainJian";
  socket.add(blade);
  const scale = 0.9875 / socket.getWorldScale(new T.Vector3()).x;
  blade.scale.setScalar(scale);
  blade.rotation.z = Math.PI / 2;
  blade.position.y = 0.17 * scale;
  // Zero roll uses the actual rotation of the hand socket.
  const axis = Y.clone().applyQuaternion(socket.quaternion);
  const neutral = Math.atan2(-axis.z, axis.x);
  const q = new T.Quaternion();
  function joints(seconds: number) {
    const f = T.MathUtils.clamp(seconds * hz, 0, endFrame);
    move(f);
    guard(f);
    carry(f);
    hand.quaternion.multiply(q.setFromAxisAngle(Y, gripAngle(f) * DEG - neutral));
    actor.updateMatrixWorld(true);
  }
  joints(0);
  sword.update(0, 0, 0);
  const silk = blade.children.find((n) => n instanceof T.Mesh && n.material instanceof T.MeshBasicMaterial);
  if (!(silk instanceof T.Mesh)) throw Error("The ink jian needs its silk tassel");
  const follow = followPommel(actor, silk, joints, duration);
  const pose = (t: number) => {
    joints(t);
    follow(t);
    silk.updateMatrixWorld(true);
  };
  pose(0);
  return {
    blade,
    pose,
    dispose() {
      sword.dispose();
      socket.removeFromParent();
    },
  };
}

export async function createMountainCleave(light?: QuinnLight) {
  const quinn = (await loadQuinn()).instantiate(light);
  try {
    const motion = bindMountain(quinn.actor);
    // The sword reaches both diagonal extremes between the viewer's 20
    // framing samples. This envelope covers all three 240 Hz sweeps.
    const bounds = new T.Box3(new T.Vector3(-2.4, 0, -2.65), new T.Vector3(1.72, 3.8, 4.24));
    const take = perform(
      quinn.actor,
      duration,
      motion.pose,
      () => {
        motion.dispose();
        quinn.dispose();
      },
      { bounds },
    );
    return { ...take, keyTimes: Array.from({ length: endFrame + 1 }, (_, i) => i / hz) };
  } catch (e) {
    quinn.dispose();
    throw e;
  }
}
