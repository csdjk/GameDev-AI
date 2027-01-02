import * as T from "three";
import type { bindSwordRig } from "../../skills/instanced-grass/src/sword-rig";

// Monotone Hermite pose channels ease into holds without stopping at passing poses.
type Row = readonly [frame: number, ...pose: number[]];

export function curves(keys: readonly Row[]) {
  return keys[0].slice(1).map((_, j) => {
    const y = keys.map((k) => k[j + 1]);
    const dt = keys.slice(1).map((k, i) => k[0] - keys[i][0]);
    const slope = dt.map((h, i) => (y[i + 1] - y[i]) / h);
    const tangent = y.map((_, i) => {
      if (!i || i === y.length - 1) return 0;
      const a = slope[i - 1],
        b = slope[i];
      if (a * b <= 0) return 0;
      const u = 2 * dt[i] + dt[i - 1],
        v = dt[i] + 2 * dt[i - 1];
      return (u + v) / (u / a + v / b);
    });
    return (f: number) => {
      let i = 0;
      while (i < keys.length - 2 && keys[i + 1][0] < f) i++;
      const t = Math.min(1, Math.max(0, (f - keys[i][0]) / dt[i]));
      const s = 1 - t;
      return y[i] + (y[i + 1] - y[i]) * t * t * (3 - 2 * t) + s * t * dt[i] * (s * tangent[i] - t * tangent[i + 1]);
    };
  });
}

const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const vector = () => new T.Vector3(),
  rotation = () => new T.Quaternion();
const deg = Math.PI / 180;
type Curves = ReturnType<typeof curves>;

// Both mirrored chains flex around local +Z. The leg and arm on the same
// side, however, point along opposite local X axes in Quinn's bind pose.
export function chain(upper: T.Object3D, hinge: T.Object3D, end: T.Object3D) {
  const start = upper.getWorldPosition(vector()),
    mid = hinge.getWorldPosition(vector());
  const a = start.distanceTo(mid),
    b = mid.distanceTo(end.getWorldPosition(vector()));
  const sign = Math.sign(hinge.position.x);
  const axis = vector(),
    normal = vector(),
    aim = vector(),
    bend = vector();
  const matrix = new T.Matrix4(),
    world = rotation();
  function point(joint: T.Object3D, from: T.Vector3, to: T.Vector3) {
    aim.subVectors(to, from).normalize().multiplyScalar(sign);
    bend.crossVectors(normal, aim);
    world.setFromRotationMatrix(matrix.makeBasis(aim, bend, normal));
    joint.parent!.getWorldQuaternion(joint.quaternion).invert().multiply(world);
  }
  return {
    reach: a + b - 0.002,
    solve(target: T.Vector3, pole: T.Vector3) {
      upper.getWorldPosition(start);
      axis.subVectors(target, start);
      const dist = T.MathUtils.clamp(axis.length(), Math.abs(a - b) + 0.002, a + b - 0.002);
      axis.normalize();
      normal.crossVectors(pole, axis).normalize();
      const along = (a * a - b * b + dist * dist) / (2 * dist);
      mid.crossVectors(axis, normal).multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)));
      mid.addScaledVector(axis, along).add(start);
      // Clamp only the solved endpoint, never either bone length.
      target.copy(start).addScaledVector(axis, dist);
      point(upper, start, mid);
      point(hinge, mid, target);
    },
  };
}

function leg(
  hip: T.Object3D,
  knee: T.Object3D,
  foot: T.Object3D,
  toe: T.Object3D,
  keys: Curves,
  toeWeight?: (f: number, height: number) => number,
) {
  const ik = chain(hip, knee, foot);
  const bind = foot.getWorldQuaternion(rotation()),
    toes = toe.quaternion.clone();
  const delta = toe.getWorldPosition(vector()).sub(foot.getWorldPosition(vector()));
  const pitchAxis = X.clone().applyQuaternion(bind.clone().invert());
  const target = vector(),
    pole = vector(),
    origin = vector();
  const q = rotation(),
    e = new T.Euler();
  const [x, lift, z, yaw, pitch, roll, px, py, pz] = keys;
  return {
    prepare(f: number) {
      // Keep the ball on its pivot when rotating, including the raised heel.
      q.setFromEuler(e.set(pitch(f) * deg, yaw(f) * deg, roll(f) * deg, "YXZ"));
      target.copy(delta).applyQuaternion(q).negate();
      target.x += x(f);
      target.y += 0.0183 + lift(f);
      target.z += z(f);
      if (lift(f) > 0.12) return 0;
      hip.getWorldPosition(origin);
      const planar2 = (target.x - origin.x) ** 2 + (target.z - origin.z) ** 2;
      return origin.y - target.y - Math.sqrt(Math.max(0, ik.reach ** 2 - planar2));
    },
    solve(f: number) {
      ik.solve(target, pole.set(px(f), py(f), pz(f)));
      knee.getWorldQuaternion(foot.quaternion).invert().multiply(q).multiply(bind);
      const ground = toeWeight ? toeWeight(f, lift(f)) : 1 - T.MathUtils.smoothstep(lift(f), 0.005, 0.115);
      toe.quaternion.setFromAxisAngle(pitchAxis, -pitch(f) * deg * ground).multiply(toes);
    },
  };
}

export function arm(clavicle: T.Object3D, shoulder: T.Object3D, elbow: T.Object3D, hand: T.Object3D, keys: Curves) {
  const ik = chain(shoulder, elbow, hand);
  const target = vector(),
    pole = vector(),
    world = rotation(),
    move = rotation();
  const base = clavicle.quaternion.clone(),
    side = Math.sign(shoulder.position.x);
  const rollBind = 2 * Math.atan2(hand.quaternion.x, hand.quaternion.w);
  const twists = ["01", "02"].map((index) => {
    const node = elbow.getObjectByName("lowerarm_twist_" + index + (side > 0 ? "_r" : "_l"))!;
    return { node, neutral: node.quaternion.clone() };
  });
  const [x, y, z, roll, push, px, py, pz] = keys;
  return (f: number) => {
    clavicle.quaternion.copy(base);
    clavicle.getWorldQuaternion(world).premultiply(move.setFromAxisAngle(Y, side * push(f) * deg));
    clavicle.parent!.getWorldQuaternion(clavicle.quaternion).invert().multiply(world);
    shoulder.getWorldPosition(target);
    target.x += x(f);
    target.y += y(f);
    target.z += z(f);
    ik.solve(target, pole.set(px(f), py(f), pz(f)));
    const spin = roll(f) * deg;
    hand.quaternion.setFromAxisAngle(X, spin);
    for (let i = 0; i < twists.length; i++) {
      const { node, neutral } = twists[i];
      node.quaternion.copy(neutral).multiply(move.setFromAxisAngle(X, ((spin - rollBind) * (2 - i)) / 3));
    }
  };
}

export function stance(
  actor: T.Object3D,
  rig: ReturnType<typeof bindSwordRig>,
  torso: Curves,
  lead: Curves,
  rear: Curves,
  rearToe?: (frame: number, height: number) => number,
) {
  const { pelvis } = rig;
  const [l, r] = rig.legs;
  const leftFoot = leg(l.thigh, l.calf, l.foot, l.foot.getObjectByName("ball_l")!, lead);
  const rightFoot = leg(r.thigh, r.calf, r.foot, r.foot.getObjectByName("ball_r")!, rear, rearToe);
  const back = [
    "pelvis",
    "spine_01",
    "spine_02",
    "spine_03",
    "spine_04",
    "spine_05",
    "neck_01",
    "neck_02",
    "head",
  ].map((name) => {
    const joint = actor.getObjectByName(name)!;
    return { joint, base: joint.getWorldQuaternion(rotation()) };
  });
  const q = rotation(),
    turn = rotation(),
    roll = rotation(),
    origin = vector();
  const [x, y, z, hipYaw, ribs, gaze, lean, bank] = torso;
  const movePelvis = (f: number, drop: number) => {
    origin.set(x(f), y(f) - drop, z(f));
    pelvis.position.copy(pelvis.parent!.worldToLocal(origin));
  };
  return (f: number) => {
    const hips = hipYaw(f),
      chest = ribs(f),
      look = gaze(f),
      tilt = lean(f),
      side = bank(f);
    for (let i = 0; i < back.length; i++) {
      const { joint, base } = back[i];
      const spine = Math.min(i / 5, 1),
        neck = Math.max(0, (i - 5) / 3);
      const yaw = hips + (chest - hips) * spine + (look - chest) * neck;
      const bend = tilt * (0.36 + 0.64 * spine - 0.8 * neck) + 5 * neck;
      const sway = side * (0.32 + 0.68 * spine - 0.81 * neck);
      q.setFromAxisAngle(Z, sway * deg)
        .multiply(roll.setFromAxisAngle(X, bend * deg))
        .multiply(turn.setFromAxisAngle(Y, yaw * deg))
        .multiply(base);
      joint.parent!.getWorldQuaternion(joint.quaternion).invert().multiply(q);
    }
    movePelvis(f, 0);
    const drop = Math.max(0, leftFoot.prepare(f), rightFoot.prepare(f));
    if (drop > 0) movePelvis(f, drop);
    leftFoot.solve(f);
    rightFoot.solve(f);
  };
}
