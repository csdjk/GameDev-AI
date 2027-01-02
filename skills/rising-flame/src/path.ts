import * as T from "three";
import type { createRisingFlame } from "./performer";
import { FPS } from "./pose";

export type Fighter = Awaited<ReturnType<typeof createRisingFlame>>;
export const launch = 46.5;
export const close = 59;
const tick = 16;

// Keep every time sample, including the part where the point initially
// travels backwards in polar coordinates and the wrist crosses itself.
export function recordBlade(fighter: Fighter, from: number, to: number, rate = tick) {
  const steps = Math.round((to - from) * rate);
  const samples = [];
  let length = 0;
  for (let i = 0; i <= steps; ++i) {
    const f = from + i / rate;
    fighter.sample(f / FPS);
    const { guard, exposedTip, blade } = fighter;
    const tip = exposedTip.clone();
    const step: number = i ? tip.distanceTo(samples[i - 1].tip) : 0;
    length += step;
    samples.push({
      f,
      tip,
      guard: guard.clone(),
      length,
      speed: step * rate,
      back: new T.Vector3(0, 1, 0).applyQuaternion(blade.quaternion),
    });
  }
  return samples;
}
export type Samples = ReturnType<typeof recordBlade>;

export type Section = {
  f: number;
  tip: T.Vector3;
  dir: T.Vector3;
  progress: number;
  expires: number;
};

// Continue the actual sweep. The lower and left halves never move to a
// substitute circle. At the crest the flame inherits the cutting tangent;
// its free end banks away from the camera, curls down, then meets the low cut.
export function continueCut(samples: Samples): Section[] {
  const start = samples.reduce(
    (low, s, i) => (s.f >= 38 && s.f < 44 && s.tip.y < samples[low].tip.y ? i : low),
    samples.findIndex((s) => s.f >= 38),
  );
  const end = samples.findIndex((s) => s.f >= launch);
  const points = samples.slice(start, end + 1).map(({ tip, f }) => ({ tip, f }));
  const first = points[0].tip,
    last = points[points.length - 1].tip;
  const forward = last.clone().sub(points.at(-5)!.tip).normalize();
  const incoming = points[4].tip.clone().sub(first).normalize();
  const apex = samples.reduce((high, s) => (s.f < 51 && s.tip.y > high.tip.y ? s : high), samples[end]);
  const left = Math.min(...points.map((s) => s.tip.x));
  const r = (apex.tip.y - first.y) * 0.5;
  const cy = first.y + r,
    cx = left + 1.13 * r;
  const right = new T.Vector3(cx + 1.07 * r, cy + 0.025 * r, first.z - 0.44);
  const elbow = new T.Vector3(-0.04, -1, 0.14).normalize();
  const top = new T.CubicBezierCurve3(
    last,
    last.clone().addScaledVector(forward, 0.64 * r),
    right.clone().addScaledVector(elbow, -0.56 * r),
    right,
  );
  const bottom = new T.CubicBezierCurve3(
    right,
    right.clone().addScaledVector(elbow, 0.72 * r),
    first.clone().addScaledVector(incoming, -0.83 * r),
    first,
  );
  const split = top.getLength() / (top.getLength() + bottom.getLength());
  const segments = Math.round((close - launch) * tick);
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const s = t + t * (1 - t) * (0.9 * t - 0.4);
    const tip = s < split ? top.getPointAt(s / split) : bottom.getPointAt((s - split) / (1 - split));
    points.push({ f: launch + t * (close - launch), tip });
  }
  // Use cumulative length for paint, birth time for coverage. These are
  // different coordinates: accelerating the hand must not stretch a curl.
  const arc = [0];
  for (let i = 1; i < points.length; i++) arc.push(arc[i - 1] + points[i].tip.distanceTo(points[i - 1].tip));
  const n = points.length - 1;
  return points.map(({ tip, f }, i) => {
    const progress = arc[i] / arc[n];
    // A wide stroke needs a stable frame at the wrist turn. Average the
    // tangent over both sides of the join without shifting the blade.
    const tangent = points[(i + 5) % n].tip.clone().sub(points[(i + n - 5) % n].tip);
    const radial = new T.Vector3(tip.x - cx, tip.y - cy, 0).normalize();
    const dir = new T.Vector3(-tangent.y, tangent.x, 0).normalize().lerp(radial, 0.5).normalize();
    const phase = progress * Math.PI * 2;
    const expires =
      85 + 5 * Math.sin(phase * 3 + 0.6) + 3 * Math.sin(phase * 7 - 1.3) + 2 * Math.cos(phase * 11);
    return { tip, f, dir, progress, expires };
  });
}

// Return the last ignited station for the moving light and leading ribbons.
export function frontAt(path: Section[], f: number, out: T.Vector3) {
  const idx = T.MathUtils.clamp((f - path[0].f) * tick, 0, path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(idx));
  out.lerpVectors(path[i].tip, path[i + 1].tip, idx - i);
  return T.MathUtils.lerp(path[i].progress, path[i + 1].progress, idx - i);
}
