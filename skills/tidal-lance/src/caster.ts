import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const ease = T.MathUtils.smoothstep;
const up = new T.Vector3(0, 1, 0),
  lateral = new T.Vector3(0, 0, 1);

// Solve in the space of the actor's parent. Keep the pole on the same side
// of the limb even when a thrust almost straightens the elbow.
function limb(root: T.Object3D, names: string[], pole: T.Vector3) {
  const [a, b, c] = names.map((name) => joint(root, name));
  const A = new T.Vector3(),
    B = new T.Vector3(),
    C = new T.Vector3();
  const direction = new T.Vector3(),
    elbow = new T.Vector3(),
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
  return (target: T.Vector3, plant = false) => {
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
    elbow
      .copy(pole)
      .addScaledVector(direction, -pole.dot(direction))
      .setLength(Math.sqrt(Math.max(0, l1 * l1 - projection * projection)));
    elbow.add(A).addScaledVector(direction, projection);
    aim(a, A, B, elbow);
    b.getWorldPosition(B);
    c.getWorldPosition(C);
    aim(b, B, C, target);
    if (plant)
      c.quaternion.copy(b.getWorldQuaternion(base).invert()).multiply(endPose);
  };
}
function joint(root: T.Object3D, name: string) {
  const bone = root.getObjectByName(name);
  if (!bone?.parent) throw new Error("Missing Quinn joint: " + name);
  return bone;
}

export function createCaster(asset: {
  scene: T.Group;
  animations: T.AnimationClip[];
}) {
  const actor = clone(asset.scene),
    pivot = new T.Group();
  const idle = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!idle) throw new Error("Missing Quinn idle pose");
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(actor, true);
  const scale = 1.91 / (box.max.y - box.min.y);
  pivot.scale.setScalar(scale);
  pivot.rotation.y = 1.09;
  pivot.position.set(-2.13, -1 - box.min.y * scale, 0);
  pivot.add(actor);
  pivot.updateMatrixWorld(true);
  const palm = new T.Vector3();
  const light = { value: 0 },
    tint = new T.Color();
  const suit = new T.MeshStandardMaterial({
    color: 0x8295ab,
    metalness: 0,
    roughness: 0.48,
  });
  // Keep the reflected water light local to the character, including in the
  // independent viewer, where no gallery light rig is available.
  suit.onBeforeCompile = (shader) => {
    shader.uniforms.palm = { value: palm };
    shader.uniforms.pressure = light;
    shader.uniforms.waterTint = { value: tint };
    shader.fragmentShader =
      "uniform vec3 palm,waterTint; uniform float pressure;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      vec3 delta=(viewMatrix*vec4(palm,1.)).xyz+vViewPosition;
      float key=max(0.,dot(normal,normalize(vec3(-.46,.82,.31))));
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      float lit=max(0.,dot(normal,normalize(delta)));
      totalEmissiveRadiance+=vec3(.12,.15,.22)*key+vec3(.14,.34,.56)*rim
        +waterTint*(lit+.08)*pressure/(1.+6.*dot(delta,delta))+.013;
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
    spine = joint(actor, "spine_02"),
    neck = joint(actor, "neck_01");
  const left = limb(
    actor,
    ["thigh_l", "calf_l", "foot_l"],
    new T.Vector3(1, 0, -0.42),
  );
  const right = limb(
    actor,
    ["thigh_r", "calf_r", "foot_r"],
    new T.Vector3(0.65, 0, 0.9),
  );
  const cast = limb(
    actor,
    ["upperarm_r", "lowerarm_r", "hand_r"],
    new T.Vector3(-0.2, -1, 0.76),
  );
  const brace = limb(
    actor,
    ["upperarm_l", "lowerarm_l", "hand_l"],
    new T.Vector3(-0.25, -1, -0.55),
  );
  const hand = joint(actor, "hand_r"),
    middle = joint(actor, "middle_01_r");
  const ankleL = joint(actor, "foot_l").getWorldPosition(new T.Vector3());
  const ankleR = joint(actor, "foot_r").getWorldPosition(new T.Vector3());
  ankleL.set(-1.78, ankleL.y, -0.2);
  ankleR.set(-2.6, ankleR.y, 0.18);
  const wrist = new T.Vector3(),
    target = new T.Vector3(),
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
  // Always start from the sampled resting pose, including seeks and replay.
  const pose = [
    hip,
    spine,
    neck,
    hand,
    ...["l", "r"].flatMap((side) =>
      ["thigh", "calf", "foot", "upperarm", "lowerarm"].map((n) =>
        joint(actor, n + "_" + side),
      ),
    ),
  ].map((bone) => ({ bone, rotation: bone.quaternion.clone() }));
  const rest = hip.position.clone();
  return {
    pivot,
    palm,
    tint,
    update(p: number) {
      for (const { bone, rotation } of pose) bone.quaternion.copy(rotation);
      hip.position.copy(rest);
      const load = ease(p, 0, 0.43) * (1 - ease(p, 0.44, 0.635));
      const push = ease(p, 0.437, 0.62) * (1 - ease(p, 2.05, 2.91));
      const recoil =
        Math.exp(-(((p - 0.72) / 0.088) ** 2)) +
        0.54 * Math.exp(-(((p - 1.63) / 0.1) ** 2));
      const stance = ease(p, 0.06, 0.46) * (1 - ease(p, 2.25, 3.14));
      const breath = 0.012 * Math.sin((2 * Math.PI * p) / 3.2);
      hip.getWorldPosition(hips);
      hips.x += 0.065 + 0.119 * push - 0.116 * load - 0.037 * recoil;
      hips.y += breath - 0.092 - 0.095 * stance - 0.038 * load;
      hip.position.copy(hip.parent!.worldToLocal(hips));
      rotate(spine, up, -0.37 * load + 0.91 * push);
      rotate(spine, lateral, 0.22 * load - 0.32 * push + 0.135 * recoil);
      rotate(neck, up, 0.34 + 0.32 * load - 0.8 * push);
      rotate(neck, lateral, -0.13 * load + 0.21 * push);
      left(ankleL, true);
      right(ankleR, true);
      wrist.set(
        -1.99 - 0.12 * load + 0.77 * push - 0.085 * recoil,
        -0.025 + 0.18 * load + 0.326 * push + breath,
        0.32 - 0.167 * push,
      );
      cast(wrist);
      rotate(hand, lateral, 0.77 * push + 0.48 * load);
      brace(
        target.set(
          -1.82 + 0.09 * load + 0.34 * push,
          -0.04 + 0.23 * load + 0.29 * push,
          -0.24 + 0.16 * load + 0.25 * push,
        ),
      );
      hand.getWorldPosition(palm);
      palm.lerp(middle.getWorldPosition(target), 0.55);
      light.value = 0.09 + 0.9 * load + 0.56 * push + 0.46 * recoil;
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
