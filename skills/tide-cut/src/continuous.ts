import * as T from "three";
import { keys } from "./beats";
import { cycle, ease, loopTime, pose } from "./motion";

// The fast exposures are spread over enough 60 Hz samples to see the arc
// across the near plane. The wrist checks keep the timing of the held poses.
export const beats = [
  1.128, 1.16, 1.264, 1.29, 1.38, 1.415, 1.55, 1.648, 1.689, 1.732, 1.77, 1.808,
  1.845, 1.882, 1.957, 2.035, 2.142, 2.255, 2.366, 2.387, 3.14, 3.169, 3.229,
  3.254, 3.368, 3.476, 3.546, 3.651, 3.696, 3.741, 3.89, 4.035, 4.178, 4.271,
  4.37, 4.392,
] as const;

type Knot = readonly [number, number];
// Monotone cubic through times, with no overshoot at a moving hold.
export function spline(points: readonly Knot[]) {
  const last = points.length - 1;
  const slopes = points
    .slice(1)
    .map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const rates = points.map((_, i) => {
    if (i === 0 || i === last) return 0;
    const a = slopes[i - 1],
      b = slopes[i];
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  return (t: number) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[last][0]) return points[last][1];
    let i = 1;
    while (t > points[i][0]) i++;
    const a = points[i - 1],
      b = points[i],
      dt = b[0] - a[0],
      u = (t - a[0]) / dt;
    return (
      a[1] +
      (b[1] - a[1]) * u * u * (3 - 2 * u) +
      dt * u * (1 - u) * ((1 - u) * rates[i - 1] - u * rates[i])
    );
  };
}
// Playback time and the two source motions use different clocks. Accelerate
// through the cutting arcs, retaining the readable check on each side.
export const fullPeriod = 6;
export const posterTime = 1.53;
const clock = spline([
  [0, 0],
  [0.591, 0.59],
  [1.058, 1.128],
  [1.247, 1.387],
  [1.367, 1.551],
  [1.485, 1.739],
  [1.677, 2.27],
  [1.724, 2.387],
  [1.998, 2.768],
  [2.277, 3.14],
  [2.37, 3.254],
  [2.469, 3.368],
  [2.571, 3.476],
  [2.705, 3.651],
  [3.105, 4.392],
  [3.275, 4.6],
  [3.901, 5.165],
  [4.572, 5.661],
  [5.25, 6.39],
  [fullPeriod, cycle],
]);
export function takeTime(t: number) {
  const local = ((t % fullPeriod) + fullPeriod) % fullPeriod;
  return loopTime(clock(local));
}

// Place both cuts on a shallow plane. Apply this rigid transform to the
// water at birth only. Free drops fall along gravity in world space.
const axis = new T.Vector3(1, 0, 0);
const pitch = -0.309,
  lift = 0.31;
const swivel = new T.Quaternion();
export const arcRotation = new T.Quaternion().setFromAxisAngle(axis, pitch);
export function intoArc(p: T.Vector3) {
  p.applyQuaternion(arcRotation);
  p.y += lift;
  return p;
}
const marks = keys.map((key, i) => [beats[i], key[1]] as const);
const turn = marks.findIndex((p, i) => i > 0 && p[1] < marks[i - 1][1]);
const left = spline([
  [0, 2.51],
  [0.46, 2.757],
  [0.83, 2.902],
  [1.055, 2.983],
  ...marks.slice(0, turn),
  [2.46, 4.324],
  [2.643, 4.497],
  [2.768, 4.614],
  [2.949, 4.788],
  [3.25, 5.087],
  [3.72, 5.58],
]);
const right = spline([
  [2.718, 0],
  [2.98, 0.831],
  [3.084, 1.109],
  ...marks.slice(turn),
  [4.504, 2.52],
  [4.631, 2.662],
  [4.817, 2.908],
  [5.278, 3.497],
  [5.66, 3.62],
]);

// Birth instants are mapped once. A drop then flies on the unwarped clock,
// independent of how long the hand checks or how often the frame is drawn.
export function contactTime(station: number) {
  const path = station < 2.76 ? right : left;
  let lo = 0,
    hi = 5.66;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (path(mid) < station) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// The connecting strokes supply their own shedding water. Only use
// captured emissions while the source part of each stroke is on screen.
export function emissionTime(t: number) {
  if (t < 1.112 || (t > 2.61 && t < 2.991) || t > 4.682) return NaN;
  return contactTime(t);
}

export function arcs(t: number) {
  return { first: left(t), second: right(t) };
}

const target = new T.Group();
const rate = (fn: (t: number) => number, t: number) =>
  (fn(t + 0.0001) - fn(t - 0.0001)) / 0.0002;
const rise = rate(left, 2.768) / 0.15,
  pickUp = rate(right, 3.14) / 0.034;
const carry = rate(right, 4.6) / 0.079;
function blend(sword: T.Group, other: number, k: number) {
  pose(other, target);
  sword.position.lerp(target.position, k);
  sword.quaternion.slerp(target.quaternion, k);
}
const span = spline([
  [0, 6.36],
  [0.36, 6.68],
  [0.72, 10.27],
  [1.16, 15.72],
  [1.38, 15.21],
  [1.81, 14.81],
  [2.383, 14.81],
  [2.917, 14.55],
  [3.163, 14.44],
  [3.54, 14.28],
]);
function basePose(t: number, sword: T.Group) {
  const { first, second } = arcs(t);
  if (t < beats[0]) {
    const open =
      t < 0.658 ? t : 0.658 + 0.166 * (1 - Math.exp(-6 * (t - 0.658)));
    pose(open, sword);
    if (t > 0.542) {
      const k = ease(0.542, beats[0], t);
      blend(sword, Math.max(2.996, first), k);
      sword.position.y -= 0.31 * k * (1 - k) * 4;
    }
  } else if (t <= 2.768) pose(first, sword);
  else if (t < 3.14) {
    // Change sides with the grip close to the ribs. Leading the rotation
    // with the guard keeps the edge from flipping in place at the nadir.
    const u = (t - 2.768) / 0.372;
    const lift = u * u * (3 - 2 * u);
    pose(4.614 + 0.15 * (1 - Math.exp(-rise * (t - 2.768))), sword);
    blend(sword, 1.138 - 0.034 * (1 - Math.exp(-pickUp * (3.14 - t))), lift);
    const arch = u * u * (1 - u) * (1 - u) * 16;
    // Lead with the point, then let the grip catch up on the descent.
    sword.rotateZ(-0.126 * arch);
    sword.position.y -= 0.386 * arch;
    sword.position.x += 0.43 * arch;
  } else if (t <= 4.6) pose(second, sword);
  else if (t < 5.63) {
    // Take the wrist back across the body while the fast water escapes.
    const u = (t - 4.6) / 1.03;
    const k = u * u * (3 - 2 * u);
    const at = right(4.6) + 0.079 * (1 - Math.exp(-carry * (t - 4.6)));
    pose(at, sword);
    blend(sword, 5.63 - 0.125 * (1 - Math.exp(-(5.63 - t) / 0.125)), k);
    const pull = 16 * u * u * (1 - u) * (1 - u);
    sword.position.x -= 0.716 * pull;
    sword.position.y += 0.142 * pull;
  } else return pose(t, sword).width;
  return span(t) - 7.92 * ease(5.59, 6.987, t);
}

export function linkedPose(seconds: number, sword: T.Group) {
  const t = loopTime(seconds);
  const width = basePose(t, sword);
  const weight = ease(0.53, 1.096, t) * (1 - ease(5.19, 6.33, t));
  swivel.setFromAxisAngle(axis, pitch * weight);
  sword.position.applyQuaternion(swivel);
  sword.position.y += lift * weight;
  sword.quaternion.premultiply(swivel);
  return width;
}
