import * as T from "three";
import { rollers } from "./rollers";
import { seaSurface, swell } from "./shoal";
import { profile } from "./blade";
import {
  bladeRoll,
  sweepAt,
  pose,
  thrust,
  sin,
  cos,
  point,
  reach,
  length,
  clamp,
  ease,
} from "./motion";

export const defaults = { width: 1, foam: 1, spray: 1, linger: 1 };
export type Options = typeof defaults;
export const limits = {
  width: [0.6, 1.31],
  foam: [0.48, 1.25],
  spray: [0.38, 1.32],
  linger: [0.73, 1.18],
} as const;
export function setControls(out: Options, patch: Partial<Options>) {
  for (const k of Object.keys(limits) as (keyof Options)[]) {
    const x = patch[k];
    if (typeof x !== "number" || !Number.isFinite(x)) continue;
    const [low, high] = limits[k];
    out[k] = Math.max(low, Math.min(high, x));
  }
}
const n = 256,
  m = 56;

// Invert the monotone sweep once. Each radial section looks up the grip
// translation and blade roll at emission rather than sliding with the wrist.
const angles = Float64Array.from({ length: 1025 }, (_, i) =>
  sweepAt(1.42 + (1.45 * i) / 1024),
);
function emittedAt(angle: number) {
  let low = 0,
    high = angles.length - 1;
  while (high > low + 1) {
    const mid = (low + high) >> 1;
    if (angles[mid] < angle) low = mid;
    else high = mid;
  }
  return (
    1.42 +
    (1.45 *
      (low + clamp((angle - angles[low]) / (angles[high] - angles[low])))) /
      1024
  );
}

// Parameter along the moving water and normalized distance out to the tip.
// Keep the leading row incident with the current blade; shed the wake ballistically.
export function wake(
  a: number,
  sweep: number,
  t: number,
  params: Options,
  linked = false,
) {
  const age = Math.max(0, t - 1.91) / params.linger;
  const tail = 4.66 * ease(0.19, 1.06, age) + 1.1 * ease(0.92, 1.26, age);
  const release = linked
    ? Math.max(ease(0.49, 1.23, age), ease(2.51, 2.912, t))
    : ease(0.49, 1.23, age);
  // Pinch the lip against the tip before letting the water leave the steel.
  // The wrist rolls at 2.645 regardless of how slowly the far foam decays.
  const peel = ease(2.403, 2.662, t);
  const freed = ease(0.57, 1, peel);
  const slip = 0.093 * freed + 0.197 * ease(2.648, 3.041, t);
  const head = a + slip;
  const travel = sweep - slip;
  const span = Math.max(0, travel - tail);
  const power =
    ease(0, 0.47, sweep) *
    (1 - ease(0.42, 1.28, age)) *
    (linked ? 1 - ease(2.588, 2.925, t) : 1);
  const cutting = linked
    ? ease(1.314, 1.56, t) * (1 - ease(1.726, 1.945, t))
    : 0;
  const flow = 1.75 + 1.77 * (t - 2.04);
  const crest = swell();
  const forming = 1 - ease(0.21, 1.66, sweep);
  const grip = new T.Vector3();
  // During the wrist turn the final ligament contracts towards the outer
  // third of the edge before the jet breaks into airborne fragments.
  const tether = ease(2.411, 2.585, t) * (1 - ease(2.679, 2.754, t));
  const anchor = new T.Vector3();
  const wrist = tether ? new T.Group() : null;
  if (wrist) pose(t, wrist);
  let last = -1,
    roll = 0;
  const heel = ease(0.13, 0.986, peel);
  const sample = (s: number, v: number, p: T.Vector3) => {
    const turn = head + s * span;
    const free = ease(0, 0.74, s * span + 0.95 * freed);
    if (s !== last) {
      const time = s === 0 && !freed ? t : emittedAt(travel - s * span);
      thrust(time, grip);
      roll = bladeRoll(time);
      crest.advance(travel - s * span - flow, t, ease(0.003, 0.541, s * span));
      last = s;
    }
    const surge = sin(2 * turn + flow) + 0.36 * cos(5 * turn + flow * 1.6);
    const drift =
      free * (0.047 * sin(turn * 4 + flow) + 0.08 * sin(turn * 2 - flow));
    const w =
      (length - 0.24) *
      (1 -
        (0.178 + 0.067 * sin(8 * t) + cutting * 0.263) *
          (1 - free) *
          (1 - ease(1.872, 2.304, t))) *
      (1 - free * (0.437 - 0.097 * surge + 0.096 * sin(turn)));
    // The slower inner ridge lags the turn, then tears across the curl.
    const runoff = linked ? ease(2.192, 2.719, t) * ease(0.32, 0.812, s) : 0;
    const waist =
      1 -
      runoff * ease(0.795, 0.408, s) * (0.776 + 0.181 * cos(roll + turn * 8));
    const taper =
      waist *
      (1 - ease(0.77 - 0.74 * forming, 1, s)) *
      (1 - heel * (1 - ease(0, 0.27, s)));
    const width =
      w * (1 + (params.width - 1) * free) * taper * Math.sqrt(power);
    const u = 1 - v;
    crest.section(v);
    const swellSize =
      (0.34 + 0.68 * params.foam) *
      taper *
      Math.min(1, 0.75 * width) *
      (1 - heel);
    const lip =
      ease(0, 0.4, s * span) * taper * (0.68 + 0.16 * cos(2 * turn - 1.06));
    const rollPhase = turn * 3.27 + flow * 2.02;
    const rollUp =
      cos(rollPhase + v * 3.43) + 0.51 * sin(8 * turn + 3.2 * flow - v * 4.3);
    const curl = (0.074 + 0.122 * u) * rollUp;
    const scallop =
      0.046 * sin(13.8 * turn + flow * 4 + v * 9) +
      0.024 * sin(26 * turn + flow * 7 + v * 14);
    const waves = curl * (1.1 - v * u * 3) + scallop * (u * u + v * v);
    const radius =
      reach +
      length +
      drift -
      width * u -
      (1 - taper) * 0.5 * (freed + (1 - freed) * ease(0, 0.27, s)) +
      lip * waves +
      swellSize * crest.along +
      forming * s * sin(v * 11 + s * 3 - t * 4) * 0.16;
    const h =
      free *
        (0.077 * cos(turn * 3 - flow * 1.3) +
          0.17 * sin(turn * 2 + flow) * u * taper) +
      lip *
        (0.168 * sin(v * 6 + rollPhase) +
          0.046 * sin(14 * v - flow * 3.1 + turn * 6.2) +
          v * v * (0.134 * rollUp + scallop) +
          u * u * 0.13 * cos(turn * 5 + flow * 4.13)) +
      swellSize * crest.up +
      forming * s * 0.41 * sin(3 * v + t * 9);
    const ratio = clamp((radius - reach) / length);
    const { back, width: steel } = profile(ratio);
    const curve = (back - steel) * (1 - free);
    const shift = curve * cos(roll);
    point(
      turn +
        Math.atan2(shift, radius) +
        span * forming * s * (0.144 * sin(v * 5 + s * 2.1) - 0.227 * u * u),
      Math.sqrt(radius * radius + shift * shift),
      h + curve * sin(roll),
      p,
    ).addScaledVector(grip, (1 - ease(0.41, 3.37, s * span)) * (1 - freed));
    // The first exposed length of steel leads the breaking crest.
    if (cutting > 0) {
      const advance = cutting * ease(0, 0.52, s * span);
      p.y += 0.61 * advance;
      p.z -= 0.73 * advance;
    }
    if (runoff > 0) {
      p.y -=
        runoff *
        (1.31 +
          0.38 * cos(turn * 11 + v * 3.12) +
          0.13 * sin(turn * 23 - v * 1.64));
      p.x += runoff * (0.49 + 0.28 * sin(flow * 3 + turn * 7));
    }
    if (wrist && s < 0.167) {
      const knot = 1 - 0.172 * heel - (1 - v) * (0.927 - 0.854 * heel);
      const { back, width: thickness } = profile(knot);
      anchor
        .set(knot * length, back - thickness + 0.002, 0)
        .applyQuaternion(wrist.quaternion)
        .add(wrist.position);
      p.lerp(anchor, tether * (1 - ease(0, 0.167, s)));
    }
    return p;
  };
  return {
    sample,
    strain: linked ? ease(2.29, 2.656, t) : 0,
    power,
    span,
    flow,
    travel,
    params,
    t,
    age,
    release,
    forming,
  };
}

export function water() {
  const geo = new T.PlaneGeometry(1, 1, n, m);
  const pos = geo.attributes.position as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const shader = seaSurface();
  const mesh = new T.Mesh(geo, shader);
  mesh.frustumCulled = false;
  const roll = rollers(mesh);
  const p = new T.Vector3();
  function draw(frame: ReturnType<typeof wake>) {
    mesh.visible = frame.power > 0.001 && frame.span > 0.002;
    if (!mesh.visible) return;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        frame.sample(i / n, 1 - j / m, p);
        pos.setXYZ(j * (n + 1) + i, p.x, p.y, p.z);
      }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    roll(
      frame.t,
      frame.travel,
      frame.span,
      frame.power * (1 - frame.release),
      frame.params,
    );
    shader.uniforms.forming.value = frame.forming;
    shader.uniforms.froth.value = frame.params.foam;
    shader.uniforms.tide.value = frame.flow;
    shader.uniforms.seconds.value = frame.t;
    shader.uniforms.span.value = frame.span;
    shader.uniforms.head.value = frame.travel;
    shader.uniforms.spill.value = frame.release;
    shader.uniforms.strain.value = frame.strain;
  }
  return { mesh, draw };
}
