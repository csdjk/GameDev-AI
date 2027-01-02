import * as T from "three";
import { bindDraw, type DrawPlan } from "../first-draw/driver";
import { fingertips } from "../first-draw/hands";
import { handle, throat } from "../first-draw/poses";
import { arcAt, radius } from "../first-draw/arc";
import { chain, curves } from "../quinn-motion";
import { body, stride, supportFoot } from "./advance";
import { place, leave, returnToMouth } from "./cut";
import { swordArm, sayaArm } from "./arms";

// The draw uses a supported grip. The reach rolls the handle diagonally
// across the fingers. Center, palm axis and finger curls travel together.
const diagonal = [
  [0.650605, 0.723684, 0.75379, -0.02, 0.04],
  [1.057086, 0.791289, 0.710434, 0.006755, -0.101157],
  [0.976696, 1.007881, 0.584458, -0.124766, -0.126312],
  [0.931775, 0.763306, 0.161158, -0.238795, -0.315278],
  [0.088459, 0.309963, 0.517621, 0.122504, 0.243925],
];
const [close] = curves([
  [0, 0.16],
  [5, 0.25],
  [10, 0.97],
  [12, 1],
  [151, 1],
  [156, 0.4],
  [161, 0.08],
  [180, 0.15],
]);
const [edge] = curves([
  [leave, 155],
  [42, 158],
  [49, 160],
  [83, 160],
  [98, 150],
  [114, 93],
  [returnToMouth, 84],
]);
const rad = Math.PI / 180,
  X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const vec = () => new T.Vector3(),
  quat = () => new T.Quaternion();
const slantCenter = new T.Vector3(0.07886872, -0.04679135, 0.00193144);

function arm(
  upper: T.Object3D,
  elbow: T.Object3D,
  hand: T.Object3D,
  prop: T.Object3D,
  keys: typeof body,
  right: boolean,
) {
  const clavicle = upper.parent!,
    c0 = clavicle.quaternion.clone(),
    u0 = upper.quaternion.clone();
  const base = right
    ? new T.Vector3(0.076837807, -0.041054292, 0.000227298)
    : new T.Vector3(-0.079685255, 0.048232476, -0.001015352);
  const tangent = X.clone().applyAxisAngle(Z, right ? 0 : throat / radius);
  const grip = right ? new T.Vector3(-handle, 0, 0) : arcAt(throat, vec());
  const palm = new T.Object3D();
  palm.name = right ? "right-palm" : "left-palm";
  hand.add(palm);
  const fingers = fingertips(hand, right, right ? diagonal : undefined);
  const scale = hand.getWorldScale(vec()).x;
  const ik = chain(upper, elbow, hand);
  const [yaw, lift, sy, sz, roll, bend, turn, flex, dev, tilt] = keys;
  const bindWrist = hand.quaternion.clone();
  const zero = 2 * Math.atan2(bindWrist.x, bindWrist.w);
  const axis = vec(),
    p = vec(),
    pole = vec(),
    delta = vec(),
    target = vec(),
    n = vec();
  const w = quat(),
    q = quat(),
    r = quat(),
    c = quat(),
    turnQ = quat(),
    freeBlade = quat();
  const wrist = new T.Euler(0, 0, 0, "XYZ");
  function skinRoll(bone: T.Object3D, prefix: string, weights: number[]) {
    const twists = weights.map((weight, i) => {
      const node = bone.getObjectByName(prefix + "_twist_0" + (i + 1) + (right ? "_r" : "_l"))!;
      return { node, bind: node.quaternion.clone(), weight };
    });
    return (angle: number) => {
      for (const { node, bind, weight } of twists) node.quaternion.setFromAxisAngle(X, weight * angle).multiply(bind);
    };
  }
  // The proximal twist on the humerus is 01, but on the forearm it's 02.
  const sleeve = skinRoll(upper, "upperarm", [-2 / 3, -1 / 3]);
  const forearm = skinRoll(elbow, "lowerarm", [2 / 3, 1 / 3]);
  function twistAngle(a: T.Quaternion) {
    const t = 2 * Math.atan2(a.x, a.w);
    return Math.atan2(Math.sin(t), Math.cos(t));
  }
  return (f: number) => {
    const ratio = right ? T.MathUtils.clamp(tilt(f), 0, 1) : 0;
    const rake = T.MathUtils.lerp(0.27, 40 * rad, ratio);
    palm.position.copy(base).lerp(slantCenter, ratio);
    clavicle.parent!.getWorldQuaternion(c);
    const turnClavicle = turnQ.setFromAxisAngle(Y, yaw(f) * rad);
    clavicle.quaternion
      .copy(c)
      .invert()
      .multiply(turnClavicle)
      .multiply(c)
      .multiply(c0)
      .multiply(q.setFromAxisAngle(Y, -lift(f) * rad));
    axis.set(0, sy(f), sz(f));
    const length = axis.length();
    upper.quaternion
      .copy(u0)
      .multiply(q.setFromAxisAngle(axis.normalize(), length * rad))
      .multiply(r.setFromAxisAngle(X, roll(f) * rad));
    elbow.quaternion.setFromAxisAngle(Z, bend(f) * rad);
    hand.quaternion.setFromEuler(wrist.set(zero + turn(f) * rad, flex(f) * rad, dev(f) * rad));

    const free = right && f > leave && f < returnToMouth;
    const align = free
      ? Math.max(
          1 - T.MathUtils.smoothstep(f, leave, leave + 0.28),
          T.MathUtils.smoothstep(f, returnToMouth - 0.25, returnToMouth),
        )
      : 1;
    if (align > 0) {
      // In the sheath the two props share a rail. Only project the small residual
      // onto the grip, retaining the authored elbow plane and wrist orientation.
      const contact = right ? T.MathUtils.smoothstep(f, 3, 9) * (1 - T.MathUtils.smoothstep(f, 155, 162)) : 1;
      const weight = align * contact;
      if (weight > 0) {
        hand.getWorldQuaternion(w);
        axis.set(Math.sin(rake), 0, -Math.cos(rake)).applyQuaternion(w);
        p.copy(tangent).applyQuaternion(prop.quaternion);
        q.setFromUnitVectors(axis, p);
        w.premultiply(r.identity().slerp(q, weight));
        target
          .copy(grip)
          .applyQuaternion(prop.quaternion)
          .add(prop.position)
          .sub(delta.copy(palm.position).applyQuaternion(w).multiplyScalar(scale));
        hand.getWorldPosition(p).lerp(target, weight);
        target.copy(p);
        n.copy(Z).applyQuaternion(upper.getWorldQuaternion(q));
        pole.subVectors(target, upper.getWorldPosition(p)).cross(n);
        ik.solve(target, pole);
        elbow.getWorldQuaternion(hand.quaternion).invert().multiply(w);
      }
    }
    if (free) {
      // Out of the sheath, let the palm carry the weapon. Only the short
      // handoff at either end shares the scabbard tangent and edge roll.
      hand.getWorldQuaternion(freeBlade);
      freeBlade
        .multiply(q.setFromAxisAngle(Y, Math.PI / 2 - rake))
        .multiply(r.setFromAxisAngle(X, Math.PI / 2 + edge(f) * rad));
      if (align > 0) {
        // Match only edge roll. Both rotations must keep the same grip axis.
        const from = axis.copy(X).applyQuaternion(prop.quaternion);
        const to = p.copy(X).applyQuaternion(freeBlade);
        q.setFromUnitVectors(from, to).multiply(prop.quaternion);
        freeBlade.slerp(q, align);
      }
      prop.quaternion.copy(freeBlade);
      palm.getWorldPosition(prop.position).addScaledVector(axis.copy(X).applyQuaternion(prop.quaternion), handle);
    }
    sleeve(twistAngle(q.copy(u0).invert().multiply(upper.quaternion)));
    forearm(twistAngle(q.copy(hand.quaternion).multiply(r.setFromAxisAngle(X, -zero))));
    fingers(undefined, right ? close(f) : 1, ratio);
  };
}
const plan: DrawPlan = {
  body,
  stride,
  supportFoot,
  place,
  bindArms(rig, sword, saya) {
    const a = arm(rig.arm, rig.elbow, rig.hand, sword, swordArm, true);
    const b = arm(rig.left, rig.forearm, rig.leftHand, saya, sayaArm, false);
    return (f) => {
      a(f);
      b(f);
    };
  },
};
export const bindFrostDraw = (actor: T.Object3D) => bindDraw(actor, plan);
