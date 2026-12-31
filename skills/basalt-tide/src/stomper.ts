import * as T from "three";
import type { QuinnCast } from "../../instanced-grass/src/quinn-npr";

export const stompDuration = 4.5;

// A planted back foot carries the weight while the front knee lifts. Targets
// are authored relative to the caster, independent of the gallery orbit.
export const origin = -4.05;
export const stamp = 0.17;
export function createStomper(asset: QuinnCast) {
  const light = { value: 0 }, color = new T.Color(), palm = new T.Vector3();
  const { actor, dispose: disposeActor } = asset.instantiate({
    uniforms: { lavaTint: { value: color }, radiance: light, fist: { value: palm } },
    declarations: "uniform vec3 lavaTint, fist; uniform float radiance;",
    fragment: `
      vec3 delta=(viewMatrix*vec4(fist,1.)).xyz+vViewPosition;
      float rim=pow(1.-abs(dot(normal,eye)),2.);
      float bounce=max(0.,dot(normal,mat3(viewMatrix)*normalize(vec3(.86,-.45,-.13))));
      float glow=.44/(1.+17.*dot(delta,delta));
      outgoingLight+=lavaTint*radiance*(.53*bounce+glow+.43*rim*bounce);
    `,
  });
  const root = new T.Group();
  const idle = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!idle) throw new Error("Quinn is missing the Idle pose");
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(actor, true);
  const scale = 2.15 / (bounds.max.y - bounds.min.y);
  actor.scale.multiplyScalar(scale);
  actor.position.y -= bounds.min.y * scale;
  actor.rotation.y += 1.17;
  root.add(actor);
  root.position.set(origin, 0, 0.22);
  root.updateMatrixWorld(true);

  const joint = (name: string) => {
    const bone = actor.getObjectByName(name);
    if (!bone?.parent) throw new Error("Missing Quinn joint: " + name);
    return bone;
  };
  const v = () => new T.Vector3();
  const hip = joint("pelvis"),
    spine = joint("spine_02"),
    neck = joint("neck_01");
  const restHip = root.worldToLocal(hip.getWorldPosition(v()));
  const restSpine = spine.quaternion.clone(),
    restNeck = neck.quaternion.clone();
  const basis = new T.Quaternion(),
    rotation = new T.Quaternion(),
    turn = new T.Quaternion();
  const up = new T.Vector3(0, 1, 0),
    side = new T.Vector3(0, 0, 1);
  function lean(
    bone: T.Object3D,
    rest: T.Quaternion,
    yaw: number,
    roll: number,
  ) {
    bone.parent!.getWorldQuaternion(basis);
    rotation
      .setFromAxisAngle(up, yaw)
      .premultiply(turn.setFromAxisAngle(side, roll));
    bone.quaternion
      .copy(rotation.multiply(basis).premultiply(basis.invert()))
      .multiply(rest);
  }
  // Store each segment's rest direction once. Solve the bend in the plane
  // of the pole and the target, then restore the sole's initial orientation.
  function chain(names: string[], pole: T.Vector3, plant = false) {
    const [a, b, c] = names.map(joint);
    const A = a.getWorldPosition(v()),
      B = b.getWorldPosition(v()),
      C = c.getWorldPosition(v());
    const first = B.clone().sub(A),
      second = C.clone().sub(B);
    const l = first.length(),
      m = second.length();
    first.normalize();
    second.normalize();
    const qa = a.getWorldQuaternion(new T.Quaternion()),
      qb = b.getWorldQuaternion(new T.Quaternion());
    const qc = c.getWorldQuaternion(new T.Quaternion());
    const axis = v(),
      mid = v(),
      end = v();
    return (x: number, y: number, z: number) => {
      a.getWorldPosition(A);
      axis.subVectors(root.localToWorld(end.set(x, y, z)), A);
      const d = T.MathUtils.clamp(
        axis.length(),
        Math.abs(l - m) + 0.001,
        l + m - 0.002,
      );
      axis.normalize();
      const along = (d * d + l * l - m * m) / (2 * d);
      mid
        .copy(pole)
        .addScaledVector(axis, -pole.dot(axis))
        .setLength(Math.sqrt(Math.max(0, l * l - along * along)))
        .addScaledVector(axis, along);
      end.copy(axis).multiplyScalar(d).sub(mid).normalize();
      a.parent!.getWorldQuaternion(basis);
      a.quaternion
        .setFromUnitVectors(first, mid.normalize())
        .multiply(qa)
        .premultiply(basis.invert());
      a.getWorldQuaternion(basis);
      b.quaternion
        .setFromUnitVectors(second, end)
        .multiply(qb)
        .premultiply(basis.invert());
      if (plant)
        c.quaternion.copy(qc).premultiply(b.getWorldQuaternion(basis).invert());
    };
  }
  const left = chain(
    ["thigh_l", "calf_l", "foot_l"],
    new T.Vector3(1, 0, -0.32),
    true,
  );
  const right = chain(
    ["thigh_r", "calf_r", "foot_r"],
    new T.Vector3(0.83, 0, 0.75),
    true,
  );
  const strike = chain(
    ["upperarm_r", "lowerarm_r", "hand_r"],
    new T.Vector3(-0.44, -0.91, 0.77),
  );
  const guard = chain(
    ["upperarm_l", "lowerarm_l", "hand_l"],
    new T.Vector3(-0.69, -0.72, -0.39),
  );
  const hand = joint("hand_r"),
    restHand = hand.quaternion.clone();
  const knuckle = joint("middle_01_r");
  // In Quinn's idle stance the forward sole is 4.7 mm higher than the support foot.
  const soleL =
    root.worldToLocal(joint("foot_l").getWorldPosition(v())).y - 0.0047;
  const soleR = root.worldToLocal(joint("foot_r").getWorldPosition(v())).y;
  const shift = v();
  const ease = T.MathUtils.smoothstep;
  return {
    root,
    color,
    palm,
    update(t: number, heat: number) {
      // The anticipation wraps around the loop instead of delaying eruption.
      const load = ease(t, 3.83, 4.46) + 1 - ease(t, 0.025, stamp);
      const down = ease(t, 0.025, stamp) * (1 - ease(t, 3.62, 4.16));
      const recoil = ease(t, 1.27, 1.66) * (1 - ease(t, 1.66, 1.825));
      const finish = ease(t, 1.69, 1.82) * (1 - ease(t, 1.92, 2.52));
      const push =
        ease(t, 0.15, 0.305) * (1 - ease(t, 2.22, 3.14)) - 0.56 * recoil;
      const shock = Math.exp(-(((t - 0.224) / 0.103) ** 2));
      const brace = ease(t, 0.22, 0.62) * (1 - ease(t, 2.41, 3.55));
      const pulse =
        Math.exp(-(((t - 0.41) / 0.095) ** 2)) +
        0.74 * Math.exp(-(((t - 0.96) / 0.14) ** 2)) +
        0.88 * Math.exp(-(((t - 1.91) / 0.08) ** 2));
      const breath = 0.015 * Math.cos((t * Math.PI * 2) / stompDuration);
      shift.copy(restHip);
      shift.x +=
        -0.164 * load +
        0.094 * down +
        0.062 * push -
        0.038 * pulse -
        0.145 * recoil +
        0.058 * finish;
      shift.y +=
        -0.093 +
        0.059 * load -
        0.152 * down -
        0.11 * shock +
        0.036 * brace -
        0.074 * recoil -
        0.069 * finish +
        breath;
      hip.position.copy(hip.parent!.worldToLocal(root.localToWorld(shift)));
      lean(
        spine,
        restSpine,
        -0.51 * load + 0.53 * push,
        0.16 * load -
          0.65 * push -
          0.13 * shock +
          0.21 * brace +
          0.085 * pulse -
          0.18 * finish,
      );
      lean(
        neck,
        restNeck,
        0.3 + 0.4 * load - 0.48 * push,
        -0.18 * load + 0.28 * push,
      );
      left(0.21 + 0.23 * down + 0.065 * load, soleL + 0.45 * load, -0.15);
      right(-0.37, soleR, 0.18);
      strike(
        0.11 -
          0.36 * load +
          0.99 * push -
          0.092 * pulse -
          0.31 * recoil +
          0.124 * finish,
        1.06 +
          0.57 * load -
          0.28 * shock +
          0.24 * brace +
          0.19 * recoil -
          0.22 * finish +
          breath -
          0.051 * pulse,
        0.44 - 0.23 * push + 0.17 * recoil,
      );
      guard(
        0.39 + 0.13 * load - 0.79 * push + 0.43 * recoil,
        1.12 + 0.36 * load - 0.19 * push + 0.28 * recoil + breath,
        -0.32 - 0.11 * push,
      );
      lean(hand, restHand, 0, 0.48 * load + 1.17 * push);
      hand.getWorldPosition(palm).lerp(knuckle.getWorldPosition(shift), 0.53);
      light.value =
        heat *
        (0.71 * load +
          1.51 * shock +
          0.78 * push +
          0.22 * brace +
          0.41 * pulse +
          0.91 * recoil +
          0.6 * finish);
    },
    dispose() {
      root.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
      disposeActor();
    },
  };
}
