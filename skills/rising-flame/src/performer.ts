import * as T from "three";
import { perform } from "../../../website/animation/object";
import { loadQuinn } from "../../../website/catalog/preview-model";
import type { QuinnLight } from "../../instanced-grass/src/quinn-npr";
import { bindSwordRig } from "../../instanced-grass/src/sword-rig";
import { cycle, length } from "../../tide-cut/src/motion";
import { makeSword } from "../../tide-cut/src/sword";
import {
  action,
  advance,
  body,
  collars,
  count,
  drawArm,
  duration,
  FPS,
  forwardBound,
  gripAngle,
  hands,
  sayaArm,
  scabbard as scabbardTrack,
  step,
} from "./pose";
import { BLADE, scabbard, spineY } from "../../thunder-flash/src/katana";
import { bindGrip } from "./grip";

const vec = () => new T.Vector3(),
  quat = () => new T.Quaternion();
const X = vec().set(1, 0, 0),
  Y = vec().set(0, 1, 0),
  Z = vec().set(0, 0, 1);
const rad = Math.PI / 180;
type Joint = T.Object3D;

function orient(joint: Joint, rotation: T.Quaternion) {
  joint
    .parent!.getWorldQuaternion(joint.quaternion)
    .invert()
    .multiply(rotation);
}

// Quinn's upper and lower leg bones use mirrored local X axes.
function limb(a: Joint, b: Joint, c: Joint) {
  const start = a.getWorldPosition(vec()),
    middle = b.getWorldPosition(vec()),
    end = c.getWorldPosition(vec());
  const upper = start.distanceTo(middle),
    lower = middle.distanceTo(end);
  const sign = Math.sign(b.position.x),
    reach = upper + lower - 0.002;
  const axis = vec(),
    side = vec(),
    normal = vec(),
    q = quat(),
    matrix = new T.Matrix4();
  function aim(joint: Joint, from: T.Vector3, to: T.Vector3) {
    axis.subVectors(to, from).normalize().multiplyScalar(sign);
    side.crossVectors(normal, axis);
    orient(
      joint,
      q.setFromRotationMatrix(matrix.makeBasis(axis, side, normal)),
    );
  }
  return {
    lowerBy(goal: T.Vector3) {
      a.getWorldPosition(start);
      const span = (goal.x - start.x) ** 2 + (goal.z - start.z) ** 2;
      return start.y - goal.y - Math.sqrt(Math.max(0, reach ** 2 - span));
    },
    solve(goal: T.Vector3, pole: T.Vector3) {
      a.getWorldPosition(start);
      axis.subVectors(goal, start);
      const d = T.MathUtils.clamp(
        axis.length(),
        Math.abs(upper - lower) + 0.001,
        reach,
      );
      axis.normalize();
      normal.crossVectors(pole, axis).normalize();
      const h = (upper * upper + d * d - lower * lower) / (2 * d);
      middle
        .crossVectors(axis, normal)
        .setLength(Math.sqrt(Math.max(0, upper * upper - h * h)));
      middle.addScaledVector(axis, h).add(start);
      end.copy(start).addScaledVector(axis, d);
      aim(a, start, middle);
      aim(b, middle, end);
    },
  };
}

function support(
  { thigh, calf, foot }: ReturnType<typeof bindSwordRig>["legs"][number],
  left: boolean,
) {
  const leg = limb(thigh, calf, foot);
  const ball = foot.getObjectByName(left ? "ball_l" : "ball_r")!;
  const sole = ball.getWorldPosition(vec()).sub(foot.getWorldPosition(vec()));
  const rest = foot.getWorldQuaternion(quat()),
    toes = ball.quaternion.clone();
  const localAxis = X.clone().applyQuaternion(rest.clone().invert());
  const ankle = vec(),
    pole = vec(),
    yaw = quat(),
    roll = quat(),
    world = quat();
  return {
    plant(x: number, height: number, heading: number, lift: number) {
      yaw.setFromAxisAngle(Y, heading * rad);
      roll.setFromAxisAngle(X, lift * rad);
      ankle.set(x, 0.013 + height, left ? 0.165 : -0.165);
      ankle.sub(pole.copy(sole).applyQuaternion(roll).applyQuaternion(yaw));
      pole.set(left ? 0.28 : -0.32, 0, 1).applyQuaternion(yaw);
      const flat = 1 - 0.55 * T.MathUtils.smoothstep(height, 0, 0.18);
      ball.quaternion
        .setFromAxisAngle(localAxis, -lift * rad * flat)
        .multiply(toes);
      return leg.lowerBy(ankle);
    },
    solve() {
      leg.solve(ankle, pole);
      orient(foot, world.copy(yaw).multiply(roll).multiply(rest));
    },
  };
}

// Swing rotates the long axis of the limb. Roll then acts along that
// local axis. Separating the two avoids Euler flips as the fist rises.
function swing(q: T.Quaternion, y: number, z: number) {
  const angle = Math.hypot(y, z);
  const s = angle ? Math.sin(angle * rad * 0.5) / angle : 0;
  return q.set(0, y * s, z * s, Math.cos(angle * rad * 0.5));
}

function armPose(upper: Joint, lower: Joint, hand: Joint, right: boolean) {
  const collar = upper.parent!;
  const chest = collar.parent!;
  const collarBind = collar.getWorldQuaternion(quat());
  const chestBindInverse = chest.getWorldQuaternion(quat()).invert();
  const upperBind = upper.quaternion.clone();
  const handBind = hand.quaternion.clone();
  const sign = right ? 1 : -1;
  const [sy, sz, roll, bend, turn, wy, wz] = right ? drawArm : sayaArm;
  const [advance, raise] = right ? collars : collars.slice(2);
  const q = quat(),
    local = quat();

  // Upper twist joints are numbered shoulder first, forearm joints wrist
  // first. They are siblings, so each receives its own share, not a sum.
  function twistPair(segment: string) {
    return ["01", "02"].map((id) => {
      const joint = (segment === "upperarm" ? upper : lower).getObjectByName(
        segment + "_twist_" + id + (right ? "_r" : "_l"),
      )!;
      return { joint, bind: joint.quaternion.clone() };
    });
  }
  const shoulderTwist = twistPair("upperarm"),
    wristTwist = twistPair("lowerarm");
  return (f: number) => {
    chest
      .getWorldQuaternion(q)
      .multiply(chestBindInverse)
      .multiply(local.setFromAxisAngle(Y, sign * advance(f) * rad))
      .multiply(local.setFromAxisAngle(Z, -sign * raise(f) * rad))
      .multiply(collarBind);
    orient(collar, q);
    const upperTurn = roll(f) * rad,
      lowerTurn = turn(f) * rad;
    upper.quaternion
      .copy(upperBind)
      .multiply(swing(q, sy(f), sz(f)))
      .multiply(local.setFromAxisAngle(X, upperTurn));
    lower.quaternion.setFromAxisAngle(Z, bend(f) * rad);
    hand.quaternion
      .setFromAxisAngle(X, lowerTurn)
      .multiply(swing(q, wy(f), wz(f)))
      .multiply(handBind);
    for (let i = 0; i < 2; i++) {
      const a = shoulderTwist[i],
        b = wristTwist[i];
      const weight = (2 - i) / 3;
      a.joint.quaternion
        .setFromAxisAngle(X, -upperTurn * weight)
        .multiply(a.bind);
      b.joint.quaternion
        .setFromAxisAngle(X, lowerTurn * weight)
        .multiply(b.bind);
    }
  };
}

const reach = 1.02,
  grip = 0.077,
  lip = 0.07;
const bladeScale = reach / length;
const sheathScale = reach / BLADE;
const tipRise = spineY(1) * sheathScale;

function equipment(rig: ReturnType<typeof bindSwordRig>) {
  const clock = { value: 0 };
  const blade = makeSword(clock, false, true),
    sheath = scabbard();
  blade.scale.setScalar(bladeScale);
  sheath.name = "Scabbard";
  sheath.scale.setScalar(sheathScale);
  blade.traverse((node) => {
    if (node instanceof T.Mesh) node.castShadow = node.receiveShadow = true;
  });
  const { hand, leftHand, socket } = rig;
  const localPalm = socket.position.clone(),
    leftPalm = localPalm.clone().negate();
  const fingers = bindGrip(rig);
  const tip = vec(),
    guard = blade.position,
    wrist = vec(),
    hold = vec(),
    gap = vec(),
    contact = vec(),
    offset = vec();
  const align = quat(),
    joint = quat(),
    closed = quat(),
    free = quat();
  const [pitch, yaw] = scabbardTrack;
  const exposedTip = vec();
  function sample(f: number, frame: number) {
    clock.value = (frame * cycle) / count;
    fingers(f);
    hand.localToWorld(wrist.copy(localPalm));
    leftHand.localToWorld(hold.copy(leftPalm));
    hand
      .getWorldQuaternion(blade.quaternion)
      .multiply(align.setFromAxisAngle(Y, Math.PI / 2 - gripAngle(f) * rad))
      .multiply(align.setFromAxisAngle(X, -Math.PI / 2));
    const detached =
      T.MathUtils.smoothstep(f, 33, 37) *
      (1 - T.MathUtils.smoothstep(f, 125, 129.5));
    free
      .setFromAxisAngle(Z, pitch(f) * rad)
      .multiply(align.setFromAxisAngle(Y, -yaw(f) * rad))
      .multiply(align.setFromAxisAngle(X, -0.94));
    gap.subVectors(hold, wrist);
    // Keep the blade travelling with both palms until the last key.
    // Only take up the remaining grip clearance as the guard meets the lip.
    const opening =
      T.MathUtils.smoothstep(f, 17, 20) *
      (1 - T.MathUtils.smoothstep(f, 156, 157));
    const u =
      T.MathUtils.clamp((gap.length() - grip - lip) / reach, 0, 1) * opening;
    // While the kissaki is inside, align the props between the two
    // animated palms. The wrists and elbows never chase a desired tip.
    // Account for the rising spine of the blade at the scabbard mouth.
    const rise = spineY(u) * sheathScale;
    const tilt = 0.08155 * u;
    contact
      .set(
        grip + reach * u + lip * Math.cos(tilt),
        rise + lip * Math.sin(tilt),
        0,
      )
      .normalize()
      .applyQuaternion(blade.quaternion);
    align.setFromUnitVectors(contact, gap.normalize());
    closed.copy(blade.quaternion).premultiply(align);
    blade.quaternion.slerp(closed, 1 - detached);
    guard
      .copy(wrist)
      .addScaledVector(offset.copy(X).applyQuaternion(blade.quaternion), grip);
    sheath.quaternion
      .copy(closed)
      .multiply(joint.setFromAxisAngle(Z, tilt))
      .slerp(free, detached);
    sheath.position
      .copy(guard)
      .add(offset.set(reach * u, rise, 0).applyQuaternion(closed));
    sheath.position.lerp(
      contact
        .copy(hold)
        .addScaledVector(offset.copy(X).applyQuaternion(free), -lip),
      detached,
    );
    tip.set(reach, tipRise, 0).applyQuaternion(blade.quaternion).add(guard);
    exposedTip.copy(detached > 0 || u === 1 ? tip : sheath.position);
  }
  return {
    blade,
    sheath,
    tip,
    guard,
    exposedTip,
    sample,
    dispose() {
      for (const obj of [blade, sheath]) {
        obj.removeFromParent();
        obj.traverse((node) => {
          if (node instanceof T.Mesh) {
            node.geometry.dispose();
            node.material.dispose();
          }
        });
      }
    },
  };
}

export async function createRisingFlame(light?: QuinnLight) {
  const quinn = (await loadQuinn()).instantiate(light);
  const { actor } = quinn;
  actor.scale.multiplyScalar(0.8);
  actor.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const { pelvis, leftHand, hand } = rig;
  const lead = support(rig.legs[1], false),
    rear = support(rig.legs[0], true);
  const right = armPose(rig.arm, rig.elbow, hand, true),
    left = armPose(rig.left, rig.forearm, leftHand, false);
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
    const joint = actor.getObjectByName(name)!;
    return { joint, rest: joint.getWorldQuaternion(quat()) };
  });

  const props = equipment(rig);
  const root = new T.Group();
  root.add(actor, props.blade, props.sheath);
  const [px, py, pz, facing, chest, bend, gaze, bank, look] = body;
  const [front, lift, toe, back, skip, heel] = step;
  const q = quat(),
    turn = quat(),
    hip = vec(),
    target = vec();
  const spineWeight = [0.57, 0.76, 0.9, 0.98, 1, 1, 0.72, 0.34, 0];
  function pose(seconds: number) {
    const time = seconds * FPS;
    const f = action(time);
    // Transfer the extra distance only between toe-off and touchdown.
    // The return bound overlaps the turn of the blade under the wrist.
    const shift =
      advance * (1 - forwardBound(f) + T.MathUtils.smoothstep(f, 106, 112));

    const yaw = facing(f),
      twist = chest(f) - yaw,
      lean = bend(f),
      pitch = gaze(f),
      roll = bank(f);
    for (let i = 0; i < spine.length; i++) {
      const { joint, rest } = spine[i],
        w = spineWeight[i];
      const heading = T.MathUtils.lerp(
        yaw + Math.min(1, i / 5) * twist,
        look(f),
        Math.max(0, (i - 5) / 3),
      );
      q.setFromAxisAngle(Z, (lean * w + (i > 5 ? pitch * (1 - w) : 0)) * rad)
        .multiply(turn.setFromAxisAngle(X, roll * rad * w))
        .multiply(turn.setFromAxisAngle(Y, heading * rad))
        .multiply(rest);
      orient(joint, q);
    }
    hip.set(px(f) + shift, py(f), pz(f));
    pelvis.position.copy(pelvis.parent!.worldToLocal(target.copy(hip)));
    const lower = Math.max(
      0,
      lead.plant(front(f) + shift, lift(f), -92, toe(f)),
      rear.plant(back(f) + shift, skip(f), -75, heel(f)),
    );
    hip.y -= lower;
    if (lower)
      pelvis.position.copy(pelvis.parent!.worldToLocal(target.copy(hip)));
    lead.solve();
    rear.solve();

    const draw = hands(f);
    right(draw);
    left(draw);
    props.sample(draw, time);
  }
  const bounds = new T.Box3(
    new T.Vector3(-2.22, -0.01, -1.52),
    new T.Vector3(2.52 + advance, 3.2, 1.26),
  );
  const motion = perform(
    root,
    duration,
    pose,
    () => {
      props.dispose();
      quinn.dispose();
    },
    { bounds },
  );
  return {
    ...motion,
    actor,
    blade: props.blade,
    sheath: props.sheath,
    tip: props.tip,
    guard: props.guard,
    exposedTip: props.exposedTip,
  };
}
