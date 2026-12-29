import * as T from "three";
import { sin, cos, ease, pose, clamp, length, random } from "./motion";
import { profile } from "./blade";
import { current, edgeAt, flowFrame, section, liftOff } from "./river-path";
import { spindrift } from "./spindrift";
import { rollers } from "./rollers";
import { seaSurface, swell } from "./shoal";
import { aboveLake } from "./surface";
import { beads } from "./breaker";
import type { Options } from "./torrent";

// The wrist changes its pivot during the return and again on the dive.
// Sample the actual preceding poses, not an accumulated frame history.
export function backwash() {
  const n = 246,
    m = 54;
  const g = new T.PlaneGeometry(1, 1, n, m),
    pos = g.attributes.position;
  (pos as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  const material = seaSurface();
  const { uniforms } = material;
  const crest = swell();
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false;
  const roll = rollers(mesh, true);
  const sword = new T.Group(),
    p = new T.Vector3();
  const creases = [
    [0.203, 0.831, 0.061, 0.177],
    [0.411, 1.073, 0.806, 0.259],
    [0.69, 0.612, 1.47, 0.202],
  ].map(([along, rise, seed, width], index) => {
    const material = new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      uniforms: {
        salt: { value: seed + 0.691 },
        split: { value: 0 },
        weather: { value: 0 },
      },
      vertexShader: `varying vec2 coord;
        void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: spindrift,
    });
    const lip = new T.Mesh(new T.PlaneGeometry(1, 1, 24, 12), material);
    (lip.geometry.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    lip.frustumCulled = false;
    lip.renderOrder = index / 4;
    mesh.add(lip);
    return { lip, along, rise, seed, width };
  });
  // Spray leaves the turn tangentially. Cache each launch pose at its exact
  // birth time, including the change of wrist axis through the backhand.
  const rand = random(42139);
  const specks = Array.from({ length: 212 }, () => {
    const at = 3.222 + 0.482 * rand();
    const u = 0.893 + 0.106 * rand();
    const { back, width } = profile(u);
    const start = new T.Vector3(u * length, back - width, 0);
    pose(at - 0.007, sword);
    const previous = start
      .clone()
      .applyQuaternion(sword.quaternion)
      .add(sword.position);
    pose(at, sword);
    start.applyQuaternion(sword.quaternion).add(sword.position);
    const normal = start.clone().sub(sword.position).normalize();
    const velocity = start
      .clone()
      .sub(previous)
      .multiplyScalar((0.073 + 0.118 * rand()) / 0.007)
      .addScaledVector(normal, 0.62 + 3.87 * rand());
    velocity.y += 1.17 * rand();
    velocity.z += 1.91 * rand();
    start.addScaledVector(normal, (rand() - 0.58) * 0.397);
    return {
      at,
      start,
      velocity,
      life: 0.16 + rand() * 0.236,
      size: 0.005 + 0.032 * rand() ** 2.7,
    };
  });
  const spray = beads(specks.length);
  mesh.add(spray);
  const pellet = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    dir = new T.Vector3();
  function throwOff(t: number, params: Options) {
    let n = 0;
    for (const { at, start, velocity, life, size } of specks) {
      const age = t - at;
      if (age <= 0 || age >= life) continue;
      const u = age / life;
      const r = size * ease(0.01, 0.32, u) * (1 - ease(0.44, 1, u));
      dir.copy(velocity).multiplyScalar(params.spray);
      pellet.position.copy(start).addScaledVector(dir, age);
      pellet.position.y -= 7.4 * age * age;
      if (aboveLake(pellet.position.y, pellet.position.z) < 0) continue;
      dir.y -= 14.8 * age;
      pellet.scale.set(r, r * (1.02 + 0.236 * dir.length()), r);
      pellet.quaternion.setFromUnitVectors(up, dir.normalize());
      pellet.updateMatrix();
      spray.setMatrixAt(n++, pellet.matrix);
    }
    spray.visible = n > 0;
    spray.count = n;
    if (n) spray.instanceMatrix.needsUpdate = true;
  }
  const bed = new T.Vector3(),
    radial = new T.Vector3(),
    v1 = new T.Vector3(),
    v2 = new T.Vector3();
  function edge(s: number, j: number, value: T.Vector3) {
    const a = clamp(s) * (n - 0.01);
    const start = Math.floor(a),
      i = start + j * (n + 1);
    return value
      .fromBufferAttribute(pos, i)
      .lerp(v1.fromBufferAttribute(pos, i + 1), a - start);
  }
  function lift(t: number, power: number, foam: number) {
    const swell = ease(3.221, 3.447, t) * (1 - ease(3.662, 3.917, t));
    const life = ease(3.178, 3.401, t) * (1 - ease(3.83, 4.131, t)) * power;
    for (const { lip, along, rise, seed, width } of creases) {
      lip.visible = life > 0.005;
      if (!lip.visible) continue;
      const p = lip.geometry.attributes.position;
      for (let i = 0; i <= 24; i++)
        for (let j = 0; j <= 12; j++) {
          const u = i / 24,
            b = 1 - j / 12;
          const s =
            along +
            0.042 * sin(seed + 8.5 * t) +
            (u - 0.5) * width +
            (0.117 - 0.019 * swell) * b * b;
          edge(s, 0, bed);
          radial.subVectors(bed, edge(s, m / 2, v2)).normalize();
          const h =
            (b - 0.336 + 0.067 * sin(u * 6 + seed * 3.4 - t * 6.17)) *
            rise *
            life *
            foam *
            (1 + swell * (0.565 - 0.183 * b));
          bed.addScaledVector(radial, h * 0.839 - 0.137);
          bed.y += h * (0.631 + 0.223 * swell - 0.21 * b * b * swell);
          bed.x += swell * (0.071 + 0.399 * b * b) * rise;
          bed.z +=
            0.146 +
            life * (h * 0.286 + 0.073 * sin(u * 5 + t * 6)) +
            0.58 * swell;
          p.setXYZ(i + j * 25, bed.x, bed.y, bed.z);
        }
      p.needsUpdate = true;
      lip.material.uniforms.split.value =
        0.161 + (1 - life) * 0.82 + swell * 0.083;
      lip.material.uniforms.weather.value = t * 4.24 + seed;
    }
  }
  const outside = section(),
    tip = new T.Vector3(),
    warp = new T.Vector3(),
    rim = new T.Vector3();
  function draw(t: number, options: Options) {
    const { lead, tail } = current(t, options.linger);
    const span = lead - tail;
    const release = ease(liftOff, 5.565, t);
    const pace = 5.06;
    const flow = 1.53 + 1.81 * (t - 3.3);
    const wet = ease(0.002, 0.436, span) * (1 - release);
    mesh.visible = wet > 0.001;
    if (!mesh.visible) return;
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        when = lead - span * s;
      const age = lead - when;
      const free = ease(0.018, 0.317, age);
      const spent = ease(0.46, 1, s);
      const tipHeight = flowFrame(when, t, outside).p;
      pose(when, sword);
      edgeAt(sword, 1, tip);
      warp.subVectors(tipHeight, tip);
      // Keep the projected inside turn open when the cutting point sweeps
      // edge-on to the camera. The released film contracts towards the rim.
      const shoulder = ease(3.108, 3.343, when) * (1 - ease(3.64, 3.875, when));
      const round = (0.776 + 0.151 * shoulder) * ease(0.006, 0.208, age);
      const regrip = ease(4.21, 4.572, t) * (1 - ease(4.678, 5.147, t));
      const pinch =
        (1 - ease(0.013, 0.201, age)) *
        (0.171 + 0.142 * regrip + 0.087 * shoulder + 0.052 * sin(11.31 * t));
      const hollow = 0.047 * shoulder + 0.029 * regrip;
      const width =
        (0.921 -
          pinch -
          hollow -
          free *
            (0.458 +
              0.047 * sin(10 * when - 3 * t) +
              0.021 * cos(16 * when + 2 * t))) *
        (1 - 0.94 * spent) *
        wet *
        (1 + (options.width - 1) * free);
      const strength =
        (0.43 + 0.59 * options.foam) * Math.min(1, width * 2.481);
      crest.advance(when * pace - flow, t, strength * ease(0.002, 0.113, age));
      for (let j = 0; j <= m; j++) {
        const v = 1 - j / m;
        const center = 0.064 * Math.sin(3.16 * when - 5.24 * t);
        const u = 1 - width * (1 - v) * (1 - free * center);
        const ripple =
          sin(8.65 * v + 15.4 * when - 4.4 * t) +
          0.326 * cos(14 * v - 32.3 * when + 6.14 * t);
        const scallop =
          0.046 * cos(37.7 * when - 8 * t + 5.03 * v) +
          0.037 * sin(62 * when + v * 13 - 7 * t);
        const curl =
          free *
          (1 - v) *
          (0.104 * ripple + 0.081 * sin(9 * when + t * 7) + scallop);
        const fall = ease(0.072, 0.63, age) * (1 - v);
        rim
          .set(tip.x, tip.y * (0.993 - 0.416 * shoulder), tip.z)
          .normalize()
          .multiplyScalar(-(1 - u) * length)
          .add(tip);
        edgeAt(sword, u, p).lerp(rim, round).add(warp);
        crest.section(v);
        const fold =
          (1 - v ** 5) * (1 - release) * (1 - 0.42 * shoulder * (1 - v));
        p.addScaledVector(
          outside.up,
          (1 - 0.64 * shoulder) * curl + fold * crest.up,
        );
        p.addScaledVector(outside.across, fold * crest.along * 0.998);
        p.addScaledVector(
          outside.across,
          free * (1 - v) * (0.097 * ripple + 0.076 * sin(6 * when + t * 4)),
        );
        p.y +=
          fall * (0.139 * ripple - 0.21) -
          release * (1 - v) * (0.27 + 0.42 * scallop);
        pos.setXYZ(i + j * (n + 1), p.x, p.y, p.z);
      }
    }
    uniforms.head.value = lead * pace;
    uniforms.tide.value = flow;
    uniforms.forming.value = 1 - ease(0.048, 0.49, span);
    pos.needsUpdate = true;
    g.computeVertexNormals();
    roll(t, (lead - 3.01) * pace, span * pace, wet, options);
    lift(t, wet, options.foam);
    throwOff(t, options);
    uniforms.seconds.value = t;
    uniforms.span.value = span * pace;
    uniforms.froth.value = options.foam;
    uniforms.spill.value = release;
  }
  return { draw, mesh, dispose: () => spray.dispose() };
}
