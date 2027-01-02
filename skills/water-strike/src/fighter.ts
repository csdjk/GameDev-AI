import * as T from "three";
import { bindSwordRig } from "../../instanced-grass/src/sword-rig";
import { makeSword } from "../../tide-cut/src/sword";
import { formMotion, type Choreography } from "./form-motion";
import type { WaterForm } from "./forms";

export const FPS = 30;
export const count = 126;
export const duration = count / FPS;
export const strikeFrame = (seconds: number) => T.MathUtils.euclideanModulo(seconds * FPS, count);

const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
const vec = () => new T.Vector3(), quat = () => new T.Quaternion();
const deg = Math.PI / 180;

type Leg = ReturnType<typeof bindSwordRig>["legs"][number];
function plantLeg({ thigh, calf, foot }: Leg, side: number) {
  const toe = foot.getObjectByName(side > 0 ? "ball_l" : "ball_r")!;
  const hip = thigh.getWorldPosition(vec()), knee = calf.getWorldPosition(vec());
  const ankle = foot.getWorldPosition(vec()), toBall = toe.getWorldPosition(vec()).sub(ankle);
  const upper = hip.distanceTo(knee), lower = knee.distanceTo(ankle);
  const bind = foot.getWorldQuaternion(quat()), toeBind = toe.quaternion.clone();
  const localX = X.clone().applyQuaternion(bind.clone().invert());
  const axis = vec(), normal = vec(), bend = vec(), forward = vec();
  const basis = new T.Matrix4(), world = quat(), yaw = quat(), pitch = quat();

  function aim(bone: T.Object3D, start: T.Vector3, end: T.Vector3) {
    axis.subVectors(end, start).normalize().multiplyScalar(side);
    bend.crossVectors(normal, axis);
    world.setFromRotationMatrix(basis.makeBasis(axis, bend, normal));
    bone.parent!.getWorldQuaternion(bone.quaternion).invert().multiply(world);
  }
  return {
    target(f: number, motion: Choreography) {
      const [x, up, z, heading, lift] = side > 0 ? motion.left : motion.right;
      yaw.setFromAxisAngle(Y, heading(f) * deg);
      pitch.setFromAxisAngle(X, lift(f) * deg);
      forward.set(.15 * side, 0, 1).applyQuaternion(yaw);
      ankle.set(x(f), .016 + up(f), z(f)).sub(axis.copy(toBall).applyQuaternion(pitch).applyQuaternion(yaw));
      // Find the highest reachable hip before solving either leg, so a
      // change of support never stretches a shin or drags a planted toe.
      thigh.getWorldPosition(hip);
      const r2 = (hip.x - ankle.x) ** 2 + (hip.z - ankle.z) ** 2;
      return hip.y - ankle.y - Math.sqrt(Math.max(0, (upper + lower - .006) ** 2 - r2));
    },
    solve(f: number, motion: Choreography) {
      const [, up, , , lift] = side > 0 ? motion.left : motion.right;
      thigh.getWorldPosition(hip);
      axis.subVectors(ankle, hip);
      const d = T.MathUtils.clamp(axis.length(), Math.abs(upper - lower) + .001, upper + lower - .001);
      axis.normalize();
      normal.crossVectors(forward, axis).normalize();
      const along = (upper ** 2 - lower ** 2 + d * d) / (2 * d);
      knee.crossVectors(axis, normal).setLength(Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
      knee.addScaledVector(axis, along).add(hip);
      aim(thigh, hip, knee);
      aim(calf, knee, ankle);
      calf.getWorldQuaternion(foot.quaternion).invert().multiply(yaw).multiply(pitch).multiply(bind);
      const flat = 1 - T.MathUtils.smoothstep(up(f), .01, .18);
      toe.quaternion.setFromAxisAngle(localX, -lift(f) * deg * flat).multiply(toeBind);
    },
  };
}

export function createFighter(actor: T.Object3D) {
  actor.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const { pelvis, arm, elbow, hand, socket, left: free, forearm, leftHand } = rig;
  const legs = [plantLeg(rig.legs[0], 1), plantLeg(rig.legs[1], -1)];
  const spine = ["pelvis", "spine_01", "spine_02", "spine_03", "spine_04", "spine_05", "neck_01", "neck_02", "head"]
    .map(name => {
      const joint = actor.getObjectByName(name)!;
      return { joint, rest: joint.getWorldQuaternion(quat()) };
    });
  const twist = ["01", "02"].map(id => {
    const joint = actor.getObjectByName("lowerarm_twist_" + id + "_r")!;
    return { joint, rest: joint.quaternion.clone() };
  });
  const point = vec(), hip = vec(), world = quat(), change = quat();
  const inverseSocket = socket.quaternion.clone().invert(), clock = { value: 0 };
  const sword = makeSword(clock, false, true);
  hand.add(socket);
  socket.add(sword);
  const scale = .39 / socket.getWorldScale(point).x;
  // The original prop fills a close-up. Preserve the long cutting radius
  // but fit its braid to the diameter of Quinn's closed fingers.
  sword.scale.set(1, .66, .66).multiplyScalar(scale);
  sword.position.y = .43 * scale;
  sword.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    node.castShadow = node.receiveShadow = true;
    // Fit the long two-handed wrap to a single palm. The guard and edge
    // stay on their original path as the pommel passes the raised thigh.
    const { position, normal } = node.geometry.attributes;
    const collar = -.045, lengthRatio = .43;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      if (x >= collar) continue;
      position.setX(i, collar + (x - collar) * lengthRatio);
      point.fromBufferAttribute(normal, i);
      point.x /= lengthRatio;
      point.normalize();
      normal.setXYZ(i, point.x, point.y, point.z);
    }
  });
  for (const { b, q } of rig.fingers) {
    b.quaternion.copy(q);
    const other = leftHand.getObjectByName(b.name.replace(/_r$/, "_l"))!;
    other.quaternion.slerp(q, .33);
  }
  const bindRoll = 2 * Math.atan2(hand.quaternion.x, hand.quaternion.w);
  function setWorld(bone: T.Object3D) {
    bone.parent!.getWorldQuaternion(bone.quaternion).invert().multiply(world);
  }
  function pose(f: number, form: WaterForm = "flux") {
    const motion = formMotion[form];
    const [px, py, pz, hipYaw, chestYaw, gaze, lean, bank] = motion.body;
    const [heading, elevation, gripRoll, set, pronate, flex, edge] = motion.cut;
    const [reach, drop, out, curl] = motion.guard;
    const { glint } = motion;
    clock.value = glint(f);
    const yaw = hipYaw(f), chest = chestYaw(f), look = gaze(f);
    const bend = lean(f), roll = bank(f);
    for (let i = 0; i < spine.length; i++) {
      const { joint, rest } = spine[i];
      const w = Math.min(1, i / 5), neck = Math.max(0, (i - 5) / 3);
      const turn = yaw + (chest - yaw) * w + (look - chest) * neck;
      const tilt = bend * (.31 + .69 * w - .72 * neck) + neck * 3;
      world.setFromAxisAngle(Y, turn * deg)
        .multiply(change.setFromAxisAngle(X, tilt * deg))
        .multiply(change.setFromAxisAngle(Z, roll * (.2 + .8 * w - .72 * neck) * deg))
        .multiply(rest);
      setWorld(joint);
    }
    hip.set(px(f), py(f), pz(f));
    pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));
    const limit = Math.max(0, legs[0].target(f, motion), legs[1].target(f, motion));
    if (limit) {
      hip.y -= limit;
      pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));
    }
    legs[0].solve(f, motion);
    legs[1].solve(f, motion);

    // Solve from the moving edge back to the shoulder. Cancelling the
    // elbow and wrist rotations here keeps the blade on the authored arc
    // while the arm shortens through each recovery.
    const palm = gripRoll(f) * deg, wrist = set(f) * deg + .16, spin = pronate(f) * deg;
    elbow.quaternion.setFromAxisAngle(Z, flex(f) * deg);
    hand.quaternion.setFromAxisAngle(X, spin).multiply(change.setFromAxisAngle(Y, -wrist));
    world.setFromAxisAngle(Y, heading(f) * deg)
      .multiply(change.setFromAxisAngle(X, -elevation(f) * deg))
      .multiply(change.setFromAxisAngle(Z, palm))
      .multiply(change.setFromAxisAngle(X, Math.PI / 2))
      .multiply(inverseSocket)
      .multiply(change.copy(hand.quaternion).invert())
      .multiply(change.copy(elbow.quaternion).invert());
    setWorld(arm);
    sword.rotation.set(0, edge(f) * deg - palm, Math.PI / 2, "YXZ");
    for (let i = 0; i < twist.length; i++) {
      const { joint, rest } = twist[i];
      joint.quaternion.copy(rest).multiply(change.setFromAxisAngle(X, (spin - bindRoll) * (2 - i) / 3));
    }
    world.setFromAxisAngle(Y, (chest + reach(f) - 90) * deg)
      .multiply(change.setFromAxisAngle(Z, (180 - drop(f)) * deg))
      .multiply(change.setFromAxisAngle(X, out(f) * deg));
    setWorld(free);
    forearm.quaternion.setFromAxisAngle(Z, curl(f) * deg);
    leftHand.quaternion.setFromAxisAngle(X, .92 + .004 * curl(f));
    // Rotate the fully articulated body about its hip in flight. Solving the
    // grip and knees first leaves the blade and feet on the same wheel.
    if (motion.tumble) {
      pelvis.getWorldQuaternion(world).premultiply(change.setFromAxisAngle(Z, motion.tumble(f) * deg));
      setWorld(pelvis);
    }
    actor.updateMatrixWorld(true);
  }
  pose(0);
  return {
    actor,
    pose,
    sword,
    dispose() {
      socket.removeFromParent();
      sword.traverse(node => {
        if (!(node instanceof T.Mesh)) return;
        node.geometry.dispose();
        node.material.dispose();
      });
    },
  };
}
