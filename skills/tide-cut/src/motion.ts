import * as T from "three";
import { returnStroke } from "./return-stroke";

export const cycle = 7.2,
  strike = 2.04;
// Normalise seeks at sub-frame precision. Scrubbing back a tick or a
// complete turn lands on exactly the same floating-point sample.
export function loopTime(t: number) {
  const rate = 60_000_000;
  const ticks = Math.round((t % cycle) * rate);
  const period = cycle * rate;
  return ((ticks + period) % period) / rate;
}
export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function ease(a: number, b: number, t: number) {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}
export const { PI, sin, cos } = Math;
export function random(seed: number) {
  return () =>
    ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// In the cut plane +X follows the blade, -Y is its cutting side.
export const tilt = -1.065,
  bank = 0.172,
  reach = 1.55,
  length = 4.12;
export const plane = new T.Quaternion().setFromEuler(
  new T.Euler(tilt, 0, bank, "ZXY"),
);
export function point(a: number, r: number, h: number, v: T.Vector3) {
  return v.set(cos(a) * r, sin(a) * r, h).applyQuaternion(plane);
}
const axis = new T.Vector3(0, 0, 1),
  longAxis = new T.Vector3(1, 0, 0);
const rest = new T.Quaternion().setFromEuler(
  new T.Euler(0.08, 0.42, 0.27, "ZYX"),
);
const base = new T.Vector3(-1.23, -0.42, 0);
const backhand = new T.Quaternion(),
  hilt = new T.Vector3(),
  grip = new T.Quaternion(),
  rotation = new T.Quaternion(),
  offset = new T.Vector3();
export function thrust(t: number, p: T.Vector3) {
  const pull = ease(0.68, 1.34, t) * (1 - ease(1.4, 1.84, t));
  const send = ease(1.59, 2.01, t) * (1 - ease(2.72, 3.84, t));
  return p.set(
    -1.5 * pull + 0.49 * send,
    0.43 * pull + 0.527 * send - 0.74 * ease(2.419, 2.927, t) * send,
    -0.57 * pull + 0.43 * send,
  );
}
export function bladeRoll(t: number, swing = 1) {
  return (
    0.21 * swing +
    0.13 * sin((t * 2 * PI) / cycle) +
    0.21 * ease(1.66, 1.96, t) * (1 - ease(2.62, 3.03, t))
  );
}

export function sweepAt(t: number) {
  return (
    4.524 * ease(1.42, 1.961, t) +
    0.246 * ease(1.844, 2.481, t) +
    0.697 * ease(2.368, 2.974, t)
  );
}
export function pose(t: number, sword: T.Group) {
  const windup = ease(0.56, 1.42, t),
    recover = ease(5.69, 6.97, t);
  const swing = windup;
  const into = ease(0.9, 1.42, t),
    sweep = sweepAt(t);
  const a = 0.21 - 1.52 * into - sweep;
  const orbit = point(a, reach, 0, sword.position);
  orbit.lerp(base, 1 - swing).add(thrust(t, offset));
  const idle = sin((t * PI * 2) / cycle);
  orbit.y += 0.18 * idle * (1 - swing);
  grip.setFromAxisAngle(axis, a).premultiply(plane);
  sword.quaternion
    .copy(rest)
    .multiply(rotation.setFromAxisAngle(axis, 0.078 * idle))
    .slerp(grip, swing);
  sword.rotateX(bladeRoll(t, swing));
  // The hand leads the point on the intake, then folds back across the
  // body to foreshorten the edge as it approaches the lake.
  const raise = ease(0.259, 0.813, t) * (1 - ease(0.868, 1.212, t));
  if (raise) {
    sword.quaternion.premultiply(
      rotation.setFromAxisAngle(axis, 0.554 * raise),
    );
    orbit.y -= 0.572 * raise;
    orbit.x += 0.203 * raise;
  }
  // A short counter-rotation rolls the point back up across the wrist
  // before it drops into the fast, foreshortened part of the sweep.
  const check =
    -0.177 * ease(0.966, 1.136, t) * (1 - ease(1.136, 1.232, t)) +
    0.287 * ease(1.136, 1.237, t) * (1 - ease(1.237, 1.411, t));
  if (check)
    sword.quaternion.premultiply(rotation.setFromAxisAngle(axis, check));
  // Keep a single source for the blade transform and every wake sample.
  const pivot = ease(2.645, 2.708, t);
  if (pivot > 0) {
    returnStroke(t, length, hilt, backhand);
    orbit.lerp(hilt, pivot);
    sword.quaternion.slerp(backhand, pivot);
    if (recover > 0) {
      hilt.copy(base);
      hilt.y += 0.18 * idle;
      orbit.lerp(hilt, recover);
      backhand
        .copy(rest)
        .multiply(rotation.setFromAxisAngle(axis, 0.078 * idle))
        .multiply(rotation.setFromAxisAngle(longAxis, 0.13 * idle));
      sword.quaternion.slerp(backhand, recover);
    }
  }
  return {
    a,
    sweep,
    width:
      6.36 +
      7.92 * ease(0.673, 1.423, t) * (1 - ease(5.59, 6.987, t)) +
      2.763 * raise +
      0.53 * ease(2.936, 3.548, t) * (1 - ease(4.37, 5.121, t)),
  };
}
