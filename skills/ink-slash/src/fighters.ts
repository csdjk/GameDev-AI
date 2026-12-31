import * as T from "three";
import { bindSwordRig } from "../../instanced-grass/src/sword-rig";

import { palmLight, type QuinnCast } from "../../instanced-grass/src/quinn-npr";
import { inkSword } from "../../../website/ink-sword";
import {
  duration,
  chamber,
  cloudProgress,
  cloudStart,
  cloudEnd,
  beats,
  ease,
  eventTime,
  motionTime,
  stride,
  styles,
  travel,
  type BrushSettings,
  type Contacts,
} from "./motion";

const vec = () => new T.Vector3(),
  quat = () => new T.Quaternion();
const up = vec().set(0, 1, 0),
  side = vec().set(0, 0, 1);
const mix = T.MathUtils.lerp;
const waist = 0.94;

// A sparse score, in the swordsman's +X forward frame. Blend the tangent
// through passing poses, but stop at reversals and held silhouettes.
function score(rows: number[][]) {
  const result = new Float64Array(rows[0].length - 1);
  const slope = (i: number, k: number) => {
    if (i === 0 || i === rows.length - 1) return 0;
    const prev = rows[i - 1],
      p = rows[i],
      next = rows[i + 1];
    const a = (p[k] - prev[k]) / (p[0] - prev[0]),
      b = (next[k] - p[k]) / (next[0] - p[0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const tangent = rows.map((row, i) => row.map((_, k) => slope(i, k)));
  return (t: number) => {
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1][0] < t) i++;
    const a = rows[i],
      b = rows[i + 1],
      dt = b[0] - a[0],
      u = T.MathUtils.clamp((t - a[0]) / dt, 0, 1);
    for (let k = 1; k < a.length; k++) {
      result[k - 1] =
        mix(a[k], b[k], u * u * (3 - 2 * u)) +
        dt * u * (1 - u) * ((1 - u) * tangent[i][k] - u * tangent[i + 1][k]);
    }
    return result;
  };
}

function swordTrack() {
  // time, hip height, waist turn, torso pitch, right wrist xyz,
  // sword azimuth, elevation and edge roll (degrees). The cloud sweep
  // makes a full horizontal revolution rather than a body somersault.
  // prettier-ignore
  return score([
  [0, .937,-35,-4, -.35,.93,.39,130,-26,-14],
  [.25,.842,-51,-7, -.43,.89,.37,153,-18,-18],
  [.44,.898,0,0, .21,1.55,.43,82,42,-62],
  [.57,.96,43,2, .37,1.96,.15,4,8,-89],
  [.72,.962,54,3, .21,2.04,.12,-124,0,-85],
  [.87,.935,31,-2, .29,2.03,.19,-254,4,-89],
  [1.02,.87,48,-7, .54,1.69,-.13,-430,-4,-80],
  [1.22,.807,49,-12, .67,1.12,.03,-360,0,-86],
  [1.45,.872,-39,-8, .11,1.05,.56,-256,-17,-97],
  [1.61,.783,-56,-16, -.15,.81,.49,-222,-25,-159],
  [1.745,.768,-6,-19, .39,.77,.46,-309,-28,-170],
  [1.88,.81,37,-12, .64,.957,.13,-360,11,-174],
  [2.07,.915,57,1, .36,1.68,-.14,-399,66,-185],
  [2.32,.919,10,-5, -.06,1.49,.48,-296,64,-143],
  [2.59,1.021,-46,-2, -.4,1.36,.4,-208,29,-73],
  [2.82,1.017,-47,-1, -.43,1.25,.41,-195,16,-69],
  [3.04,.894,-52,-5, -.083,1.02,.43,-311,16,-41],
  [3.15,.83,-41,-9, .04,1.06,.32,-350,6,-12],
  [3.36,.838,67,-11, .84,1.2,.086,-360,0,0],
  [3.57,.838,67,-11, .84,1.2,.086,-360,0,0],
  [3.91,.822,37,-5, .42,1.14,.24,-356,10,-18],
  [4.17,.87,-19,-2, .16,1.21,.34,-325,54,-46],
  [4.47,.90,-46,-3, -.24,1.12,.47,-216,31,-34],
  [4.85,.937,-35,-4, -.35,.93,.39,-230,-26,-14]
 ]);
}

function gestureTrack() {
  // Left wrist relative to the hips, followed by the pointing direction.
  // prettier-ignore
  return score([
  [0,.68,1.33,-.22,1,.18,0],
  [.28,.64,1.24,-.16,1,.26,0],
  [.58,-.38,1.31,-.49,-1,.08,-.33],
  [.9,.24,1.04,-.29,1,.4,0],
  [1.2,-.55,1.48,-.15,-1,.38,-.1],
  [1.51,.63,1.56,-.15,.78,.71,.08],
  [1.72,.18,1.64,-.38,.26,1,-.18],
  [1.905,-.55,1.68,-.24,-.86,.66,-.11],
  [2.12,-.64,1.53,-.2,-.95,.39,-.14],
  [2.18,-.51,1.05,-.34,-1,-.48,0],
  [2.57,.71,1.57,-.16,1,.24,0],
  [2.82,.71,1.57,-.16,1,.24,0],
  [3.12,.51,1.22,-.18,1,.07,.06],
  [3.36,-.67,1.45,-.15,-1,.36,-.12],
  [3.62,-.67,1.45,-.15,-1,.36,-.12],
  [4.09,-.38,1.77,-.29,-.4,1,0],
  [4.41,.41,1.43,-.29,.94,.4,.04],
  [4.85,.68,1.33,-.22,1,.18,0],
 ]);
}
// Bones keep their bind lengths. Direct the knee along the local forward
// vector and preserve each ankle's orientation while the hip moves.
function rigPose(asset: QuinnCast, defending: boolean) {
  const base = new T.Group(),
    pivot = new T.Group(),
    frame = new T.Group();
  const point = vec(),
    tint = new T.Color(),
    power = { value: 0 };
  const light = palmLight(point, tint, power);
  const cuts = vec(),
    heights = vec(),
    ink = new T.Color(),
    toChest = new T.Matrix4();
  if (defending) {
    Object.assign(light.uniforms, {
      cuts: { value: cuts },
      heights: { value: heights },
      ink: { value: ink },
      toChest: { value: toChest },
    });
    light.declarations += "uniform vec3 cuts, heights, ink; uniform mat4 toChest;";
    light.fragment += `
      vec3 local=(toChest*vec4(cameraPosition-vViewPosition*mat3(viewMatrix),1.)).xyz;
      vec3 h=local.y-heights;
      vec3 d=vec3(h.x+.17*local.z,h.y-.65*local.z,.37*h.z+.13-local.x+.27*local.z);
      float fibre=.007*sin(local.z*47.+local.y*23.);
      vec3 aa=max(fwidth(d),vec3(.002));
      vec3 mark=1.-smoothstep(vec3(.035)-aa,vec3(.035)+aa,abs(d+fibre));
      outgoingLight=mix(outgoingLight,ink,.86*clamp(dot(mark,cuts),0.,1.)*smoothstep(-.12,.02,local.x));
    `;
  }
  const instance = asset.instantiate(light);
  const actor = instance.actor;
  actor.scale.multiplyScalar(0.8);
  actor.rotation.y = Math.PI / 2;
  base.add(pivot);
  pivot.position.y = waist;
  pivot.add(frame);
  frame.position.y = -waist;
  frame.add(actor);
  base.updateMatrixWorld(true);
  const rig = bindSwordRig(actor, "quinn");
  const { pelvis, lumbar, spine, chest, neck, arm, elbow, hand, left, forearm, leftHand } = rig;
  const chestBind = spine.matrixWorld.clone();
  const rest = [
    pelvis,
    lumbar,
    spine,
    chest,
    neck,
    arm,
    elbow,
    hand,
    left,
    forearm,
    leftHand,
    ...rig.legs.flatMap((leg) => [leg.thigh, leg.calf, leg.foot]),
  ].map((bone) => ({ bone, rotation: bone.quaternion.clone() }));
  const rotation = quat(),
    turn = quat(),
    parent = quat();
  const from = vec(),
    to = vec(),
    target = vec();
  function rotate(bone: T.Object3D, axis: T.Vector3, angle: number) {
    bone.parent!.getWorldQuaternion(parent);
    turn.setFromAxisAngle(to.copy(axis).applyQuaternion(rotation), angle);
    turn.multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(turn);
  }
  function aim(bone: T.Object3D, end: T.Object3D, dir: T.Vector3) {
    bone.getWorldPosition(from);
    end.getWorldPosition(to);
    bone.parent!.getWorldQuaternion(parent);
    turn.setFromUnitVectors(to.sub(from).normalize(), dir.normalize());
    turn.multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(turn);
  }
  const legs = rig.legs.map(({ thigh, calf, foot }, i) => {
    const a = thigh.getWorldPosition(vec()),
      b = calf.getWorldPosition(vec()),
      c = foot.getWorldPosition(vec());
    const upper = a.distanceTo(b),
      lower = b.distanceTo(c);
    const bind = foot.getWorldQuaternion(quat()),
      sole = c.y;
    const axis = vec(),
      knee = vec(),
      facing = quat();
    const sign = i ? 1 : -1;
    return {
      place(x: number, lift: number, z: number) {
        c.set(x, sole + lift, z);
        thigh.getWorldPosition(a).applyMatrix4(local);
        const dy = Math.sqrt(
          Math.max(0, (upper + lower - 0.004) ** 2 - (c.x - a.x) ** 2 - (c.z - a.z) ** 2),
        );
        return a.y - c.y - dy;
      },
      solve() {
        c.applyMatrix4(frame.matrixWorld);
        thigh.getWorldPosition(a);
        axis.subVectors(c, a);
        const d = T.MathUtils.clamp(axis.length(), 0.08, upper + lower - 0.002);
        axis.normalize();
        const along = (d * d + upper * upper - lower * lower) / (2 * d);
        knee.set(1, 0, 0.31 * sign).applyQuaternion(rotation);
        knee
          .addScaledVector(axis, -knee.dot(axis))
          .setLength(Math.sqrt(Math.max(0, upper * upper - along * along)));
        knee.addScaledVector(axis, along);
        aim(thigh, calf, knee);
        calf.getWorldPosition(b);
        aim(calf, foot, target.subVectors(c, b));
        facing.setFromAxisAngle(up, -0.19 * sign);
        foot.quaternion
          .copy(calf.getWorldQuaternion(parent).invert())
          .multiply(rotation)
          .multiply(facing)
          .multiply(bind);
      },
    };
  });
  const local = new T.Matrix4();
  const skin = actor.getObjectByProperty("isSkinnedMesh", true) as T.SkinnedMesh;
  function placeHip(height: number) {
    target.set(0, height, 0).applyMatrix4(frame.matrixWorld);
    pelvis.position.copy(pelvis.parent!.worldToLocal(target));
  }
  function begin(y: number, yaw: number, lean: number) {
    for (const { bone, rotation } of rest) bone.quaternion.copy(rotation);
    frame.getWorldQuaternion(rotation);
    local.copy(frame.matrixWorld).invert();
    placeHip(y);
    rotate(pelvis, up, yaw * 0.42);
    rotate(lumbar, up, yaw * 0.58);
    rotate(lumbar, side, lean * 0.56);
    rotate(spine, side, lean * 0.44);
    rotate(neck, up, -yaw * 0.66);
    rotate(neck, side, -lean * 0.55);
    return placeHip;
  }
  function arms(bone: T.Object3D, end: T.Object3D, x: number, y: number, z: number) {
    aim(bone, end, target.set(x, y, z).applyQuaternion(rotation));
  }
  function dispose() {
    base.removeFromParent();
    instance.dispose();
  }
  return {
    base,
    pivot,
    frame,
    rig,
    skin,
    rotation,
    local,
    legs,
    begin,
    arms,
    aim,
    rotate,
    dispose,
    point,
    tint,
    power,
    cuts,
    heights,
    ink,
    toChest,
    chestBind,
  };
}

// Two-bone IK in the fighter's frame. Lock the upper arm and forearm lengths.
function swordArms(actor: ReturnType<typeof rigPose>) {
  const { rig, rotation } = actor;
  const makeArm = (a: T.Object3D, b: T.Object3D, c: T.Object3D, sign: number) => {
    const joint = a.getWorldPosition(vec()),
      elbow = b.getWorldPosition(vec()),
      wrist = c.getWorldPosition(vec());
    const upper = joint.distanceTo(elbow),
      lower = elbow.distanceTo(wrist);
    const axis = vec(),
      pole = vec(),
      target = vec();
    return (x: number, y: number, z: number, extend: number, hit: T.Vector3) => {
      a.getWorldPosition(joint);
      target.set(x, y, z).applyMatrix4(actor.frame.matrixWorld);
      if (extend)
        target.lerp(
          axis
            .subVectors(hit, joint)
            .setLength(upper + lower)
            .add(joint),
          extend,
        );
      axis.subVectors(target, joint);
      const d = T.MathUtils.clamp(axis.length(), 0.108, upper + lower - 0.0006);
      axis.normalize();
      const split = (d * d + upper * upper - lower * lower) / (2 * d);
      pole.set(-0.24, -1, 0.79 * sign).applyQuaternion(rotation);
      pole
        .addScaledVector(axis, -pole.dot(axis))
        .setLength(Math.sqrt(Math.max(0, upper * upper - split * split)));
      actor.aim(a, b, elbow.copy(pole).addScaledVector(axis, split));
      b.getWorldPosition(elbow);
      wrist.copy(joint).addScaledVector(axis, d).sub(elbow);
      actor.aim(b, c, wrist);
    };
  };
  const { arm, elbow, hand, left, forearm, leftHand } = rig;
  const right = makeArm(arm, elbow, hand, 1),
    free = makeArm(left, forearm, leftHand, -1);
  // 剑指: index and middle extended together, thumb over the folded fingers.
  const curl = [
    [0.02, 0.02, 0.02],
    [0.02, 0.02, 0.02],
    [1.41, 1.54, 0.89],
    [1.32, 1.49, 0.8],
    [0.84, 0.47, 0.75],
  ];
  const knuckles = ["index", "middle", "ring", "pinky", "thumb"];
  for (let i = 0; i < knuckles.length; i++)
    for (let j = 0; j < 3; j++) {
      const finger = leftHand.getObjectByName(knuckles[i] + "_0" + (j + 1) + "_l")!;
      finger.rotation.set(0, 0, -curl[i][j]);
      if (i === 4 && !j)
        finger.quaternion.premultiply(new T.Quaternion(-0.581, 0.323, 0.057, 0.745).normalize());
    }
  const fingertip = leftHand.getObjectByName("middle_03_l")!;
  const origin = vec(),
    finger = vec(),
    aim = vec(),
    turn = quat(),
    base = quat();
  function point(g: Float64Array) {
    leftHand.getWorldPosition(origin);
    fingertip.getWorldPosition(finger).sub(origin).normalize();
    aim.fromArray(g, 3).normalize().applyQuaternion(rotation);
    turn.setFromUnitVectors(finger, aim);
    forearm.getWorldQuaternion(base);
    turn.multiply(base).premultiply(base.invert());
    leftHand.quaternion.premultiply(turn);
  }
  return { right, free, point };
}

// Both hosts supply the same stationary stroke origin and motion clock.
export function createFighters(asset: QuinnCast, targetCenter: T.Vector3) {
  const hero = rigPose(asset, false),
    defender = rigPose(asset, true);
  const root = new T.Group();
  root.add(hero.base, defender.base);
  hero.base.name = "Ink Swordsman";
  defender.base.name = "Ink Defender";
  const { hand, socket, fingers } = hero.rig;
  hand.add(socket);
  for (const { b, q } of fingers) b.quaternion.copy(q);
  for (const { b, q } of defender.rig.fingers) b.quaternion.slerp(q, 0.82);
  const sword = inkSword();
  sword.group.name = "Ink Blade";
  socket.add(sword.group);
  const scale = 0.79 / socket.getWorldScale(vec()).x;
  sword.group.scale.setScalar(scale);
  sword.group.position.y = 0.17 * scale;
  sword.group.rotation.z = Math.PI / 2;
  const track = swordTrack(),
    gesture = gestureTrack(),
    arms = swordArms(hero);
  const deg = Math.PI / 180,
    angles = new T.Euler(),
    roll = quat(),
    goal = vec();
  const inverseSocket = socket.quaternion.clone().invert();
  const handParent = quat(),
    wrist = quat(),
    slot = quat(),
    original = quat();
  const toRig = new T.Matrix4(),
    grip = vec(),
    step = vec();
  const oldHero = new T.Group(),
    oldTarget = vec();
  function remember() {
    oldHero.position.copy(hero.base.position);
    oldHero.quaternion.copy(hero.base.quaternion);
    oldTarget.copy(defender.base.position);
  }
  function attack(t: number, settings: BrushSettings, stroke: T.Object3D, hits: Contacts, blend: number) {
    const reach = settings.radius,
      d = stride(reach);
    travel(t, step, reach);
    hero.base.position.copy(step).applyMatrix4(stroke.matrixWorld);
    hero.base.quaternion.copy(stroke.quaternion);
    if (blend > 0) {
      hero.base.position.lerp(oldHero.position, blend);
      hero.base.quaternion.slerp(oldHero.quaternion, blend);
    }
    const a = track(t),
      g = gesture(t);
    const plant = hero.begin(a[0], a[1] * deg, a[2] * deg);
    // Left support stays down under the raised knee. Plant the right
    // foot before the hips and sword reach full extension.
    const step1 = ease(0.75, 1.115, t),
      follow = ease(0.36, 0.68, t);
    const lift = ease(2.12, 2.55, t),
      sink = ease(2.88, 3.27, t);
    const back = ease(3.96, 4.38, t),
      reset = ease(4.49, 4.82, t);
    const knee = lift - sink;
    const empty = 1 - ease(0.66, 0.76, t) + ease(4.38, 4.84, t);
    const lx = -0.52 + 0.225 * d * (follow - reset);
    const rx = -0.005 + d * (0.75 * step1 - 0.747 * lift + 0.795 * sink - 0.798 * back);
    const left = hero.legs[0].place(
      lx - step.x,
      0.105 * Math.abs(Math.sin(Math.PI * (follow + reset))),
      -0.17 - step.z,
    );
    const right = hero.legs[1].place(
      rx - step.x,
      0.52 * knee + 0.063 * empty + 0.132 * Math.sin(Math.PI * step1) + 0.12 * Math.sin(Math.PI * back),
      0.11 - step.z,
    );
    plant(a[0] - Math.max(0, left, right));
    for (const leg of hero.legs) leg.solve();
    hero.rotate(hero.rig.legs[1].foot, side, -0.31 * empty - 0.94 * knee);

    const thrust = ease(3.1, 3.36, t) * (1 - ease(3.57, 3.93, t));
    const impact = hits[2];
    if (impact) goal.copy(impact);
    else goal.set(2.39, beats[2].height, 0);
    goal.applyMatrix4(stroke.matrixWorld);
    arms.right(a[3], a[4], a[5], thrust, goal);
    arms.free(g[0], g[1], g[2], 0, goal);
    arms.point(g);

    // A flat sword circles with the wrist. The blade rolls upright for the lift.
    toRig.multiplyMatrices(hero.local, stroke.matrixWorld);
    const yaw = t >= cloudStart && t <= cloudEnd ? 82 - 512 * cloudProgress(t) : a[6];
    original.setFromEuler(angles.set(0, -yaw * deg, a[7] * deg - Math.PI / 2, "YXZ"));
    original.multiply(roll.setFromAxisAngle(up, a[8] * deg));
    hand.parent!.getWorldQuaternion(handParent).invert();
    wrist.multiplyQuaternions(handParent, hero.rotation);
    hand.quaternion.copy(wrist).multiply(original).multiply(inverseSocket);
    for (let pass = 0; pass < 3; pass++) {
      socket.getWorldPosition(grip).applyMatrix4(hero.local);
      slot.copy(original);
      sword.sample(t, hits, toRig, grip, slot);
      hand.quaternion.copy(wrist).multiply(slot).multiply(inverseSocket);
    }
    sword.update(t, settings.style);
    socket.getWorldPosition(hero.point);
    hero.tint.set(styles[settings.style].accent);
    hero.power.value = 0.12 + 0.52 * chamber(t) + 0.75 * thrust;
  }
  const spot = vec();
  function sample(clock: number, settings: BrushSettings, stroke: T.Object3D, hits: Contacts, blend = 0) {
    stroke.updateWorldMatrix(true, false);
    const t = motionTime(clock, hits);
    attack(t, settings, stroke, hits, blend);
    let push = 0,
      lift = 0,
      recoil = 0,
      burst = 0,
      last = -1;
    defender.cuts.setScalar(0);
    for (let i = 0; i < beats.length; i++) {
      const hit = hits[i];
      const elapsed = clock - eventTime(i, hits);
      if (!hit || elapsed < 0) continue;
      last = i;
      const a = Math.max(0, t - beats[i].at);
      const force =
        i === 2
          ? (0.14 * ease(0, 0.027, elapsed) + 0.86 * (1 - Math.exp(-a * 17))) * (1 - ease(0.37, 0.93, a))
          : ease(-0.015, 0.09, a) * (1 - ease(0.15, 0.41, a));
      push +=
        i === 1 ? 0.44 * ease(0, 0.39, a) * (1 - ease(0.71, 1.43, a)) : force * (i === 2 ? 1.22 : 0.24);
      lift +=
        i === 2 ? Math.max(0, 3.6 * a - 10 * a * a) : i === 1 ? Math.max(0, 2.98 * a - 6.7 * a * a) : 0;
      recoil += force * (i === 2 ? 1 : i === 1 ? 0.67 : 0.32);
      burst = (i === 2 ? 1 : 0.55) * (1 - ease(0, 0.19, elapsed));
      defender.heights.setComponent(i, hit.y);
      defender.cuts.setComponent(i, ease(0, 0.045, elapsed) * (1 - ease(0.17, 0.62, elapsed)));
    }
    if (last >= 0) spot.copy(hits[last]!).applyMatrix4(stroke.matrixWorld);
    else spot.copy(targetCenter);
    defender.base.position.copy(targetCenter);
    defender.base.position.y = 0;
    defender.base.position.x += push;
    defender.base.position.lerp(oldTarget, blend);
    defender.base.rotation.y = Math.PI;
    const recover = last === 2 ? ease(3.79, 4.29, t) : 0;
    const backstep = Math.sin(Math.PI * recover);
    defender.pivot.position.y = waist + lift + 0.165 * backstep;
    // Absorb the lift through the knees. The rear foot stays back until
    // the defender moves into guard again for the thrust.
    const landing = hits[1] ? ease(2.16, 2.39, t) * (1 - ease(2.51, 3.08, t)) : 0;
    const guard = hits[1] ? ease(2.36, 2.66, t) - ease(3.02, 3.34, t) : 0;
    const parry = hits[2] ? ease(3.14, 3.36, t) * (1 - ease(3.39, 3.69, t)) : 0;
    const hurt = recoil + 0.31 * burst + 0.24 * landing;
    const highGuard = ease(0.28, 0.75, t) * (1 - ease(1, 1.23, t)) + 0.8 * chamber(t);
    const breath = Math.sin((2 * Math.PI * clock) / duration);
    const buckle = ease(3.61, 3.78, t) * (1 - ease(3.95, 4.29, t)) * recoil;
    const h = 0.932 - 0.085 * hurt - 0.32 * buckle + 0.014 * breath - 0.23 * landing - 0.08 * guard;
    const plant = defender.begin(
      h,
      0.23 - 0.46 * hurt,
      -0.14 + 0.79 * hurt - 0.42 * buckle + 0.13 * highGuard - 0.36 * landing,
    );
    const brace = last === 0 ? push : 0;
    const advance = hits[1] ? ease(2.55, 2.89, t) : 0;
    const retreat = hits[1] ? ease(2.91, 3.28, t) : 0;
    const planted = hits[1] ? -0.44 * ease(2.59, 3.31, t) : 0;
    const l = defender.legs[0].place(
      0.29 + brace + 0.16 * recoil + planted + 0.44 * advance,
      0.2 * lift + 0.11 * backstep + 0.11 * Math.sin(Math.PI * advance),
      -0.19,
    );
    const r = defender.legs[1].place(
      -0.26 + brace - 0.15 * recoil + planted + 0.44 * retreat,
      0.42 * lift + 0.086 * Math.sin(Math.PI * retreat),
      0.19,
    );
    plant(h - Math.max(0, l, r));
    for (const leg of defender.legs) leg.solve();
    const { arm, elbow, left, forearm, leftHand, spine } = defender.rig;
    defender.arms(
      arm,
      elbow,
      0.15 - 0.72 * hurt,
      -0.84 + 0.35 * hurt + 0.27 * highGuard,
      0.34 + 0.57 * hurt,
    );
    defender.arms(elbow, defender.rig.hand, 0.62 - 0.55 * hurt, 0.9 - 1.18 * hurt, -0.4 + 0.54 * hurt);
    defender.arms(
      left,
      forearm,
      0.7 - 0.74 * hurt + 0.11 * parry,
      -0.64 + 0.57 * hurt + 0.31 * highGuard + 0.61 * parry,
      -0.23 - 0.53 * hurt,
    );
    defender.arms(
      forearm,
      leftHand,
      1.08 - 0.86 * hurt,
      0.39 - 0.77 * hurt + 0.28 * guard + 0.25 * parry,
      0.24 - 0.82 * hurt,
    );
    defender.rotate(leftHand, side, 0.75 - 0.48 * hurt);
    spine.updateWorldMatrix(true, false);
    defender.toChest.copy(spine.matrixWorld).invert().premultiply(defender.chestBind);
    defender.ink.set(settings.color);
    defender.point.copy(spot);
    defender.tint.set(styles[settings.style].light);
    defender.power.value = burst * 2.1;
  }
  return {
    root,
    hero,
    defender,
    sword,
    sample,
    remember,
    dispose() {
      root.removeFromParent();
      sword.dispose();
      hero.dispose();
      defender.dispose();
    },
  };
}
