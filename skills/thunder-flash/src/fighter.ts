import * as T from "three";
import { bindSwordRig } from "../../instanced-grass/src/sword-rig";
import { BLADE, GRIP, makeKatana, spineY } from "./katana";
import { actionFrame, cut, draw, frontFoot, glint, rearFoot, saya, trunk } from "./pose";

const vec = () => new T.Vector3(),
  quat = () => new T.Quaternion();
const Z = new T.Vector3(0, 0, 1),
  X = new T.Vector3(1, 0, 0);
const rad = Math.PI / 180;
type Joint = T.Object3D;
type Rig = ReturnType<typeof bindSwordRig>;

function orient(bone: Joint, world: T.Quaternion) {
  bone.parent!.getWorldQuaternion(bone.quaternion).invert().multiply(world);
}

// Quinn's matching bone axes point in opposite directions on the two sides.
// Project the bend pole into the plane perpendicular to the requested reach.
function chain(a: Joint, b: Joint, c: Joint, sign: number) {
  const start = a.getWorldPosition(vec()),
    middle = b.getWorldPosition(vec()),
    end = c.getWorldPosition(vec());
  const upper = start.distanceTo(middle),
    lower = middle.distanceTo(end);
  const reach = upper + lower - 0.002;
  const axis = vec(),
    n = vec(),
    along = vec(),
    side = vec(),
    basis = new T.Matrix4(),
    q = quat();
  function aim(bone: Joint, from: T.Vector3, to: T.Vector3) {
    along.subVectors(to, from).normalize().multiplyScalar(sign);
    side.crossVectors(n, along);
    orient(bone, q.setFromRotationMatrix(basis.makeBasis(along, side, n)));
  }
  return {
    start,
    middle,
    end,
    reach,
    n,
    locate() {
      a.getWorldPosition(start);
    },
    solve(goal: T.Vector3, pole: T.Vector3) {
      axis.subVectors(goal, start);
      const d = T.MathUtils.clamp(axis.length(), Math.abs(upper - lower) + 0.001, reach);
      axis.normalize();
      n.crossVectors(pole, axis).normalize();
      const h = (upper ** 2 - lower ** 2 + d ** 2) / (2 * d);
      middle
        .crossVectors(axis, n)
        .setLength(Math.sqrt(Math.max(0, upper ** 2 - h * h)))
        .addScaledVector(axis, h)
        .add(start);
      end.copy(start).addScaledVector(axis, d);
    },
    apply() {
      aim(a, start, middle);
      aim(b, middle, end);
    },
  };
}

function plant({ thigh, calf, foot }: Rig["legs"][number], sign: number, track: typeof frontFoot) {
  const leg = chain(thigh, calf, foot, sign);
  const toe = foot.getObjectByName(sign > 0 ? "ball_l" : "ball_r")!;
  const rest = foot.getWorldQuaternion(quat()),
    toeRest = toe.quaternion.clone();
  const toeAxis = X.clone().applyQuaternion(rest.clone().invert());
  const sole = toe.getWorldPosition(vec()).sub(leg.end);
  const yaw = quat(),
    roll = quat(),
    ankle = vec(),
    pole = vec(),
    q = quat();
  const [x, y, z, heading, lift] = track;
  return {
    limit(f: number, passZ: number) {
      yaw.setFromAxisAngle(T.Object3D.DEFAULT_UP, heading(f) * rad);
      roll.setFromAxisAngle(X, lift(f) * rad);
      ankle.set(x(f), 0.016 + y(f), z(f) + passZ).sub(pole.copy(sole).applyQuaternion(roll).applyQuaternion(yaw));
      leg.locate();
      const dx = ankle.x - leg.start.x,
        dz = ankle.z - leg.start.z;
      return leg.start.y - ankle.y - Math.sqrt(Math.max(0, leg.reach ** 2 - dx * dx - dz * dz));
    },
    solve(f: number) {
      leg.locate();
      leg.solve(ankle, pole.set(0.4 * sign, 0, 1).applyQuaternion(yaw));
      leg.apply();
      orient(foot, q.copy(yaw).multiply(roll).multiply(rest));
      const planted = 1 - T.MathUtils.smoothstep(y(f), 0.012, 0.18);
      toe.quaternion.setFromAxisAngle(toeAxis, -lift(f) * rad * planted).multiply(toeRest);
    },
  };
}

function grip(rig: Rig, sign: number) {
  const right = sign === 1;
  const hand = right ? rig.hand : rig.leftHand;
  const arm = chain(right ? rig.arm : rig.left, right ? rig.elbow : rig.forearm, hand, sign);
  const palm = rig.socket.position.clone().multiplyScalar(sign * hand.getWorldScale(vec()).x);
  const wrist = vec(),
    u = vec(),
    cross = vec();
  const mat = new T.Matrix4(),
    q = quat(),
    twist = quat(),
    rest = hand.quaternion.clone().invert();
  const forearm = hand.parent!;
  const twists = ["01", "02"].map(id => {
    const joint = forearm.getObjectByName("lowerarm_twist_" + id + (right ? "_r" : "_l"))!;
    return { joint, rest: joint.quaternion.clone() };
  });
  const neutral = new T.Vector3(0, 1, 0).applyQuaternion(rig.socket.quaternion).applyQuaternion(hand.quaternion);
  const offset = quat(),
    handRest = hand.quaternion.clone();
  const pole = right ? vec().set(0.17, -1, -0.83) : vec().set(0.68, 0.04, 1);
  return (center: T.Vector3, direction: T.Vector3, f: number) => {
    if (right) {
      const reach = T.MathUtils.smoothstep(f, 57.2, 59.2) * (1 - T.MathUtils.smoothstep(f, 96, 104));
      const roll = T.MathUtils.smoothstep(f, 77, 85) * (1 - T.MathUtils.smoothstep(f, 90, 94));
      pole.set(
        -1.38 + 1.55 * reach - 1.1 * roll,
        -1.23 + 0.23 * reach + 0.66 * roll,
        0.14 - 0.97 * reach - 0.65 * roll,
      );
    }
    arm.locate();
    wrist.copy(center);
    // The wrist is offset from the grip centre. Resolve that offset while
    // keeping the palm aligned with the handle and the elbow on its pole.
    for (let i = 0; i < 8; ++i) {
      arm.solve(wrist, pole);
      u.subVectors(arm.end, arm.middle).multiplyScalar(sign);
      u.normalize();
      cross.crossVectors(arm.n, u);
      q.setFromRotationMatrix(mat.makeBasis(u, cross, arm.n));
      offset.setFromUnitVectors(cross.copy(neutral).applyQuaternion(q), direction);
      q.multiply(handRest).premultiply(offset);
      wrist.copy(center).sub(cross.copy(palm).applyQuaternion(q));
    }
    arm.solve(wrist, pole);
    arm.apply();
    orient(hand, q);
    twist.copy(hand.quaternion).multiply(rest);
    const angle = 2 * Math.atan2(twist.x * Math.sign(twist.w), Math.abs(twist.w));
    for (let i = 0; i < twists.length; ++i) {
      const t = twists[i];
      t.joint.quaternion.setFromAxisAngle(X, (angle * (2 - i)) / 3).multiply(t.rest);
    }
  };
}

export function swordForm(actor: T.Object3D) {
  const root = new T.Group();
  const clock = { value: 0 },
    steel = makeKatana(clock);
  const { blade, sheath } = steel;
  root.add(actor, blade, sheath);
  root.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const { pelvis, leftHand } = rig;
  for (const { b, q } of rig.fingers) {
    b.quaternion.copy(q);
    leftHand.getObjectByName(b.name.replace(/_r$/, "_l"))!.quaternion.copy(q);
  }
  const lead = plant(rig.legs[1], -1, frontFoot);
  const rear = plant(rig.legs[0], 1, rearFoot);
  const drawHand = grip(rig, 1),
    holdHand = grip(rig, -1);
  const spine = [
    "pelvis",
    "spine_01",
    "spine_02",
    "spine_03",
    "spine_04",
    "spine_05",
    "neck_01",
    "neck_02",
    "head",
  ].map(name => {
    const joint = actor.getObjectByName(name)!;
    return { joint, rest: joint.getWorldQuaternion(quat()) };
  });
  const weights = [0.38, 0.68, 0.83, 0.96, 1, 1, 0.82, 0.42, 0];
  const point = vec(),
    direction = vec(),
    hip = vec(),
    center = vec();
  const [px, py, pz, facing, chest, lean, look, tilt] = trunk;
  const [mx, my, mz, sy, sp, sr] = saya;
  const [gx, gy, gz, by, bp, br] = cut;
  const q = quat(),
    turn = quat(),
    euler = new T.Euler();

  function pose(frame: number) {
    const f = actionFrame(frame);
    clock.value = glint(f);
    const pelvisYaw = facing(f),
      twist = chest(f) - pelvisYaw;
    const dip = lean(f),
      pitch = look(f),
      bank = tilt(f);
    for (let i = 0; i < spine.length; ++i) {
      const { joint, rest } = spine[i];
      const neck = Math.max(0, (i - 5) / 3);
      const yaw = T.MathUtils.lerp(pelvisYaw + Math.min(i / 5, 1) * twist, -83, neck);
      q.setFromEuler(
        euler.set(0, yaw * rad, (dip * weights[i] + (i > 5 ? pitch * (1 - weights[i]) : 0)) * rad, "ZYX"),
      );
      q.multiply(turn.setFromAxisAngle(X, -bank * rad * weights[i])).multiply(rest);
      orient(joint, q);
    }
    // Clear the stationary target on the near side while airborne. Move the
    // whole stance together, leaving the draw, contact and foot plants fixed.
    const passZ = T.MathUtils.smoothstep(f, 60, 61.3) * (1 - T.MathUtils.smoothstep(f, 62, 64.9));
    hip.set(px(f), py(f), pz(f) + passZ);
    pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));
    const lower = Math.max(0, lead.limit(f, passZ), rear.limit(f, passZ));
    hip.y -= lower;
    if (lower) pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));
    lead.solve(f);
    rear.solve(f);

    sheath.position.set(mx(f), my(f), mz(f)).add(hip);
    sheath.quaternion.setFromEuler(euler.set(sr(f) * rad, sy(f) * rad, sp(f) * rad, "YZX"));
    direction.copy(X).applyQuaternion(sheath.quaternion);
    holdHand(center.copy(sheath.position).addScaledVector(direction, 0.104), direction, f);

    // Keep the curved blade passing through the mouth until it clears.
    // The free swing blends out before the tip starts sliding back in.
    const d = draw(f);
    blade.quaternion.copy(sheath.quaternion).multiply(turn.setFromAxisAngle(Z, -0.08155 * d));
    blade.position
      .copy(sheath.position)
      .sub(point.set(BLADE * d, spineY(d), 0).applyQuaternion(blade.quaternion));
    const free = T.MathUtils.smoothstep(f, 59.4, 60) * (1 - T.MathUtils.smoothstep(f, 96, 98));
    if (free > 0) {
      q.setFromEuler(euler.set(br(f) * rad, by(f) * rad, bp(f) * rad, "YZX"));
      blade.quaternion.slerp(q, free);
      point.copy(X).applyQuaternion(q);
      blade.position.lerp(center.set(gx(f), gy(f), gz(f)).add(hip).addScaledVector(point, GRIP), free);
    }
    direction.copy(X).applyQuaternion(blade.quaternion);
    drawHand(center.copy(blade.position).addScaledVector(direction, -GRIP), direction, f);
    root.updateMatrixWorld(true);
  }
  return { root, blade, sheath, hip, pose, dispose: steel.dispose };
}
