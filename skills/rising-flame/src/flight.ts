import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import type { Shard } from "./fracture";
import { FPS } from "./pose";

// The first few centimetres belong to the entire shell. Keep the pieces in
// register as the sword lifts it, even if the pause is switched off.
export const release = 0.78;
const steps = 4;
const dt = 1 / (FPS * steps);
const down = new T.Vector3(0, -1, 0);
const spinAxis = new T.Vector3(0.31, -0.33, 0.89).normalize();
const lift = new T.Vector3(-0.027, 0.071, -0.018);

function windup(t: number, center: T.Vector3, p: T.Vector3, q: T.Quaternion) {
  const u = T.MathUtils.clamp(t / release, 0, 1);
  q.setFromAxisAngle(spinAxis, 0.027 * u);
  p.copy(center).applyQuaternion(q).addScaledVector(lift, u);
}

// Trace every support point of the tumbling solid. The shadow and the
// mesh both rest on the actual lowest corner, even on an asymmetric cut.
function support(shard: Shard) {
  const { position } = shard.geometry.attributes;
  const local = new T.Vector3();
  const inverse = new T.Quaternion();
  return (q: T.Quaternion, arm?: T.Vector3) => {
    local.copy(down).applyQuaternion(inverse.copy(q).invert());
    let v = -Infinity,
      index = 0;
    for (let i = 0; i < position.count; i++) {
      const d = local.x * position.getX(i) + local.y * position.getY(i) + local.z * position.getZ(i);
      if (d > v) {
        v = d;
        index = i;
      }
    }
    arm?.fromBufferAttribute(position, index).applyQuaternion(q);
    return v;
  };
}

// Keep a small collision proxy inside each piece. Start with coincident
// fracture faces and ease in the proxies as the cells leave the assembly.
function scatter(shards: Shard[], origin: T.Vector3, direction: T.Vector3) {
  const rand = random(1729);
  const pieces = shards.map((shard) => {
    const { center, geometry } = shard;
    const bottom = support(shard);
    const p = new T.Vector3(),
      q = new T.Quaternion();
    windup(release, center, p, q);
    p.add(origin);
    const v = new T.Vector3(
      8.8 * center.x + 2.15 * (rand() - 0.5) + direction.x * 1.82,
      3.97 + 2.64 * center.y + 1.3 * (rand() - 0.5),
      10.5 * center.z + 1.65 * (rand() - 0.5) - 0.56,
    );
    const spin = new T.Vector3(rand() - 0.5, rand() - 0.5, 0.84 * rand() - 0.2).setLength(
      3.85 + rand() * 4.2,
    );
    geometry.computeBoundingSphere();
    const radius = geometry.boundingSphere!.radius;
    const path = [{ p: p.clone(), q: q.clone() }];
    return { center, p, q, v, spin, bottom, path, size: radius * 0.62, inertia: 0.42 * radius ** 2 };
  });
  const arm = new T.Vector3(),
    accel = new T.Vector3(),
    axis = new T.Vector3(),
    rotation = new T.Quaternion();
  // Integrate once at 120 Hz. Store absolute poses for frame stepping,
  // direct seeks, hit-stop toggles and playback at different rates.
  for (let step = 1; step <= 1.65 / dt; step++) {
    for (const { p, q, v, spin } of pieces) {
      v.y -= 12.4 * dt;
      v.x *= 1 - 2.64 * dt;
      v.z *= 1 - 1.86 * dt;
      p.addScaledVector(v, dt);
      const speed = spin.length();
      if (speed > 1e-5)
        q.premultiply(rotation.setFromAxisAngle(axis.copy(spin).normalize(), speed * dt)).normalize();
    }
    const solid = ease(0, 0.16, step * dt);
    for (let i = 1; i < pieces.length; i++)
      for (let j = 0; j < i; j++) {
        const a = pieces[i],
          b = pieces[j];
        const distance = axis.subVectors(b.p, a.p).length();
        const depth = solid * (a.size + b.size) - distance;
        if (depth <= 0 || distance < 1e-5) continue;
        axis.divideScalar(distance);
        const push = Math.max(0, accel.subVectors(a.v, b.v).dot(axis)) * 0.59;
        a.v.addScaledVector(axis, -push);
        b.v.addScaledVector(axis, push);
        a.p.addScaledVector(axis, -depth * 0.5);
        b.p.addScaledVector(axis, depth * 0.5);
      }
    for (const { p, q, v, spin, bottom, path, inertia } of pieces) {
      const floor = bottom(q, arm);
      if (p.y < floor) {
        p.y = floor;
        const speed = accel.crossVectors(spin, arm).y + v.y;
        if (speed < 0) {
          const jump =
            (-(speed < -0.85 ? 1.31 : 1.02) * speed) / (1 + (arm.x * arm.x + arm.z * arm.z) / inertia);
          v.y += jump;
          spin.x -= (arm.z * jump) / inertia;
          spin.z += (arm.x * jump) / inertia;
        }
        spin.multiplyScalar(0.76);
        v.x *= 0.73;
        v.z *= 0.73;
        if (v.lengthSq() < 0.008 && spin.lengthSq() < 0.014) {
          v.setScalar(0);
          spin.setScalar(0);
        }
      }
      path.push({ p: p.clone(), q: q.clone() });
    }
  }
  return pieces;
}

export function bakeFlight(shards: Shard[], origin: T.Vector3, direction: T.Vector3) {
  const pieces = scatter(shards, origin, direction);
  return (i: number, age: number, mesh: T.Mesh, scale: number, velocity: T.Vector3) => {
    const { path, center, bottom } = pieces[i];
    if (age < release) {
      windup(age, center, mesh.position, mesh.quaternion);
      mesh.position.add(origin);
      velocity.copy(lift).multiplyScalar(FPS / release);
    } else {
      const time = Math.min(path.length - 1, (age - release) * steps);
      const index = Math.min(path.length - 2, Math.floor(time));
      const a = path[index],
        b = path[index + 1];
      mesh.quaternion.slerpQuaternions(a.q, b.q, time - index);
      mesh.position.lerpVectors(a.p, b.p, time - index);
      velocity.subVectors(b.p, a.p).divideScalar(dt);
      // As the embers die, contract about the support plane.
      if (mesh.position.y < 0.58 || scale < 1) {
        const h = bottom(mesh.quaternion);
        mesh.position.y = Math.max(h, mesh.position.y) - (1 - scale) * h;
      }
    }
    mesh.scale.setScalar(scale);
  };
}
