import * as T from "three";
import { aboveLake } from "./surface";
import { spindrift } from "./spindrift";
import { section, flowFrame, current } from "./river-path";
import { ease, sin, cos, random } from "./motion";
import { beads } from "./breaker";
import type { Options } from "./torrent";

// Travel down the same curve as the clear sheet. The outside of the bend
// outruns the inside, rolls back, and sheds droplets along the tangent.
// lag, angle, span, reach, lateral offset, depth
const folds = [
  [0.361, -1.21, 2.658, 1.236, -0.29, 0.539],
  [0.252, 1.187, 2.6, 1.435, 0.146, 0.573],
  [0.127, 0.987, 2.137, 1.562, 0.307, 0.671],
  [0.096, -0.78, 2.264, 1.778, -0.333, 0.66],
  [0.046, 0.057, 2.318, 2.623, 0.083, 0.815],
  [0.201, -1.56, 1.96, 1.117, -0.252, 0.715],
  [0.134, 1.08, 2.264, 1.527, -0.163, 0.241],
  [0.197, -1.33, 2.676, 1.353, 0.096, 0.383],
  [0.253, 0.715, 2.281, 1.426, -0.173, 0.431],
];
const cols = 32,
  rows = 18;
export function whitewater() {
  const group = new T.Group();
  const fans = folds.map((_, i) => {
    const geometry = new T.PlaneGeometry(1, 1, cols, rows);
    (geometry.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    const material = new T.ShaderMaterial({
      uniforms: {
        salt: { value: 2.56 + 5.337 * i },
        weather: { value: 0 },
        split: { value: 0 },
      },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      vertexShader: `varying vec2 coord;
   void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: spindrift,
    });
    const mesh = new T.Mesh(geometry, material);
    // These transparent fans sit just behind their matching breaking waves
    // (order i + 6). A tie would depend on the geometry at the first seek.
    mesh.renderOrder = i + 5.75;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const rand = random(1976);
  const drops = Array.from({ length: 1224 }, () => {
    const birth = 3.532 + 1.593 * rand();
    const { lead, tail } = current(birth);
    const frame = flowFrame(
      rand() < 0.605 ? lead - 0.268 : tail + 0.21,
      birth,
      section(),
    );
    const lateral = rand() * 2 - 1;
    const p = frame.p
      .clone()
      .addScaledVector(frame.up, 0.371 * lateral)
      .addScaledVector(frame.across, 0.683 * (rand() - 0.5));
    const vel = frame.forward
      .clone()
      .multiplyScalar(2.71 + rand() * 5.6)
      .addScaledVector(frame.up, lateral * (2.15 + rand() * 3.97))
      .addScaledVector(frame.across, 7 * (rand() - 0.5));
    vel.y += 2.17 * rand();
    return {
      birth,
      p,
      vel,
      life: 0.166 + 0.245 * rand(),
      size: 0.009 + 0.036 * rand() ** 2.56,
    };
  });
  const spray = beads(drops.length);
  group.add(spray);
  const seed = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    tangent = new T.Vector3();
  const sectionAt = section();
  function draw(t: number, options: Options) {
    group.visible = t > 3.42 && t < 5.445;
    if (!group.visible) return;
    const { lead, tail } = current(t, options.linger);
    // As the current skims the lake, comb the spray along the bend.
    const skim = ease(4.16, 4.478, t);
    const power = ease(3.42, 3.897, t) * (1 - ease(5.038, 5.215, t));
    for (let k = 0; k < fans.length; k++) {
      const mesh = fans[k];
      mesh.visible = power > 0.003;
      if (!mesh.visible) continue;
      const [lag, angle, span, reach, offset, depth] = folds[k];
      const base = k < 6 ? lead - lag - 0.23 : tail + lag;
      const { p, forward: f } = flowFrame(base, t, sectionAt);
      const direction =
        Math.atan2(f.y, f.x) +
        angle * (1 - 0.46 * skim) +
        0.148 * sin(10 * t + 3 * k);
      const dx = cos(direction),
        dy = sin(direction);
      const swell =
        power *
        ease(0.09, 0.337, lead - base) *
        ease(0, 0.152, base - tail) *
        (k < 6 ? 1 : 0.91) *
        (0.592 + 0.23 * options.width) *
        (0.93 + 0.138 * sin(11.63 * t + 3.18 * k));
      mesh.visible = swell > 0.003;
      if (!mesh.visible) continue;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          x = u - 0.5;
        for (let j = 0; j <= rows; j++) {
          const b = 1 - j / rows,
            phase = 9.4 * u - 6.496 * t + k;
          const roll =
            0.31 * sin(phase) +
            0.19 * cos(1.97 * phase - 0.38 * b) +
            0.29 * sin(7 * b - 9 * t);
          const side =
            offset +
            span *
              (1 - (k === 4 ? 0.53 : 0.36) * skim) *
              (x * (0.596 + 0.728 * b) + 0.147 * b * b + 0.105 * roll);
          const travel =
            (b - 0.169) *
              reach *
              (1 - 0.182 * skim) *
              (0.441 + 0.559 * options.foam) -
            0.954 * x * x +
            0.468 * b * roll -
            0.381 * b * b;
          const z =
            p.z +
            swell * (depth + 0.371 * b + 0.19 * roll + 0.31 * f.z * travel);
          const y = p.y + swell * (travel * dy + side * dx);
          const h = aboveLake(y, z);
          pos.setXYZ(
            i + j * (cols + 1),
            p.x + swell * (travel * dx - side * dy),
            y - Math.min(0, h),
            z,
          );
        }
      }
      pos.needsUpdate = true;
      mesh.material.uniforms.weather.value = t * 5.276 + k * 3;
      mesh.material.uniforms.split.value =
        0.077 + 0.154 * skim + 0.057 * sin(8 * t + 2 * k) + 0.899 * (1 - power);
    }
    let n = 0;
    for (const { birth, p, vel, life, size } of drops) {
      const dt = t - birth;
      if (dt < 0 || dt >= life) continue;
      const age = dt / life;
      const radius =
        size *
        ease(0, 0.17, age) *
        (1 - ease(0.43, 1, age)) *
        ease(3.53, 3.856, birth);
      seed.position.copy(p).addScaledVector(vel, dt * options.spray);
      seed.position.z += 0.274;
      seed.position.y -= dt * dt * 6.27;
      if (aboveLake(seed.position.y, seed.position.z) < 0) continue;
      tangent.copy(vel).multiplyScalar(options.spray);
      tangent.y -= 12.54 * dt;
      seed.quaternion.setFromUnitVectors(up, tangent.normalize());
      seed.scale.set(radius, radius * (1.1 + 1.27 * (1 - age)), radius);
      seed.updateMatrix();
      spray.setMatrixAt(n++, seed.matrix);
    }
    spray.count = n;
    spray.instanceMatrix.needsUpdate = true;
  }
  return { group, draw, dispose: () => spray.dispose() };
}
