import * as T from "three";
import { curve } from "../../perfect-parry/src/striker";
import { bindSwordRig } from "../../instanced-grass/src/sword-rig";
import { actionTime, body, cut, off, step, smooth, bell, radians as deg } from "./score";

const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
export const BLADE_LENGTH = 1.82;
const vec = () => new T.Vector3(),
  rot = () => new T.Quaternion();

function limb(thigh: T.Object3D, calf: T.Object3D, foot: T.Object3D, side: number) {
  const ball = foot.getObjectByName(side === 1 ? "ball_l" : "ball_r")!;
  const joint = thigh.getWorldPosition(vec());
  const knee = calf.getWorldPosition(vec());
  const ankle = foot.getWorldPosition(vec());
  const upper = knee.distanceTo(joint),
    lower = ankle.distanceTo(knee);
  const bind = foot.getWorldQuaternion(rot());
  const origin = ball.getWorldPosition(vec()).sub(ankle);
  const restToe = ball.quaternion.clone();
  const forward = vec(),
    axis = vec(),
    lateral = vec(),
    bend = vec();
  const basis = new T.Matrix4(),
    q = rot(),
    inv = rot(),
    pitch = rot(),
    turn = rot();
  // Express the two bones in the bend plane, retaining the mirrored bind axes.
  function orient(bone: T.Object3D) {
    axis.normalize().multiplyScalar(side);
    bend.crossVectors(lateral, axis).normalize();
    q.setFromRotationMatrix(basis.makeBasis(axis, bend, lateral));
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(inv).invert()).multiply(q);
  }
  return {
    place(x: number, y: number, z: number, heading: number, lift: number) {
      turn.setFromAxisAngle(Y, heading * deg);
      pitch.setFromAxisAngle(X, lift * deg);
      ankle.copy(origin).applyQuaternion(pitch).applyQuaternion(turn).negate();
      ankle.x += x;
      ankle.y += 0.0166 + y;
      ankle.z += z;
      forward.set(side * 0.14, 0, 1).applyQuaternion(turn);
    },
    limit() {
      thigh.getWorldPosition(joint);
      const horizontal = (joint.x - ankle.x) ** 2 + (joint.z - ankle.z) ** 2;
      return joint.y - ankle.y - Math.sqrt(Math.max(0, (upper + lower - 0.005) ** 2 - horizontal));
    },
    solve(grounded: number) {
      thigh.getWorldPosition(joint);
      axis.subVectors(ankle, joint);
      const dist = T.MathUtils.clamp(axis.length(), Math.abs(upper - lower) + 0.003, upper + lower - 0.002);
      axis.normalize();
      lateral.crossVectors(forward, axis).normalize();
      const along = (dist * dist + upper * upper - lower * lower) / (2 * dist);
      knee
        .crossVectors(axis, lateral)
        .setLength(Math.sqrt(Math.max(0, upper * upper - along * along)))
        .addScaledVector(axis, along)
        .add(joint);
      axis.subVectors(knee, joint);
      orient(thigh);
      axis.subVectors(ankle, knee);
      orient(calf);
      foot.quaternion
        .copy(calf.getWorldQuaternion(inv).invert())
        .multiply(turn)
        .multiply(pitch)
        .multiply(bind);
      // Keep the ball flat while the heel rises. In flight the toe can point.
      ball.quaternion
        .copy(restToe)
        .premultiply(
          q.identity().slerp(pitch, grounded).invert().premultiply(inv.copy(bind).invert()).multiply(bind),
        );
    },
  };
}

// Quinn LOD2 holds the slimmer wrap diagonally, from the heel of the
// palm through the web of the thumb. The cut angles describe the blade.
const gripRake = 0.48;
function fitHilt(hand: T.Object3D, socket: T.Object3D) {
  socket.quaternion.setFromEuler(new T.Euler(-Math.PI / 2, -gripRake, 0, "YXZ"));
  socket.position.set(0.07921, -0.035, -0.00019);
  socket.translateY(-0.017 / hand.getWorldScale(vec()).x);
  // Uncup the heel slightly so it supports the wrap even when the little finger opens.
  hand.getObjectByName("pinky_metacarpal_r")!.rotateX(-0.076);
}

// Joint flexions, then knuckle roll and splay. Quinn's hands have mirrored
// bone offsets, but use the same local rotation axes on both sides.
const digits = ["index", "middle", "ring", "pinky", "thumb"];
const firm = [
  [0.98665, 1.17256, 0.98905, 0.31657, -0.06209],
  [1.20393, 1.26358, 0.83226, 0.15714, -0.15159],
  [1.09785, 1.38796, 0.75063, 0.04497, -0.23606],
  [1.02293, 0.87078, 0.70401, -0.10755, -0.40026],
  [0.47711, 0.11995, 0.32101, -0.15515, 0.34324],
];
const loose = [
  [0.94222, 1.24142, 0.7378, 0.30206, 0.07175],
  [1.2375, 1.24037, 0.89991, 0.07799, -0.05592],
  [1.13463, 1.37463, 0.77282, -0.05805, -0.12568],
  [1.24087, 0.55293, 0.39514, -0.2651, -0.38709],
  [0.35801, 0.2088, 0.22219, -0.05306, 0.32893],
];
// Extend the two leading fingers as a pair. The thumb rests on the
// folded ring finger, even as the fingertips soften on the recovery.
const swordFingers = [
  [0.05752, 0.03035, 0.00985, 0.12167, -0.16747],
  [0.16191, -0.0035, -0.01113, 0.03979, 0.02302],
  [1.44515, 1.59976, 0.96161, -0.05817, -0.06879],
  [1.30916, 1.47999, 0.89, -0.23196, -0.30682],
  [0.83976, 0.46749, 0.75567, -0.08724, 0.46125],
];
const softFingers = [
  [0.10664, 0.04428, 0.01826, 0.12816, -0.15921],
  [0.20307, 0.01324, -0.0027, 0.03658, 0.01519],
  [1.38545, 1.59377, 0.9598, -0.05888, -0.07772],
  [1.26619, 1.47999, 0.89, -0.23418, -0.30212],
  [0.79008, 0.48332, 0.75438, -0.10125, 0.47196],
];
// Straighten just the two leading fingers for the turn and the low reach.
const pointFingers = [
  [0.00881, 0.04214, 0.00622, 0.10618, -0.11919],
  [0.13578, -0.01218, -0.0165, 0.03618, 0.08259],
];
function fingers(hand: T.Object3D, side: string, a: number[][], b: number[][], pointing?: number[][]) {
  const thumb = new T.Quaternion(-0.581, 0.323, 0.057, 0.745).normalize();
  const joints = digits.flatMap((name, i) =>
    [0, 1, 2].map((j) => {
      const bone = hand.getObjectByName(name + "_0" + (j + 1) + "_" + side)!;
      function bend(row: number[]) {
        const q = rot().setFromEuler(new T.Euler(j ? 0 : row[3], j ? 0 : row[4], -row[j], "ZXY"));
        if (name === "thumb" && j === 0) q.premultiply(thumb);
        return q;
      }
      const line = pointing?.[i];
      return { bone, start: bend(a[i]), end: bend(b[i]), point: line && bend(line) };
    }),
  );
  return (u: number, reach = 0) => {
    for (const { bone, start, end, point } of joints) {
      bone.quaternion.slerpQuaternions(start, end, u);
      if (point && reach) bone.quaternion.slerp(point, reach);
    }
  };
}

// Keep the middle and ring fingers on the wrap. Re-seat the edge between
// cuts, closing the thumb and the outer fingers as the arm accelerates.
// prettier-ignore
const pressure = curve([
  [0,.14],[2.5,.28],[5.9,.86],[8.4,1],[10.1,.93],[13.2,.02],
  [15.8,.28],[17.2,.46],[18.5,1],[21,.96],[25,.14],[31,.32],
  [35,.06],[38,.44],[38.8,.59],[40,1],[43,.59],[46,.04],[49,.18],
  [51,.4],[51.9,.82],[52.55,1],[55,.99],[62,.7],[75,.42],[87,.05],[102,.21],[116,.08],[126,.14],
]);
// Signed rolls around the long axis, fitted to the transverse velocity
// of the cutting edge. Hold the last angle while the point is planted.
// prettier-ignore
const edge = curve([
  [0,-18],[2.32,0],[3.7,0],[5.1,14],[6.4,7],[7.55,7],[8.58,-13],[9.5,-13],[11,-3],
  [13.7,15],[15.7,25],[16.6,17],[17.3,-13],[18,-33],[20,-35],[21,-33],[22.5,-39],[28,0],
  [32,0],[36,11],[37.3,7],[37.7,4],[38.82,37],[39.53,20],[40.7,6],[43,13],[46,0],
  [48,0],[50,6],[51,18],[51.92,39],[52.25,40],[52.75,49],[56,45],[69,43],[82,30],[95,0],[106,-8],[111,-8],[121,-29],[123,-29],[126,-18],
]);
// The palm follows the edge within reach. The round grip rolls between
// the fingers for the balance of the turn, without sliding axially.
// prettier-ignore
const palm = curve([
  [0,5],[1.8,0],[4,0],[5.4,8],[7.5,4],[8.6,-5],[10,-6],[12,4],[14.7,15],[16.6,4],
  [17.5,-5],[18.3,-3],[20,-3],[23,-11],[27,0],[35,6],[37.7,0],[39.5,4],[41.6,8],[45,0],
  [48,-5],[50,-13],[51,-10.5],[51.5,-5.5],[52,1],[52.8,5],[56,8],[69,8],[83,4],[96,0],[111,0],[117,5],[121,9],[123,9],[126,5],
]);

export function choreography(actor: T.Group) {
  actor.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const { pelvis, hand, arm, elbow, left, forearm, leftHand, socket } = rig;
  hand.add(socket);
  const blade = new T.Group();
  blade.name = "Crimson";
  // The imported skeleton carries the source-to-preview scale.
  blade.scale.setScalar(1 / socket.getWorldScale(vec()).x);
  socket.add(blade);
  const grip = vec(),
    tip = vec();
  const find = (name: string) => actor.getObjectByName(name)!;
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
  ].map((name) => {
    const b = find(name);
    return { b, rest: b.getWorldQuaternion(rot()) };
  });
  const legs = rig.legs.map(({ thigh, calf, foot }, index) => limb(thigh, calf, foot, index === 0 ? 1 : -1));
  function distributeTwist(wrist: T.Object3D, side: string) {
    const inv = wrist.quaternion.clone().invert();
    const twists = ["01", "02"].map((index) => {
      const b = find("lowerarm_twist_" + index + "_" + side);
      return { b, rest: b.quaternion.clone() };
    });
    return () => {
      const relative = temp.copy(wrist.quaternion).multiply(inv);
      const twist = 2 * Math.atan2(relative.x, relative.w);
      twists.forEach(({ b, rest }, i) =>
        b.quaternion.copy(rest).multiply(temp.setFromAxisAngle(X, (twist * (2 - i)) / 3)),
      );
    };
  }
  const twistRight = distributeTwist(hand, "r");
  const twistLeft = distributeTwist(leftHand, "l");
  const squeeze = fingers(hand, "r", loose, firm);
  const gesture = fingers(leftHand, "l", swordFingers, softFingers, pointFingers);
  const pos = vec(),
    free = vec(),
    hip = vec(),
    point = vec();
  const orient = rot(),
    temp = rot(),
    parent = rot();
  function setWorld(b: T.Object3D, q: T.Quaternion) {
    b.quaternion.copy(b.parent!.getWorldQuaternion(parent).invert()).multiply(q);
  }
  function torso(f: number) {
    const yaw = body.yaw(f),
      shoulder = body.chest(f),
      look = body.look(f);
    const pitch = body.lean(f),
      bank = body.bank(f);
    // Keep the gaze level with the sword fingers during the low lunge.
    const sight = 7 * smooth(116, 121, f) * (1 - smooth(123, 126, f));
    for (let i = 0; i < spine.length; i++) {
      const { b, rest } = spine[i];
      const w = i / 5,
        neck = Math.max(0, (i - 5) / 3);
      const azimuth = i <= 5 ? T.MathUtils.lerp(yaw, shoulder, w) : T.MathUtils.lerp(shoulder, look, neck);
      const bend =
        i <= 5
          ? pitch * (0.27 + 0.73 * w)
          : T.MathUtils.lerp(pitch, 5 + 0.26 * pitch - sight - 14 * bell(f - 46, 4), neck);
      orient
        .setFromAxisAngle(Y, azimuth * deg)
        .multiply(temp.setFromAxisAngle(X, bend * deg))
        .multiply(temp.setFromAxisAngle(Z, bank * (i <= 5 ? 0.17 + 0.83 * w : 1 - 0.72 * neck) * deg))
        .multiply(rest);
      setWorld(b, orient);
    }
  }

  function feet(f: number) {
    const one = smooth(1.65, 10, f);
    const two = smooth(13.65, 23.9, f);
    const theta = 2 * Math.PI * (one - two);
    const aroundL = Math.sin(Math.PI * one),
      aroundR = Math.sin(Math.PI * two);
    const air = smooth(38.1, 52.15, f),
      jump = T.MathUtils.clamp((f - 38.1) / 14.05, 0, 1);
    const rise = 1.39 * 4 * jump * (1 - jump);
    const tuck = Math.sin(Math.PI * air);
    const lunge = air - smooth(80, 91, f),
      slide = air - smooth(92, 101.5, f);
    const forwardStep = 0.15 * smooth(34, 47, f);
    const leftX = 0.405,
      leftZ = -0.17,
      rightX = -0.349,
      rightZ = 0.451;
    const spaceX = leftX - rightX,
      spaceZ = leftZ - rightZ;
    const liftLeft = 0.12 * Math.sin(Math.PI * smooth(80, 91, f));
    const liftRight = 0.085 * Math.sin(Math.PI * smooth(92, 101.5, f));
    const tilt = 11 * aroundL + 13 * aroundR;
    const l = point.set(spaceX, 0, spaceZ).applyAxisAngle(Y, theta);
    if (f < 12) {
      const shrink = 1 - 0.42 * aroundL;
      free.set(rightX + l.x * shrink, 0, rightZ + l.z * shrink);
      pos.set(rightX, 0, rightZ);
    } else {
      const shrink = 1 - 0.44 * aroundR;
      pos.set(leftX - l.x * shrink, 0, leftZ - l.z * shrink);
      free.set(leftX, 0, leftZ);
    }
    hip.lerpVectors(pos, free, 0.5);
    hip.y = 1.305 - body.drop(f) + rise;
    point.set(body.shift(f), 0, body.drive(f)).applyAxisAngle(Y, theta);
    hip.add(point);
    hip.z += forwardStep * (1 - smooth(77, 99, f));
    hip.x -= 0.045 * lunge;
    pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));

    legs[0].place(
      free.x + step.x(f) + 0.153 * lunge + 0.085 * tuck,
      rise + 0.265 * aroundL + liftLeft + step.up(f) + 0.294 * tuck,
      free.z + step.z(f) - 0.273 * lunge - 0.289 * tuck,
      theta / deg + step.turn(f) + 22 * lunge - 56 * tuck,
      tilt + step.heel(f) + 49 * tuck + 14 * lunge,
    );
    legs[1].place(
      pos.x - 0.111 * slide - 0.18 * tuck,
      rise + 0.218 * aroundR + liftRight + 0.64 * tuck,
      pos.z + 0.31 * slide - 0.058 * tuck,
      theta / deg + step.pivot(f) - 20 * slide,
      tilt + step.rock(f) + 43 * tuck,
    );
    // Limit pelvis height with the supporting ankle(s) before solving either knee.
    const adjustment = Math.max(
      0,
      aroundL > 0.001 ? 0 : legs[0].limit(),
      aroundR > 0.001 ? 0 : legs[1].limit(),
    );
    if (adjustment > 0) {
      // Extend the lead leg towards the plant over the whole descent.
      // Slamming the hip down only on the last airborne sample pops the knee.
      const support = 1 - smooth(38.1, 40.6, f) + smooth(45.2, 52.1, f);
      hip.y -= adjustment * support;
      pelvis.position.copy(pelvis.parent!.worldToLocal(point.copy(hip)));
    }
    legs[0].solve(1 - smooth(0.01, 0.2, rise + aroundL));
    legs[1].solve(1 - smooth(0.01, 0.2, rise + aroundR));
  }
  blade.updateMatrix();
  const tipInHand = new T.Vector3(0, BLADE_LENGTH, 0).applyMatrix4(blade.matrix);
  socket.updateMatrix();
  tipInHand.applyMatrix4(socket.matrix).multiplyScalar(hand.getWorldScale(vec()).x);
  // While the knees and shoulder compress, keep the point planted on
  // the same chip of stone. Solve the reach by flexing the wrist locally,
  // then rotate the shoulder onto the line to the target.
  const mark = new T.Vector3(-2.07, 0.018, 1.95);
  const from = vec(),
    target = vec(),
    base = vec(),
    distal = vec(),
    handSpace = rot();
  function plant(weight: number) {
    arm.getWorldPosition(base);
    target.subVectors(mark, base);
    hand.getWorldPosition(from).sub(base);
    hand.getWorldQuaternion(handSpace);
    target.lerp(distal.copy(tipInHand).applyQuaternion(handSpace).add(from), 1 - weight);
    distal.copy(from).applyQuaternion(temp.copy(handSpace).invert());
    const { x, y, z } = tipInHand;
    const a = distal.x * x + distal.z * z;
    const b = distal.x * z - distal.z * x;
    const c = 0.5 * (target.lengthSq() - from.lengthSq() - tipInHand.lengthSq()) - distal.y * y;
    const delta = Math.acos(T.MathUtils.clamp(c / Math.hypot(a, b), -1, 1));
    const correction = Math.atan2(b, a) - Math.sign(b) * delta;
    hand.quaternion.multiply(temp.setFromAxisAngle(Y, correction));
    from.add(distal.copy(tipInHand).applyQuaternion(handSpace.multiply(temp)));
    from.normalize();
    target.normalize();
    orient.setFromUnitVectors(from, target);
    arm.getWorldQuaternion(temp);
    setWorld(arm, orient.multiply(temp));
  }

  const authored = socket.quaternion.clone();
  const origin = socket.position.clone();
  fitHilt(hand, socket);
  const inverseGrip = socket.quaternion.clone().invert();
  const palmTurn = rot(), wristOffset = vec();
  const upper = elbow.position.length(),
    lower = hand.position.length();

  function alignWrist(f: number) {
    const follow = palm(f) * deg;
    blade.quaternion.setFromAxisAngle(Y, edge(f) * deg - follow);
    palmTurn.copy(authored).multiply(temp.setFromAxisAngle(Y, follow)).multiply(inverseGrip);
    wristOffset.copy(origin).sub(point.copy(socket.position).applyQuaternion(palmTurn));
    // Work in the forearm frame. Solve the new reach in the elbow plane
    // and swing the whole arm onto it, counter-rotating the hand.
    arm.quaternion.multiply(elbow.quaternion);
    target.copy(elbow.position).applyQuaternion(temp.copy(elbow.quaternion).invert()).add(hand.position);
    target.add(point.copy(wristOffset).applyQuaternion(hand.quaternion));
    const cosine = (target.lengthSq() - upper * upper - lower * lower) / (2 * upper * lower);
    elbow.quaternion.setFromAxisAngle(Z, Math.acos(T.MathUtils.clamp(cosine, -1, 1)));
    from.copy(elbow.position).applyQuaternion(temp.copy(elbow.quaternion).invert()).add(hand.position);
    orient.setFromUnitVectors(from.normalize(), target.normalize());
    // Tuck the forearm past the temple on the way into the overhead cut.
    orient.premultiply(handSpace.setFromAxisAngle(target, -9 * deg * bell(f - 40.32, 1.32)));
    arm.quaternion.multiply(orient).multiply(temp);
    hand.quaternion.multiply(palmTurn).premultiply(orient.invert());
  }

  function arms(f: number) {
    let roll = cut.roll(f) * deg;
    const flex = cut.flex(f) * deg;
    orient
      .setFromAxisAngle(Y, (cut.heading(f) - 90) * deg)
      .multiply(temp.setFromAxisAngle(Z, cut.lift(f) * deg))
      .multiply(temp.setFromAxisAngle(X, cut.flare(f) * deg))
      .multiply(temp.setFromAxisAngle(Z, -flex));
    setWorld(arm, orient);
    elbow.quaternion.setFromAxisAngle(Z, flex);
    temp.setFromAxisAngle(Y, (cut.set(f) - 90) * deg + 0.27);
    // Roll the cutting edge just enough to meet the stone during compression.
    // The wrist is solved from the real socket offset as well as blade length.
    if (f > 52.2 && f < 83) {
      const h = hand.getWorldPosition(point).y,
        elev = cut.lift(f) * deg;
      const p = point.copy(tipInHand).applyQuaternion(temp);
      const contact = (0.018 - h - p.x * Math.sin(elev)) / (Math.cos(elev) * Math.hypot(p.y, p.z));
      const floor = Math.asin(T.MathUtils.clamp(contact, -1, 1)) - Math.atan2(p.y, -p.z);
      const hold = smooth(52.62, 52.8, f) * (1 - smooth(56, 69, f));
      roll = T.MathUtils.lerp(Math.max(roll, floor), floor, hold);
    }
    const spin = roll - cut.flare(f) * deg;
    hand.quaternion.setFromAxisAngle(X, spin).multiply(temp);
    if (f > 52.72 && f < 65) plant(smooth(52.72, 52.86, f) * (1 - smooth(59.5, 65, f)));
    alignWrist(f);
    // Take up the slack as the hips settle. Hand back to the strike
    // envelope before the first ribbon is emitted.
    const draw = 1 - smooth(1.8, 3.79, f);
    squeeze(pressure(f) + 0.135 * (draw + smooth(121, 126, f)));
    twistRight();
    const curl = off.curl(f);
    // Raise the paired fingertips in guard, then open the arm on the cuts.
    const guard = smooth(0.37, 0.8, curl);
    const ready = 1 - smooth(0, 5, f) + smooth(89, 103, f);
    orient
      .setFromAxisAngle(Y, (body.chest(f) + off.yaw(f) + 24 * ready - 90) * deg)
      .multiply(temp.setFromAxisAngle(Z, (off.tilt(f) - 2 * ready) * deg))
      .multiply(temp.setFromAxisAngle(X, (off.flare(f) - 31 * guard - 27 * ready) * deg))
      .multiply(temp.setFromAxisAngle(Z, Math.PI));
    setWorld(left, orient);
    forearm.quaternion.setFromAxisAngle(Z, (off.bend(f) + 9 * guard + 19 * ready) * deg);
    leftHand.quaternion
      .setFromAxisAngle(X, 0.64 + 0.83 * curl + 0.1 * ready)
      .multiply(temp.setFromAxisAngle(Y, 0.05 - 0.12 * curl))
      .multiply(temp.setFromAxisAngle(Z, -0.12 + 0.1 * curl + 0.13 * ready));
    gesture(curl, draw + smooth(89, 103, f));
    twistLeft();
  }
  function pose(frame: number) {
    const at = actionTime(frame);
    torso(at);
    feet(at);
    arms(at);
    actor.updateMatrixWorld(true);
    blade.getWorldPosition(grip);
    tip.set(0, BLADE_LENGTH, 0).applyMatrix4(blade.matrixWorld);
  }
  return { pose, grip, tip, blade, hip, actor };
}
