import * as T from "three";

// Simulate the original jian's three silk strands around one centreline.
// Store only the offsets. The knot is always attached to the live pommel,
// including at sub-frames and on a reverse seek.
export function followPommel(actor: T.Object3D, mesh: T.Mesh, pose: (t: number) => void, seconds: number) {
  const pos = mesh.geometry.getAttribute("position") as T.BufferAttribute;
  const rest = new Float32Array(pos.array);
  const count = Math.round(120 * seconds);
  const vec = () => new T.Vector3();
  const bone = (name: string) => actor.getObjectByName(name)!;
  const skeleton: [string, string, number, number][] = [
    ["pelvis", "spine_03", 0.237, 0.22],
    ["spine_03", "neck_01", 0.209, 0.216],
    ["neck_01", "head", 0.099, 0.126],
    ["head", "head", 0.179, 0.179],
    ["hand_r", "middle_01_r", 0.088, 0.096],
    ["pinky_01_r", "index_01_r", 0.084, 0.084],
  ];
  for (const s of ["l", "r"])
    skeleton.push(
      ["thigh_" + s, "calf_" + s, 0.17, 0.116],
      ["calf_" + s, "foot_" + s, 0.147, 0.089],
      ["upperarm_" + s, "lowerarm_" + s, 0.094, 0.077],
      ["lowerarm_" + s, "hand_" + s, 0.089, 0.06],
    );
  const colliders = skeleton.map(([a, b, r0, r1]) => ({ a: bone(a), b: bone(b), r0, r1 }));
  const knots = Array.from({ length: count }, (_, i) => {
    pose(i / 120);
    const centre = mesh.getWorldPosition(vec());
    const volumes = [];
    const grip = mesh.parent!.parent!.getWorldPosition(vec());
    volumes.push({ start: grip, axis: vec(), r0: 0.133, r1: 0.133, inv: 1 });
    for (const { a, b, r0, r1 } of colliders) {
      const start = a.getWorldPosition(vec());
      if (a === b) start.y += 0.065;
      const axis = b.getWorldPosition(vec()).sub(start);
      if (start.distanceTo(centre) > axis.length() + 0.52 + Math.max(r0, r1)) continue;
      volumes.push({ start, axis, inv: 1 / Math.max(1e-8, axis.lengthSq()), r0, r1 });
    }
    return { centre, volumes };
  });
  const scale = mesh.getWorldScale(vec()).x;
  const steps = 10,
    length = (0.45 * scale) / steps;
  const table = new Float32Array(count * (steps + 1) * 3);
  const nodes = Array.from({ length: steps + 1 }, (_, i) =>
    knots[0].centre.clone().addScaledVector(new T.Vector3(0, -1, 0), i * length),
  );
  const old = nodes.map((v) => v.clone()),
    delta = vec(),
    tail = vec();
  function resolve(i: number, tick: number) {
    const p = nodes[i];
    for (const { start, axis, inv, r0, r1 } of knots[tick].volumes) {
      delta.subVectors(p, start);
      const t = T.MathUtils.clamp(delta.dot(axis) * inv, 0, 1);
      delta.addScaledVector(axis, -t);
      const r = T.MathUtils.lerp(r0, r1, t) + 0.012 + (0.025 * i) / steps;
      const d2 = delta.lengthSq();
      if (d2 < r * r) p.addScaledVector(delta, r / Math.sqrt(Math.max(1e-9, d2)) - 1);
    }
  }
  // One warm-up pass carries the recovery motion across the loop seam.
  for (let k = 0; k < 2 * count; k++) {
    const tick = k % count;
    nodes[0].copy(knots[tick].centre);
    for (let i = 1; i <= steps; i++) {
      const p = nodes[i];
      delta.subVectors(p, old[i]).multiplyScalar(0.943);
      old[i].copy(p);
      p.add(delta);
      p.y -= 15 / 14400;
    }
    for (let it = 0; it < 9; it++) {
      for (let i = 1; i <= steps; i++) {
        const a = nodes[i - 1],
          b = nodes[i];
        delta.subVectors(b, a);
        delta.multiplyScalar(1 - length / Math.max(0.00001, delta.length()));
        if (i > 1) a.addScaledVector(delta, 0.5);
        b.addScaledVector(delta, i === 1 ? -1 : -0.5);
      }
      for (let i = 1; i <= steps; i++) resolve(i, tick);
    }
    for (let i = 1; i <= steps; i++) {
      const step = delta.subVectors(nodes[i], nodes[i - 1]).setLength(length);
      nodes[i].copy(nodes[i - 1]).add(step);
      resolve(i, tick);
      tail
        .subVectors(nodes[i], nodes[0])
        .multiplyScalar(1 / scale)
        .toArray(table, 3 * (tick * (steps + 1) + i));
    }
  }
  const chain = nodes,
    normal = vec(),
    binormal = vec(),
    tangent = vec(),
    centre = vec();
  const frames = nodes.map(() => new T.Quaternion()),
    basis = new T.Matrix4();
  const lookup = Array.from({ length: pos.count }, (_, i) => {
    const arc = T.MathUtils.clamp((-rest[i * 3 + 1] * scale) / length, 0, steps - 0.00001);
    const first = Math.floor(arc);
    return { first, blend: arc - first };
  });
  return (seconds: number) => {
    mesh.parent!.getWorldQuaternion(mesh.quaternion).invert();
    const t = (seconds * 120) % count,
      frame = Math.floor(t);
    normal.set(1, 0, 0);
    for (let i = 0; i <= steps; i++) {
      chain[i]
        .fromArray(table, 3 * (frame * (steps + 1) + i))
        .lerp(delta.fromArray(table, 3 * (((frame + 1) % count) * (steps + 1) + i)), t - frame);
    }
    for (let i = 0; i <= steps; i++) {
      tangent.subVectors(chain[Math.max(0, i - 1)], chain[Math.min(steps, i + 1)]).normalize();
      if (Math.abs(tangent.dot(normal)) > 0.999) normal.set(0, 0, 1);
      binormal.crossVectors(normal, tangent).normalize();
      normal.crossVectors(tangent, binormal);
      frames[i].setFromRotationMatrix(basis.makeBasis(normal, tangent, binormal));
    }
    for (let i = 0; i < pos.count; i++) {
      const { first, blend } = lookup[i];
      centre.lerpVectors(chain[first], chain[first + 1], blend);
      delta
        .set(rest[3 * i], 0, rest[3 * i + 2])
        .applyQuaternion(frames[Math.round(first + blend)])
        .add(centre);
      pos.setXYZ(i, delta.x, delta.y, delta.z);
    }
    pos.needsUpdate = true;
  };
}
