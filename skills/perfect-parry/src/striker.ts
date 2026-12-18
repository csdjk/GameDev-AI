import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const rad = Math.PI / 180;
const ease = T.MathUtils.smoothstep;
const forward = new T.Vector3(1, 0, 0),
  up = new T.Vector3(0, 1, 0),
  lateral = new T.Vector3(0, 0, 1);

// Solve in the space of the actor's parent. Keep the pole on the same side
// of the limb while stepping and rising onto the toes.
function leg(root: T.Object3D, names: string[], pole: T.Vector3) {
  const [a, b, c] = names.map((name) => joint(root, name));
  const A = new T.Vector3(),
    B = new T.Vector3(),
    C = new T.Vector3();
  const direction = new T.Vector3(),
    knee = new T.Vector3(),
    from = new T.Vector3(),
    to = new T.Vector3();
  const base = new T.Quaternion(),
    turn = new T.Quaternion();
  const l1 = a.getWorldPosition(A).distanceTo(b.getWorldPosition(B));
  const l2 = c.getWorldPosition(C).distanceTo(B);
  const endPose = c.getWorldQuaternion(new T.Quaternion());
  function aim(
    bone: T.Object3D,
    start: T.Vector3,
    end: T.Vector3,
    target: T.Vector3,
  ) {
    bone.parent!.getWorldQuaternion(base);
    turn.setFromUnitVectors(
      from.subVectors(end, start).normalize(),
      to.subVectors(target, start).normalize(),
    );
    turn.multiply(base).premultiply(base.invert());
    bone.quaternion.premultiply(turn);
  }
  return (target: T.Vector3, roll: number, turnOut: number) => {
    a.getWorldPosition(A);
    b.getWorldPosition(B);
    direction.subVectors(target, A);
    const d = T.MathUtils.clamp(
      direction.length(),
      Math.abs(l1 - l2) + 0.001,
      l1 + l2 - 0.002,
    );
    direction.normalize();
    const projection = (d * d + l1 * l1 - l2 * l2) / (2 * d);
    knee
      .copy(pole)
      .addScaledVector(direction, -pole.dot(direction))
      .setLength(Math.sqrt(Math.max(0, l1 * l1 - projection * projection)));
    knee.add(A).addScaledVector(direction, projection);
    aim(a, A, B, knee);
    b.getWorldPosition(B);
    c.getWorldPosition(C);
    aim(b, B, C, target);
    c.quaternion
      .copy(endPose)
      .premultiply(turn.setFromAxisAngle(up, turnOut))
      .premultiply(turn.setFromAxisAngle(lateral, roll))
      .premultiply(b.getWorldQuaternion(base).invert());
  };
}
function joint(root: T.Object3D, name: string) {
  const bone = root.getObjectByName(name);
  if (!bone?.parent) throw new Error("Missing Quinn joint: " + name);
  return bone;
}

export function createStriker(
  asset: {
    scene: T.Group;
    animations: T.AnimationClip[];
  },
  motion = parryMotion,
) {
  const actor = clone(asset.scene),
    pivot = new T.Group();
  const idle = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!idle) throw new Error("Missing Quinn idle pose");
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(actor, true);
  const scale = 1.97 / (box.max.y - box.min.y);
  pivot.scale.setScalar(scale);
  pivot.rotation.y = 1.19;
  pivot.position.set(-1.48, -1.08 - box.min.y * scale, 0);
  pivot.add(actor);
  pivot.updateMatrixWorld(true);
  const palm = new T.Vector3();
  const light = { value: 0 },
    tint = new T.Color();
  const suit = new T.MeshStandardMaterial({
    color: 0x526488,
    metalness: 0,
    roughness: 0.48,
  });
  // Keep the blade light local to the character, including in the
  // independent viewer, where no gallery light rig is available.
  suit.onBeforeCompile = (shader) => {
    shader.uniforms.palm = { value: palm };
    shader.uniforms.flash = light;
    shader.uniforms.bladeTint = { value: tint };
    shader.fragmentShader =
      "uniform vec3 palm,bladeTint; uniform float flash;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      vec3 delta=(viewMatrix*vec4(palm,1.)).xyz+vViewPosition;
      float key=max(0.,dot(normal,normalize(vec3(-.46,.82,.31))));
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      float lit=max(0.,dot(normal,normalize(delta)));
      totalEmissiveRadiance+=vec3(.12,.15,.22)*key+vec3(.14,.34,.56)*rim
        +bladeTint*(lit+.08)*flash/(1.+6.*dot(delta,delta))+.013;
      `,
      );
  };
  const rigs = new Set<T.Skeleton>();
  actor.traverse((node) => {
    if (node instanceof T.Mesh) {
      node.material = suit;
      node.frustumCulled = false;
    }
    if (node instanceof T.SkinnedMesh) rigs.add(node.skeleton);
  });
  const hip = joint(actor, "pelvis"),
    spine = ["spine_01", "spine_02", "spine_03", "spine_04", "spine_05"].map(
      (n) => joint(actor, n),
    );
  const neck = joint(actor, "neck_01"),
    head = joint(actor, "head");
  const shoulder = joint(actor, "clavicle_r"),
    arm = joint(actor, "upperarm_r"),
    forearm = joint(actor, "lowerarm_r"),
    hand = joint(actor, "hand_r");
  const twistNear = joint(actor, "lowerarm_twist_01_r"),
    twistFar = joint(actor, "lowerarm_twist_02_r");
  const backHand = joint(actor, "hand_l");
  const left = leg(
    actor,
    ["thigh_l", "calf_l", "foot_l"],
    new T.Vector3(1, 0, -0.38),
  );
  const right = leg(
    actor,
    ["thigh_r", "calf_r", "foot_r"],
    new T.Vector3(0.88, 0, 0.51),
  );
  const freeArm = joint(actor, "upperarm_l"),
    freeForearm = joint(actor, "lowerarm_l");
  const ankleL = joint(actor, "foot_l").getWorldPosition(new T.Vector3());
  const ankleR = joint(actor, "foot_r").getWorldPosition(new T.Vector3());
  const toe = joint(actor, "ball_r");
  const rearTurn = 0.44;
  const toeOffset = toe
    .getWorldPosition(new T.Vector3())
    .sub(ankleR)
    .applyAxisAngle(up, rearTurn);
  const rolledOffset = new T.Vector3();
  ankleL.set(-0.764, ankleL.y - 0.004, -0.18);
  ankleR.set(-1.976, ankleR.y, 0.17);
  const target = new T.Vector3(),
    hips = new T.Vector3();
  const q = new T.Quaternion(),
    basis = new T.Quaternion();
  function rotate(bone: T.Object3D, axis: T.Vector3, radians: number) {
    bone.parent!.getWorldQuaternion(basis);
    q.setFromAxisAngle(axis, radians)
      .multiply(basis)
      .premultiply(basis.invert());
    bone.quaternion.premultiply(q);
  }
  const pose = [
    hip,
    ...spine,
    neck,
    head,
    shoulder,
    backHand,
    toe,
    twistNear,
    twistFar,
    ...["thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r"].map((n) =>
      joint(actor, n),
    ),
  ].map((bone) => ({ bone, rotation: bone.quaternion.clone() }));
  const rest = hip.position.clone();

  // A tapered grip runs across the curled fingers from little finger to index.
  // The axis and grip centre are in Quinn's right hand space.
  const handle = new T.Vector3(0.0745, -0.0291, 0.0013);
  const shaft = new T.Vector3(0.269, 0.029, -0.963).normalize();
  const ridge = forward.clone().negate().projectOnPlane(shaft).normalize();
  const palmFrame = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(
      shaft,
      ridge,
      new T.Vector3().crossVectors(shaft, ridge),
    ),
  );
  const fist = palmFrame.invert();
  function curl(
    digit: string,
    proximal: number,
    middle: number,
    tip: number,
    splay: number,
  ) {
    const base = joint(actor, digit + "_01_r");
    base.rotateZ(proximal);
    base.rotateY(splay);
    joint(actor, digit + "_02_r").rotateZ(middle);
    joint(actor, digit + "_03_r").rotateZ(tip);
  }
  curl("index", -0.715, -1.17, -0.91, -0.047);
  curl("middle", -0.919, -1.02, -0.927, 0.006);
  curl("ring", -0.837, -1.003, -0.98, -0.011);
  curl("pinky", -0.608, -0.745, -0.92, -0.281);
  joint(actor, "thumb_01_r").rotateZ(-0.354).rotateY(0.384).rotateX(0.144);
  joint(actor, "thumb_02_r").rotateZ(0.086).rotateY(-0.716);
  joint(actor, "thumb_03_r").rotateZ(0.023).rotateY(-0.122);
  // The free hand opens for balance and closes as it returns to guard.
  const fingers = ["index", "middle", "ring", "pinky"].flatMap((digit, i) =>
    [1, 2, 3].map((segment) => {
      const bone = joint(actor, digit + "_0" + segment + "_l");
      const open = bone.quaternion.clone();
      const closed = bone
        .rotateZ(-(segment === 1 ? 0.58 + i * 0.052 : 1.04))
        .quaternion.clone();
      return { bone, open, closed };
    }),
  );
  const blade = new T.Vector3(),
    edge = new T.Vector3();

  // Solve from the shoulder to the fingers. Swing, elbow flexion and wrist
  // extension have independent accents. The sword inherits the actual fist pose.
  const planeRotation = new T.Quaternion();
  function swing(a: number, phase: number) {
    const release = Math.max(phase, 0);
    const recoil = Math.sin(93 * release) * Math.exp(-23 * release);
    const swingAngle = (motion.pitch(a) + 1.63 * recoil) * rad,
      cock = (motion.wrist(a) + 0.78 * recoil) * rad;
    const flex = motion.bend(a) * rad,
      flare = motion.elbowOut(a) * rad;
    planeRotation
      .setFromAxisAngle(up, -motion.yaw(a) * rad)
      .multiply(q.setFromAxisAngle(forward, motion.plane(a) * rad));
    arm.quaternion
      .copy(shoulder.getWorldQuaternion(basis).invert())
      .multiply(planeRotation)
      .multiply(q.setFromAxisAngle(lateral, swingAngle - cock))
      .multiply(q.setFromAxisAngle(forward, -flare))
      .multiply(q.setFromAxisAngle(lateral, -flex));
    forearm.quaternion.setFromAxisAngle(lateral, flex);
    hand.quaternion
      .setFromAxisAngle(forward, flare)
      .multiply(q.setFromAxisAngle(lateral, cock))
      .multiply(fist);
    // Quinn skins the forearm to two twist bones. Share pronation along
    // their length instead of concentrating all of it at the cuff.
    const turn = flare + 0.34;
    twistNear.rotateX((turn * 2) / 3);
    twistFar.rotateX(turn / 3);
    hand.localToWorld(palm.copy(handle));
    hand.getWorldQuaternion(basis);
    blade.copy(shaft).applyQuaternion(basis);
    edge.copy(ridge).applyQuaternion(basis);
  }

  function torso(a: number, load: number, push: number, give: number) {
    const turn = motion.pelvisTurn(a) * rad,
      chest = motion.shoulderTurn(a) * rad;
    const pitchDown = motion.lean(a) * rad;
    hip.getWorldPosition(hips);
    hips.x += motion.shift(a);
    hips.y -= motion.drop(a);
    hips.z += 0.081 * load - 0.067 * push;
    hip.position.copy(hip.parent!.worldToLocal(hips));
    rotate(hip, up, turn);
    for (const segment of spine) {
      rotate(segment, up, (chest - turn) / spine.length);
      rotate(segment, lateral, -pitchDown / spine.length);
      rotate(
        segment,
        forward,
        (0.13 * load - 0.1 * push - 0.095 * give) / spine.length,
      );
    }
    rotate(shoulder, up, motion.reach(a));
    rotate(shoulder, forward, -motion.lift(a));
    rotate(neck, up, (0.38 - chest) * 0.66);
    rotate(head, up, (0.38 - chest) * 0.32);
    rotate(neck, lateral, pitchDown * 0.534);
    rotate(head, lateral, pitchDown * 0.203 - 0.058 * give);
  }

  function stepAndPlant(a: number) {
    const step = motion.step(a);
    target.copy(ankleL);
    target.x -= 0.573 * (1 - step);
    target.y +=
      Math.sin(step * Math.PI) *
      (0.137 - 0.077 * ease(motion.phase(a), 0, 0.38));
    left(target, 0.105 * Math.sin(step * Math.PI), 0.08);
    const heel = motion.heel(a);
    // Roll about the toe while the ankle rises. Keep the toe planted.
    target
      .copy(ankleR)
      .add(toeOffset)
      .sub(rolledOffset.copy(toeOffset).applyAxisAngle(lateral, -heel));
    right(target, -heel, rearTurn);
    rotate(toe, lateral, heel);
  }

  function counterSwing(time: number, a: number, load: number, push: number) {
    freeArm.quaternion
      .copy(freeArm.parent!.getWorldQuaternion(basis).invert())
      .multiply(q.setFromAxisAngle(up, rad * motion.freeYaw(time)))
      .multiply(q.setFromAxisAngle(lateral, -rad * motion.freeDrop(time)))
      .multiply(q.setFromAxisAngle(forward, rad * motion.freeRoll(time)))
      .multiply(q.setFromAxisAngle(lateral, Math.PI));
    freeForearm.quaternion.setFromAxisAngle(
      lateral,
      rad * motion.freeBend(time),
    );
    backHand.rotateX(0.37 * load - 0.46 * push);
    const close =
      0.89 -
      0.71 * ease(a, -0.352, -0.156) +
      0.62 * ease(a, -0.11, -0.004) -
      0.54 * ease(a, 0.02, 0.196) +
      0.63 * ease(a, 0.39, 0.952);
    for (const { bone, open, closed } of fingers)
      bone.quaternion.slerpQuaternions(open, closed, close);
  }

  return {
    pivot,
    palm,
    tint,
    blade,
    edge,
    update(time: number) {
      const a = motion.phase(time);
      for (const { bone, rotation } of pose) bone.quaternion.copy(rotation);
      hip.position.copy(rest);
      const load = ease(a, -0.42, -0.225) * (1 - ease(a, -0.146, -0.01));
      const push = ease(a, -0.167, 0.012) * (1 - ease(a, 0.52, 1.126));
      const give = ease(a, 0, 0.071) * (1 - ease(a, 0.091, 0.29));
      torso(time, load, push, give);
      stepAndPlant(time);
      counterSwing(time, a, load, push);
      swing(time, a);
      light.value =
        0.117 + 0.54 * load + 0.51 * push + 2.15 * Math.exp(-Math.abs(a) * 14);
    },
    dispose() {
      pivot.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
      for (const rig of rigs) rig.dispose();
      suit.dispose();
    },
  };
}

// Shape-preserving cubic interpolation. Each channel keeps its own timing.
// At extrema the tangent is zero, elsewhere the motion runs through the key.
export function curve(keys: [number, number][], contactSlope?: number) {
  const slope = keys
    .slice(1)
    .map(([t, y], i) => (y - keys[i][1]) / (t - keys[i][0]));
  const velocity = keys.map((_, i) => {
    if (i === 0 || i === keys.length - 1) return 0;
    const a = slope[i - 1],
      b = slope[i];
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  return (time: number) => {
    if (time <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1] = keys[i];
      if (time > t1) continue;
      const [t0, v0] = keys[i - 1];
      const dt = t1 - t0,
        u = (time - t0) / dt;
      // A collision can change velocity discontinuously at a = 0.
      const incoming =
        t1 === 0 && contactSlope !== undefined ? contactSlope : velocity[i];
      return (
        v0 +
        (v1 - v0) * u * u * (3 - 2 * u) +
        dt * u * (1 - u) * ((1 - u) * velocity[i - 1] - u * incoming)
      );
    }
    return keys[keys.length - 1][1];
  };
}

// [seconds from impact, value]. Time excludes hit stop. Angles are in
// degrees unless noted. Each track settles before the shortest loop ends.
// prettier-ignore
const parryMotion = {
  // Shared rig channels. The parry clock is already relative to contact.
  phase: (a: number) => a,
  step: (a: number) => ease(a, -0.226, -0.035) * (1 - ease(a, 0.61, 0.957)),
  heel: (a: number) => 0.56 * ease(a, -0.153, 0.018) * (1 - ease(a, 0.34, 0.734)),

  // Blade angle, tilt of the cutting plane, then turn about world up.
  // Keep accelerating into the target, brake only after contact.
  pitch: curve([
    [-0.42, 43], [-0.362, 37], [-0.249, 114], [-0.137, 147.5], [-0.087, 137.6], [-0.05, 110.7],
    [-0.016, 47], [0, 7], [0.012, 0], [0.081, -14.5], [0.157, -23.5], [0.302, -17], [0.49, -21],
    [0.616, -18], [0.792, 4], [1.032, 53], [1.176, 44], [1.34, 43],
  ], -2670),
  plane: curve([
    [-0.42, 12], [-0.29, 22], [-0.17, 7.2], [-0.1, -21.2], [-0.046, -39], [-0.016, -47], [0, -59],
    [0.036, -37], [0.086, -29.1], [0.195, -40.9], [0.372, -28], [0.58, -32], [0.793, -17],
    [0.953, 6], [1.13, 18], [1.34, 12],
  ]),
  yaw: curve([
    [-0.42, 8], [-0.352, 22], [-0.19, 22], [-0.125, 1.6], [-0.05, -4.9], [0, -4.7], [0.06, 10],
    [0.176, 25.6], [0.291, 20], [0.664, 40], [0.908, 26], [1.176, 12], [1.34, 8],
  ]),

  // Extension, bend and elbow flare (degrees).
  wrist: curve([
    [-0.42, 62], [-0.34, 71], [-0.26, 65], [-0.135, 79], [-0.069, 80.4], [-0.031, 66.8],
    [-0.012, 55], [0, 41.2], [0.016, 43.9], [0.092, 45.5], [0.215, 48], [0.36, 56], [0.563, 58],
    [0.698, 51], [0.945, 67], [1.094, 57], [1.34, 62],
  ]),
  bend: curve([
    [-0.42, 58], [-0.315, 83], [-0.215, 119], [-0.129, 114.8], [-0.068, 76.9], [-0.025, 48.1],
    [0.004, 9], [0.029, 22], [0.143, 17.5], [0.312, 26], [0.459, 24], [0.705, 49], [0.856, 77],
    [1.031, 71], [1.34, 58],
  ]),
  elbowOut: curve([
    [-0.42, 25], [-0.358, 49], [-0.242, 71], [-0.155, 69.2], [-0.097, 52.3], [-0.047, 34.1],
    [-0.012, 17], [0.031, 19], [0.18, 39.8], [0.375, 36], [0.636, 51], [0.79, 39], [1.008, 39],
    [1.34, 25],
  ]),

  // Pelvis translation in stage units. Rotation starts in the hips, then the chest.
  shift: curve([
    [-0.42, 0.012], [-0.226, -0.2], [-0.145, -0.105], [-0.04, 0.212], [0.039, 0.414],
    [0.15, 0.362], [0.282, 0.379], [0.473, 0.292], [0.79, -0.02], [0.941, -0.057], [1.24, 0.045],
    [1.34, 0.012],
  ]),
  drop: curve([
    [-0.42, 0.134], [-0.211, 0.268], [-0.095, 0.17], [-0.025, 0.226], [0.06, 0.351],
    [0.171, 0.299], [0.274, 0.334], [0.63, 0.219], [0.81, 0.207], [1.051, 0.117], [1.234, 0.153],
    [1.34, 0.134],
  ]),
  pelvisTurn: curve([
    [-0.42, -3], [-0.242, -26], [-0.165, -13], [-0.038, 16], [0.065, 21], [0.29, 20], [0.62, 5],
    [0.98, -11], [1.22, 0], [1.34, -3],
  ]),
  shoulderTurn: curve([
    [-0.42, 1], [-0.205, -53], [-0.128, -39], [-0.069, 1], [-0.01, 41], [0.036, 60], [0.163, 63],
    [0.375, 44], [0.583, 22], [0.876, -11], [1.18, 5], [1.34, 1],
  ]),
  lean: curve([
    [-0.42, 10], [-0.295, 13], [-0.187, -6], [-0.118, 3], [-0.009, 32], [0.061, 45], [0.186, 36],
    [0.304, 39], [0.608, 19], [0.882, 6], [1.148, 9], [1.34, 10],
  ]),

  // Collarbone protraction and elevation (radians).
  reach: curve([
    [-0.42, 0.05], [-0.19, -0.16], [-0.071, 0.12], [0.016, 0.29], [0.19, 0.26], [0.53, 0.16],
    [0.905, -0.13], [1.34, 0.05],
  ]),
  lift: curve([
    [-0.42, 0.04], [-0.32, -0.04], [-0.144, 0.51], [-0.068, 0.37], [0.01, 0.08], [0.144, -0.13],
    [0.381, -0.068], [0.73, -0.066], [1.09, 0.1], [1.34, 0.04],
  ]),

  // Free arm sweeps around the ribs, then folds back into guard.
  freeYaw: curve([
    [-0.42, 48], [-0.312, 32], [-0.159, 4], [-0.105, 22], [-0.024, 132], [0.061, 160],
    [0.257, 142], [0.446, 123], [0.631, 87], [0.919, 28], [1.23, 53], [1.34, 48],
  ]),
  freeDrop: curve([
    [-0.42, 54], [-0.32, 42], [-0.154, 14], [-0.068, 33], [0.019, 24], [0.212, 26], [0.499, 47],
    [0.584, 64], [0.862, 50], [1.34, 54],
  ]),
  freeRoll: curve([
    [-0.42, 38], [-0.23, 8], [-0.14, -14], [-0.058, -27], [0.072, -63], [0.41, -38], [0.67, 27],
    [1.03, 38],
  ]),
  freeBend: curve([
    [-0.42, 128], [-0.271, 83], [-0.135, 24], [-0.048, 47], [0.045, 13], [0.265, 24], [0.44, 38],
    [0.713, 93], [1, 123], [1.34, 128],
  ]),
};
