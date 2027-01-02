import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import { HIT, LAUNCH, laneZ } from "./pose";
import type { FlashSettings } from "./index";
import type { createReceiver } from "./receiver";
import { wakeGold, type Ink } from "./strokes";

// Distances along the incision, offsets above it and half-widths. Each
// reversal leaves a sharp wedge of empty space between two brush strokes.
type Knot = [number, number, number];
type Receiver = Pick<ReturnType<typeof createReceiver>, "contact" | "trailAt">;

// The wake follows the runner. The slash below stays on the cut plane.
// Knots use a fraction of the distance back to the launch foot and a
// signed height. Reversals make the long forks kink against the dash.
function lightningWake(ink: Ink, settings: FlashSettings, contact: T.Vector3) {
  const rand = random(817);
  function bolt(radius: number, delay: number, depth: number, knots: [number, number][]) {
    const samples: { point: T.Vector3; u: number; lift: number; phase: number; gauge: number; taper: number }[] = [];
    for (let i = 1; i < knots.length; i++) {
      const [x, y] = knots[i - 1], [endX, endY] = knots[i];
      const count = Math.max(2, Math.ceil(Math.hypot((endX - x) * 9, endY - y) / 0.14));
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const t = j / count, bite = Math.sin(Math.PI * t);
        samples.push({
          point: new T.Vector3(),
          u: x + (endX - x) * t + (rand() - 0.5) * bite * 0.012,
          lift: y + (endY - y) * t + (rand() - 0.5) * bite * 0.102,
          phase: rand() * Math.PI * 2, gauge: 0.76 + rand() * 0.45, taper: 0,
        });
      }
    }
    samples.forEach((s, i) => {
      const distance = i / (samples.length - 1);
      s.taper = ease(0, 0.083, distance) * (1 - ease(0.66, 1, distance));
    });
    const forks = Array.from({ length: 5 }, (_, i) => ({
      root: samples[Math.floor(samples.length * (0.14 + ((i * 0.47 + rand() * 0.1) % 0.68)))],
      length: 0.52 + rand() * 0.97, height: (i % 2 ? 1 : -1) * (0.23 + rand() * 0.48),
    }));
    return { radius, delay, depth, samples, forks };
  }
  const bolts = [
    bolt(0.157, 0, 0.57, [
      [0, 0], [0.15, 0.13], [0.27, -0.19], [0.237, 0.09], [0.39, -0.16],
      [0.55, -0.11], [0.51, 0.13], [0.74, -0.14], [0.69, 0.08], [1, -0.32],
    ]),
    bolt(0.111, 0.48, 0.83, [
      [0.025, 0.04], [0.18, 0.54], [0.147, 0.26], [0.37, 0.57], [0.32, 0.35],
      [0.54, 0.53], [0.64, 0.35], [0.61, 0.72], [0.8, 0.4], [0.92, 0.52], [1.01, 0.25],
    ]),
    bolt(0.092, 0.85, 0.49, [
      [0.01, -0.04], [0.23, -0.66], [0.2, -0.3], [0.35, -0.55], [0.47, -0.81],
      [0.45, -0.4], [0.69, -0.67], [0.77, -0.38], [0.74, -0.72], [0.96, -0.37],
    ]),
    bolt(0.069, 1.14, 1.17, [
      [0.1, 0.27], [0.295, 0.94], [0.27, 0.62], [0.45, 0.84], [0.6, 0.66],
      [0.56, 0.97], [0.72, 0.81], [0.89, 1.06],
    ]),
    bolt(0.064, 0.32, 0.72, [
      [0.2, -0.02], [0.35, 0.29], [0.31, 0.05], [0.46, 0.18],
      [0.69, 0.24], [0.83, 0.02], [0.78, 0.32], [1.04, 0.17],
    ]),
  ];
  const p = new T.Vector3();
  return (f: number, pivot: T.Vector3) => {
    if (f < LAUNCH || f >= 71) return;
    const head = pivot.x - 0.43;
    const span = 4.12 - head;
    const spread = 0.58 + 0.42 * ease(2, 7.4, span);
    const hit = settings.target ? ease(59.48, HIT - 0.15, f) * (1 - ease(HIT + 0.3, HIT + 1.38, f)) : 0;
    for (const { radius, delay, depth, samples, forks } of bolts) {
      const start = ease(57.3 + delay, 59.4 + delay, f) * (1 - hit) * ease(1 + delay, 4 + delay * 2.2, span);
      if (!start) continue;
      const wave = f * 0.85 + delay * 7;
      for (let i = 0; i < samples.length; i++) {
        const { u, lift, phase, gauge, point, taper } = samples[i];
        const x = head + span * u;
        const y = pivot.y + 0.34 + u * (0.8 - pivot.y);
        const flick = 0.062 * Math.sin(14 * u + wave) + 0.027 * Math.sin(phase + 1.6 * f);
        point.set(x, Math.max(0.13, y + (lift + flick) * spread), laneZ(x) - depth + 0.15 * Math.sin(u * 11 + delay));
        // Leave the diagonal sword trace legible even at maximum bolt width.
        const gap = settings.target ? 1 - ease(0.15, 1.06, Math.abs(x - contact.x)) : 0;
        const clearance = 1 - 0.84 * gap * (1 - ease(0.09, 0.44, Math.abs(point.y - contact.y)));
        const life = start * clearance * (1 - ease(63.25 + 2.1 * delay - 1.5 * u, 69.8 + delay - 3.7 * u, f));
        const w = radius * settings.boltWidth * gauge * (0.87 + 0.23 * Math.sin(26 * u + wave));
        ink.point(point, w * taper * life, life * (0.48 + 0.59 * taper), wakeGold, i === 0);
      }
      for (let i = 0; i < forks.length; i++) {
        const density = T.MathUtils.clamp(settings.branches * 3 - i, 0, 1);
        if (!density) break;
        const fork = forks[i];
        const birth = 58.3 + delay + fork.root.u * 3.2;
        const power = start * density * ease(birth, birth + 1.25, f) * (1 - ease(birth + 3.6, birth + 6.5, f));
        if (!power) continue;
        for (let k = 0; k <= 7; ++k) {
          const v = k / 7;
          p.copy(fork.root.point);
          p.x += fork.length * (v - (k === 4 ? 0.32 : 0)) * spread;
          p.y = Math.max(0.05, p.y + fork.height * (v + 0.08 * Math.sin(k * 3.8)) * spread);
          p.z += 0.32 * v;
          ink.point(p, radius * settings.boltWidth * 0.52 * (1 - v), power * (1 - 0.62 * v), wakeGold, k === 0);
        }
      }
    }
  };
}

export function goldStroke(ink: Ink, settings: FlashSettings, { contact, trailAt }: Receiver) {
  const wake = lightningWake(ink, settings, contact);
  const pos: number[] = [], edge: number[] = [], indices: number[] = [];
  const p = new T.Vector3();
  function ribbon(depth: number, delay: number, knots: Knot[]) {
    const base = pos.length / 3;
    for (const [dx, lift, radius] of knots) {
      trailAt(contact.x + dx, p);
      // The facets pass behind the runner and the white shell. Only the
      // hairline, drawn on the cut itself, crosses the front of the target.
      const n = pos.length / 3;
      for (const side of [-1, 1]) {
        pos.push(p.x, p.y, p.z - depth * Math.min(1, Math.abs(dx)));
        edge.push(dx, lift, side * radius, delay);
      }
      if (n !== base) indices.push(n - 2, n - 1, n, n, n - 1, n + 1);
    }
  }

  // Two unequal sweeps split at the point of impact. Separate floating
  // tips are shorter lived than the main stroke and catch the afterglow.
  ribbon(0.62, 0, [
    [-5.92, 0.16, 0], [-4.28, 0.03, 0.055], [-3.12, -0.09, 0.105], [-3.47, 0.15, 0.082],
    [-2.38, 0.08, 0.14], [-1.58, -0.045, 0.08], [-1.77, 0.09, 0.073],
    [-0.74, 0.06, 0.096], [0, 0, 0.015], [1.03, 0.038, 0.12], [2.51, 0.26, 0.125],
    [2.15, -0.013, 0.097], [3.48, 0.14, 0.08], [4.53, 0.075, 0.039], [5.65, 0.29, 0],
  ]);
  ribbon(0.87, 0.52, [
    [-4.97, -0.36, 0], [-3.38, -0.25, 0.038], [-2.39, -0.22, 0.065],
    [-2.65, -0.38, 0.04], [-1.28, -0.13, 0.044], [-0.36, -0.05, 0],
  ]);
  ribbon(0.44, 0.31, [
    [0.61, -0.065, 0], [1.84, -0.15, 0.055], [2.76, -0.21, 0.092],
    [2.4, -0.32, 0.04], [3.52, -0.17, 0.067], [5.12, -0.24, 0],
  ]);
  ribbon(0.73, 0.82, [
    [-3.79, 0.46, 0], [-2.7, 0.27, 0.048], [-2.99, 0.47, 0.018], [-1.24, 0.16, 0],
  ]);
  ribbon(0.58, 0.7, [
    [1.45, 0.33, 0], [2.86, 0.54, 0.054], [2.62, 0.39, 0.034], [4.9, 0.6, 0],
  ]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("edge", new T.Float32BufferAttribute(edge, 4));
  geometry.setIndex(indices);
  const age = { value: 0 }, width = { value: 1 }, target = { value: true };
  const material = new T.ShaderMaterial({
    uniforms: { age, width, target },
    transparent: true,
    premultipliedAlpha: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 edge;
      uniform float age,width;
      varying vec3 stroke;
      void main(){
        vec3 p=position;
        float opening=smoothstep(.0,3.4,age);
        float fall=smoothstep(3.2,9.,age);
        float lift=edge.y*(.48+.87*opening+.56*fall)+edge.z*width*1.16*(1.-.78*fall);
        // Leave the central edge fixed. Fan out the lower facets only
        // where there is enough room above the reflective floor.
        p.y+=lift<0.?lift*smoothstep(.08,.89,p.y):lift;
        p.z+=edge.y*.53+edge.z*.42;
        stroke=vec3(edge.x,sign(edge.z),edge.w);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 stroke;
      uniform float age;
      uniform bool target;
      void main(){
        float x=stroke.x;
        float front=target?abs(x)*.36:(5.65-x)*.22;
        float t=age-front-stroke.z;
        float bite=sin(8.6*x+stroke.z)+.53*sin(22.*x-1.2*age)+.43*sin(1.4*x);
        float decay=smoothstep(2.95,7.4,t+2.15*stroke.z+.87*bite);
        float d=abs(stroke.y+.038*bite)+decay;
        float aa=clamp(.65*fwidth(d),.015,.33);
        float mask=(1.-smoothstep(.95-aa,.95+aa,d))*smoothstep(-.1,.38,t);
        vec3 c=mix(vec3(1.61,.68,.012),vec3(.75,.073,.001),smoothstep(.48-aa,.48+aa,d));
        c=mix(c,vec3(4.1,3.01,.97),1.-smoothstep(.15-aa,.15+aa,d));
        gl_FragColor=vec4(c,1.)*mask*(1.-decay);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Gilded cut";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const rand = random(274);
  const streaks = Array.from({ length: 12 }, (_, i) => ({
    h: (i % 2 ? 1 : -1) * (0.11 + rand() * 0.47),
    z: rand() * 0.54,
    length: 0.27 + rand() * 0.66,
    delay: rand() * 1.45,
    size: 0.009 + rand() * 0.023,
  }));
  function draw(f: number, pivot: T.Vector3, withWake = true) {
    const t = f - HIT;
    mesh.visible = settings.style === "refined" && t >= 0 && t < 10.5;
    if (settings.style !== "refined" || f < LAUNCH || t > 23) return;
    age.value = t;
    width.value = settings.boltWidth;
    target.value = settings.target;
    if (withWake) wake(f, pivot);
    // A few short, swept points follow the actual hips up to contact.
    if (t < 3.5) {
      for (const s of streaks) {
        const power = ease(LAUNCH + s.delay, HIT - 0.35, f) * (1 - ease(-0.1, 2 + s.delay, t));
        if (power <= 0) continue;
        for (let i = 0; i < 3; i++) {
          const u = i / 2;
          p.set(pivot.x + (4.16 - pivot.x) * (1 - s.length + s.length * u),
            pivot.y + 0.26 + s.h * (1 - u * 0.54), pivot.z - s.z - 0.46);
          ink.point(p, s.size * width.value * (i === 1 ? 1 : 0.08), power * (1 - 0.84 * u), 0.98, i === 0);
        }
      }
    }
    if (t < 0) return;
    const left = contact.x - (contact.x + 6.95) * ease(-0.1, 2.15, t);
    const right = settings.target ? contact.x + (4.46 - contact.x) * ease(-0.1, 2.4, t) : 4.46;
    const flash = 1 - ease(1.55, 7.7, t);
    for (let i = 0; i <= 192; ++i) {
      const u = i / 192;
      const x = left + (right - left) * u;
      trailAt(x, p);
      const taper = Math.min(1, u * 8, (1 - u) * 9);
      const fracture = Math.sin(x * 11.1) + 0.37 * Math.sin(x * 32);
      const power = (1 - ease(9, 19, t + 3.2 * fracture)) * taper;
      ink.point(p, (0.012 + 0.026 * flash) * width.value * taper, power * (1.03 + 0.87 * flash), 0.98, i === 0);
    }
  }
  return { mesh, draw, dispose() { geometry.dispose(); material.dispose(); } };
}
