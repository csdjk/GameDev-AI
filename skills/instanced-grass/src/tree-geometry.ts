import * as T from "three";
import { randomStream } from "./landscape";

const V = T.Vector3;

// A single indexed mesh per species and tier. Surface codes are shared with
// grove.ts and the impostor baker: 0 wood, 1 shoot, 2 leaf.
export function treeGeometry(kind: number, detail: boolean) {
  const random = randomStream(271 + kind * 91);
  const pine = kind === 2,
    slim = kind === 1;
  const points: number[] = [],
    normals: number[] = [],
    traits: number[] = [],
    tex: number[] = [],
    indices: number[] = [];
  const up = new V(0, 1, 0),
    origin = new V();
  function vertex(
    p: T.Vector3,
    n: T.Vector3,
    type: number,
    tint: number,
    pivot: T.Vector3,
    u: number,
    v: number,
    light = 1,
  ) {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    traits.push(type, tint, pivot.x, pivot.z);
    tex.push(u, v, pivot.y, light);
  }

  // Transport one ring along each limb so bends don't expose the open
  // ends of stacked cylinders. The extra vertex closes the bark UV seam.
  function branch(path: T.Vector3[], widths: number[], sides: number) {
    const tangent = new V(),
      right = new V(),
      across = new V(),
      n = new V(),
      point = new V();
    let length = 0;
    for (let j = 0; j < path.length; j++) {
      tangent
        .subVectors(
          path[Math.min(j + 1, path.length - 1)],
          path[Math.max(0, j - 1)],
        )
        .normalize();
      if (j === 0)
        right.set(
          Math.abs(tangent.x) > 0.9 ? 0 : 1,
          0,
          Math.abs(tangent.x) > 0.9 ? 1 : 0,
        );
      else length += path[j].distanceTo(path[j - 1]);
      across.crossVectors(tangent, right).normalize();
      right.crossVectors(across, tangent);
      for (let i = 0; i <= sides; i++) {
        const u = i / sides,
          a = u * Math.PI * 2;
        n.copy(right)
          .multiplyScalar(Math.cos(a))
          .addScaledVector(across, Math.sin(a));
        point
          .copy(path[j])
          .addScaledVector(
            n,
            widths[j] * (1 + 0.06 * Math.cos(5 * a + j * 0.8)),
          );
        const b = points.length / 3;
        vertex(point, n, 0, kind, origin, u, length);
        if (i && j)
          indices.push(
            b - sides - 2,
            b - sides - 1,
            b - 1,
            b - 1,
            b - sides - 1,
            b,
          );
      }
    }
    const end = points.length / 3 - sides - 1;
    for (let i = 1; i < sides - 1; i++) indices.push(end, end + i, end + i + 1);
  }

  const trunk = (h: number) =>
    new V(
      pine ? 0.009 * h : 0.087 * h + 0.028 * Math.sin(h * 8),
      h,
      pine ? 0 : 0.025 * Math.sin(h * 6),
    );
  const bole = [-0.04, 0.045, 0.19, 0.36, 0.53, 0.7, 0.84, 0.95];
  branch(
    bole.map(trunk),
    [0.066, 0.044, 0.036, 0.029, 0.023, 0.016, 0.01, 0.004].map(
      (r) => r * (slim ? 0.74 : 1),
    ),
    detail ? 11 : 6,
  );
  if (detail)
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4;
      branch(
        [trunk(0.09), new V(0.109 * Math.cos(a), -0.023, 0.109 * Math.sin(a))],
        [0.027, 0.01],
        5,
      );
    }

  const clusters: {
    pivot: T.Vector3;
    w: number;
    height: number;
    tint: number;
    angle: number;
  }[] = [];
  const limbs = pine ? 23 : 12;
  for (let i = 0; i < limbs; i++) {
    const h = i / (limbs - 1),
      a = i * 2.39996 + 0.5 * random();
    const radius =
      (pine ? 0.248 : slim ? 0.161 : 0.31) *
      (1 - Math.pow(h, pine ? 1 : 2.2)) *
      (0.78 + 0.24 * random());
    const level = pine ? 0.29 : slim ? 0.4 : 0.44;
    const y = level + (0.94 - level) * h + 0.048 * random();
    const start = trunk(y - (pine ? 0.07 : 0.23));
    const tip = trunk(y).add(
      new V(radius * Math.cos(a), 0, radius * Math.sin(a)),
    );
    const fork = start.clone().lerp(tip, 0.57);
    fork.y -= pine ? 0 : 0.047;
    const bend = fork
      .clone()
      .lerp(tip, 0.57)
      .add(new V(0.032 * Math.sin(a), -0.018, -0.032 * Math.cos(a)));
    const r = pine ? 0.012 : 0.021 - 0.011 * h;
    branch(
      [start, fork, bend, tip],
      [r, r * 0.7, r * 0.49, r * 0.24],
      detail ? 6 : 4,
    );
    const span =
      (pine ? 0.179 : slim ? 0.136 : 0.171) * (1 - (pine ? 0.61 : 0.27) * h);
    for (let j = 0; j < (pine ? 1 : 2); j++) {
      const pivot = tip.clone();
      if (j) {
        pivot.add(
          new V(0.105 * Math.cos(a + 1.75), -0.068, 0.105 * Math.sin(a + 1.75)),
        );
        branch([fork, pivot], [0.007, 0.0027], detail ? 5 : 3);
      }
      const w = span * (j ? 0.72 : 1);
      clusters.push({
        pivot,
        w,
        height: w * (pine ? 0.72 : slim ? 1.02 : 0.77),
        tint: random(),
        angle: a + j * 1.75,
      });
    }
  }

  // Each short shoot is a tapered three-sided stem. Alternate leaves
  // around its axis; all leaf roots lie on the actual stem centreline.
  const dir = new V(),
    stem = new V(),
    radial = new V(),
    side = new V(),
    along = new V();
  const point = new V(),
    n = new V(),
    base = new V(),
    normal = new V(),
    crown = new V();
  const fine = randomStream(292 + kind);
  const shoots = 22;
  for (const { pivot, w, height, tint, angle } of clusters) {
    for (let k = 0; k < shoots; k++) {
      // Interleaved spherical samples leave an even set in the cheaper mesh.
      const extra = k % 2 !== 0;
      const a = angle + k * 2.39996 + fine() * 0.36;
      const y = ((k + 0.15 + 0.7 * fine()) * 2) / shoots - 1,
        r = Math.sqrt(1 - y * y);
      dir.set(Math.cos(a) * r, y, Math.sin(a) * r);
      if (pine) dir.y -= 0.22;
      const extent = 0.68 + 0.34 * fine();
      stem.set(dir.x * w, dir.y * height, dir.z * w).multiplyScalar(extent);
      dir.copy(stem).normalize();
      radial.set(-Math.sin(a), 0, Math.cos(a));
      const roll = fine() * 6.28;
      const first = points.length / 3;
      if (!extra || detail) {
        for (let j = 0; j < 3; j++) {
          n.copy(radial).applyAxisAngle(dir, j * 2.094395);
          vertex(
            point.copy(pivot).addScaledVector(n, w * 0.014),
            n,
            1,
            tint,
            pivot,
            0,
            0,
          );
        }
        vertex(point.copy(pivot).add(stem), dir, 1, tint, pivot, 0, 1);
        indices.push(
          first,
          first + 1,
          first + 3,
          first + 1,
          first + 2,
          first + 3,
          first + 2,
          first,
          first + 3,
        );
      }
      for (let j = 0; j < 7; j++) {
        const t = 0.24 + j * 0.125;
        const azimuth = roll + j * 2.63 + (fine() - 0.5) * 0.66;
        const length =
          w *
          (0.256 + fine() * 0.186) *
          (pine ? 1.17 : 1) *
          (detail ? 1 : 1.18);
        const width =
          length *
          (pine ? 0.213 : slim ? 0.32 : 0.367) *
          (0.88 + 0.24 * fine());
        const curl = 0.14 + fine() * 0.27,
          twist = fine() * 0.34 - 0.17;
        const dye = 0.29 * tint + 0.71 * fine();
        const tilt = 0.38 + 0.55 * fine();
        if (!detail && extra) continue;
        base.copy(pivot).addScaledVector(stem, t);
        along
          .copy(radial)
          .applyAxisAngle(dir, azimuth)
          .addScaledVector(dir, j === 6 ? 2.8 : tilt);
        along.y += pine ? -0.42 : 0.13;
        along.normalize();
        side
          .crossVectors(along, up)
          .normalize()
          .applyAxisAngle(along, twist * 5.4);
        normal.crossVectors(side, along).normalize();
        crown
          .copy(base)
          .addScaledVector(along, length * 0.6)
          .sub(pivot)
          .normalize();
        normal.lerp(crown, 0.55).normalize();

        // Precompute exposure to the sky, including nearby overlapping
        // clusters. This stays attached to each blade during animation.
        point.copy(base).addScaledVector(along, length * 0.64);
        let light = (0.62 + 0.38 * t) * (0.77 + 0.23 * crown.y);
        for (const other of clusters) {
          if (other.pivot === pivot) continue;
          const dx = other.pivot.x - point.x,
            dz = other.pivot.z - point.z,
            dy = other.pivot.y - point.y;
          if (dy < -other.height * 0.6) continue;
          const reach = other.w * 1.25;
          const cover =
            1 - (dx * dx + dz * dz + dy * dy * 0.22) / (reach * reach);
          if (cover > 0) light *= 1 - 0.48 * cover;
        }
        const start = points.length / 3;
        // A raised midrib and independently curled margins, not a quad.
        if (!detail) {
          vertex(base, normal, 2, dye, pivot, 0, 0, light);
          for (let u = -1; u <= 1; u += 2) {
            point
              .copy(base)
              .addScaledVector(along, length * (0.48 + u * twist * 0.5))
              .addScaledVector(side, u * width * 1.49)
              .addScaledVector(normal, -width * 0.18);
            n.copy(normal)
              .addScaledVector(side, u * 0.36)
              .normalize();
            vertex(point, n, 2, dye, pivot, u, 0.48, light);
          }
          point
            .copy(base)
            .addScaledVector(along, length)
            .addScaledVector(normal, (0.19 - curl) * length);
          vertex(point, normal, 2, dye, pivot, 0, 1, light);
          indices.push(
            start,
            start + 1,
            start + 3,
            start,
            start + 3,
            start + 2,
          );
          continue;
        }
        for (let l = 0; l < 7; l++) {
          const u = l === 0 || l === 3 || l === 6 ? 0 : l % 2 ? -1 : 1;
          const v =
            l === 0
              ? 0
              : l === 6
                ? 1
                : l === 3
                  ? 0.51
                  : l < 3
                    ? 0.29 + u * twist * 0.49
                    : 0.65 + u * twist * 0.4;
          const edge = l < 3 ? 1 : 0.82;
          point
            .copy(base)
            .addScaledVector(along, v * length)
            .addScaledVector(side, u * width * edge)
            .addScaledVector(
              normal,
              length * (v * (0.19 - curl * v) + u * twist * v) -
                Math.abs(u) * width * 0.32,
            );
          n.copy(normal)
            .addScaledVector(side, u * 0.32 - twist * v)
            .addScaledVector(along, 2 * curl * v - 0.19)
            .normalize();
          vertex(point, n, 2, dye, pivot, u, v, light);
        }
        indices.push(
          start,
          start + 1,
          start + 3,
          start,
          start + 3,
          start + 2,
          start + 1,
          start + 5,
          start + 3,
          start + 2,
          start + 3,
          start + 4,
          start + 5,
          start + 6,
          start + 3,
          start + 3,
          start + 6,
          start + 4,
        );
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("traits", new T.Float32BufferAttribute(traits, 4));
  geometry.setAttribute("leafUV", new T.Float32BufferAttribute(tex, 4));
  return geometry;
}
