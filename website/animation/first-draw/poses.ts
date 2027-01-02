import * as T from "three";
import { curves } from "../quinn-motion";
import { arcAt, length, radius } from "./arc";

export const fps = 60,
  endFrame = 240;
// +Z is the line of attack. The right foot passes the stationary left foot.
// Frame, pelvis XYZ, hips, ribs, gaze, forward lean, lateral lean.
export const body = curves([
  [0, -0.03, 1.218, -0.58, 12, 18, 16, 6, 0],
  [9, -0.03, 1.206, -0.59, 12, 19, 3, 7, 0],
  [24, 0.01, 1.115, -0.59, 20, 36, -3, 17, -4],
  [38, 0.07, 0.921, -0.52, 26, 46, -5, 33, -2],
  [46, 0.09, 0.923, -0.47, 29, 49, -6, 35, -2],
  [52, 0.1, 1.012, -0.29, 31, 52, -5, 27, -3],
  [58, 0.04, 1.041, 0.02, 25, 54, -3, 18, 0],
  [62, -0.04, 0.978, 0.27, 12, 45, -4, 24, 4],
  [65, -0.09, 0.916, 0.4, -8, 28, -9, 27, 8],
  [69, -0.16, 0.836, 0.53, -32, -9, -13, 31, 12],
  [75, -0.19, 0.827, 0.57, -42, -39, -17, 35, 12],
  [82, -0.17, 0.856, 0.55, -40, -43, -15, 33, 9],
  [98, -0.15, 0.878, 0.53, -39, -42, -8, 30, 7],
  [112, -0.14, 0.883, 0.51, -37, -38, -4, 27, 6],
  [128, -0.08, 0.965, 0.38, -31, -26, -2, 19, 4],
  [143, 0.03, 1.052, 0.07, -4, 16, 7, 15, -2],
  [160, 0.12, 1.163, -0.32, 25, 48, 14, 13, -4],
  [176, 0.07, 1.184, -0.52, 27, 45, 10, 14, -5],
  [203, -0.01, 1.166, -0.59, 17, 30, -4, 13, -3],
  [212, -0.02, 1.158, -0.59, 16, 28, -4, 12, -2],
  [217, -0.02, 1.162, -0.59, 16, 29, -3, 12, -2],
  [240, -0.03, 1.218, -0.58, 12, 18, 16, 6, 0],
]);

// Ball XYZ, yaw, heel lift, roll, knee pole. The rear heel returns gradually.
export const supportFoot = curves([
  [0, 0.273, 0, -0.235, 32, 0, 0, 0.6, 0, 1],
  [40, 0.273, 0, -0.235, 42, 0, 0, 0.84, 0, 1],
  [54, 0.273, 0, -0.235, 39, 3, 0, 0.86, 0, 1],
  [62, 0.273, 0, -0.235, 24, 18, 0, 0.6, 0, 1],
  [74, 0.273, 0, -0.235, 9, 40, 0, 0.15, 0, 1],
  [104, 0.273, 0, -0.235, 10, 36, 0, 0.18, 0, 1],
  [128, 0.273, 0, -0.235, 11, 25, 0, 0.26, 0, 1],
  [151, 0.273, 0, -0.235, 30, 0, 0, 0.53, 0, 1],
  [169, 0.273, 0, -0.235, 36, 0, 0, 0.7, 0, 1],
  [240, 0.273, 0, -0.235, 32, 0, 0, 0.6, 0, 1],
]);

export const stride = curves([
  [0, -0.31, 0, -0.641, -13, 0, 0, -0.4, 0, 1],
  [34, -0.31, 0, -0.641, -14, 0, 0, -0.47, 0, 1],
  [43, -0.31, 0, -0.641, -8, 11, 0, -0.35, 0, 1],
  [47, -0.31, 0, -0.641, -6, 24, 0, -0.26, 0, 1],
  [53, -0.33, 0.132, -0.136, -10, 20, 0, -0.34, 0, 1],
  [57, -0.34, 0.158, 0.578, -10, 2, 0, -0.38, 0, 1],
  [61, -0.3, 0.065, 1.073, -8, -6, 0, -0.41, 0, 1],
  [64, -0.29, 0, 1.185, -6, 0, 0, -0.33, 0, 1],
  [78, -0.29, 0, 1.185, -12, 0, 0, -0.49, 0, 1],
  [122, -0.29, 0, 1.185, -10, 0, 0, -0.36, 0, 1],
  [132, -0.29, 0, 1.185, -8, 4, 0, -0.28, 0, 1],
  [141, -0.32, 0.099, 0.911, -6, 17, 0, -0.24, 0, 1],
  [154, -0.36, 0.165, 0.059, -11, 24, 0, -0.35, 0, 1],
  [169, -0.31, 0, -0.641, -19, 22, 0, -0.48, 0, 1],
  [179, -0.31, 0, -0.641, -18, 0, 0, -0.47, 0, 1],
  [240, -0.31, 0, -0.641, -13, 0, 0, -0.4, 0, 1],
]);

// The mouth is controlled by the left hand; the scabbard moves rearward
// before the shoulders open. Positions are relative to the actual solved hips.
const [mx, my, mz, myaw, mel, mroll, slide] = curves([
  [0, 0.318, 0.136, 0.165, 149, -15, 183, 0],
  [20, 0.342, 0.136, 0.179, 143, -14, 191, 0],
  [27, 0.351, 0.136, 0.17, 141, -14, 193, 0],
  [29, 0.354, 0.139, 0.153, 141, -14, 194, 0.026],
  [42, 0.365, 0.152, 0.15, 145, -11, 204, 0.04],
  [47, 0.372, 0.17, 0.115, 147, -10, 211, 0.104],
  [52, 0.387, 0.192, -0.026, 152, -9, 222, 0.404],
  [56, 0.395, 0.211, -0.197, 159, -9, 235, 0.835],
  [58, 0.39, 0.223, -0.281, 162, -9, 243, length + 0.028],
  [60, 0.392, 0.226, -0.294, 164, -7, 246, length + 0.26],
  [64, 0.412, 0.242, -0.226, 160, -9, 241, length + 0.3],
  [70, 0.46, 0.232, 0.012, 148, -9, 233, length + 0.32],
  [79, 0.474, 0.2, 0.165, 133, -14, 222, length + 0.32],
  [108, 0.475, 0.187, 0.143, 133, -16, 215, length + 0.32],
  [132, 0.423, 0.188, 0.047, 145, -17, 204, length + 0.32],
  [150, 0.392, 0.217, -0.155, 155, -17, 196, length + 0.22],
  [162, 0.375, 0.203, -0.267, 154, -16, 192, length + 0.022],
  [166, 0.375, 0.197, -0.248, 153, -16, 192, length - 0.035],
  [178, 0.378, 0.191, -0.167, 149, -15, 189, 0.758],
  [189, 0.371, 0.173, -0.042, 146, -15, 186, 0.408],
  [203, 0.335, 0.155, 0.127, 143, -14, 185, 0.067],
  [211, 0.335, 0.155, 0.127, 143, -14, 185, 0.062],
  [214, 0.333, 0.148, 0.163, 143, -14, 186, 0],
  [221, 0.331, 0.144, 0.167, 144, -14, 186, 0],
  [240, 0.318, 0.136, 0.165, 149, -15, 183, 0],
]);

export const handle = 0.13,
  throat = 0.132;
const deg = Math.PI / 180,
  euler = new T.Euler(),
  spin = new T.Quaternion(),
  Z = new T.Vector3(0, 0, 1);
function guide(f: number, mouth: T.Vector3, axis: T.Quaternion) {
  mouth.set(mx(f), my(f), mz(f));
  axis.setFromEuler(euler.set(mroll(f) * deg, (myaw(f) - 90) * deg, mel(f) * deg, "YZX"));
}
function track(f: number, mouth: T.Vector3, axis: T.Quaternion, guard: T.Vector3, blade: T.Quaternion) {
  // A single circular rail: every overlapping point is coincident, not just the tip.
  const s = slide(f);
  arcAt(-s, guard).applyQuaternion(axis).add(mouth);
  blade.copy(axis).multiply(spin.setFromAxisAngle(Z, -s / radius));
}
const leave = 58,
  returnToMouth = 162;
function knot(f: number): [number, ...number[]] {
  const m = new T.Vector3(),
    g = new T.Vector3(),
    q = new T.Quaternion(),
    b = new T.Quaternion();
  guide(f, m, q);
  track(f, m, q, g, b);
  g.add(new T.Vector3(-handle, 0, 0).applyQuaternion(b));
  euler.setFromQuaternion(b, "YZX");
  return [f, g.x, g.y, g.z, 90 + euler.y / deg, euler.z / deg, 360 + euler.x / deg];
}

// Wrist leads, the curved point lags. Only the first pass through +Z has speed.
// On recovery the hand lifts, the point drops and approaches the mouth from outside.
const [hx, hy, hz, yaw, el, roll] = curves([
  knot(leave - 1),
  knot(leave),
  [60, -0.033, 0.411, 0.929, 147, -1, 253],
  [62, -0.025, 0.48, 0.949, 113, 7, 262],
  [64, -0.093, 0.54, 0.981, 65, 11, 268],
  [66, -0.247, 0.558, 0.967, 6, 7, 264],
  [68, -0.501, 0.536, 0.837, -38, 2, 258],
  [71, -0.792, 0.471, 0.558, -76, -9, 252],
  [76, -0.907, 0.394, 0.308, -91, -21, 239],
  [82, -0.901, 0.387, 0.218, -99, -27, 226],
  [95, -0.889, 0.391, 0.244, -98, -26, 216],
  [110, -0.877, 0.411, 0.261, -96, -25, 211],
  [122, -0.785, 0.526, 0.345, -90, -22, 205],
  [132, -0.625, 0.673, 0.53, -76, -38, 199],
  [140, -0.424, 0.675, 0.664, -34, -56, 190],
  [147, -0.273, 0.654, 0.731, 43, -60, 174],
  [153, -0.166, 0.578, 0.813, 121, -39, 173],
  [158, -0.084, 0.503, 0.791, 147, -16, 185],
  knot(returnToMouth),
  knot(returnToMouth + 1),
]);

export function place(f: number, hip: T.Vector3, saya: T.Object3D, sword: T.Object3D) {
  guide(f, saya.position, saya.quaternion);
  saya.position.add(hip);
  if (f <= leave || f >= returnToMouth) {
    track(f, saya.position, saya.quaternion, sword.position, sword.quaternion);
  } else {
    sword.quaternion.setFromEuler(euler.set(roll(f) * deg, (yaw(f) - 90) * deg, el(f) * deg, "YZX"));
    sword.position.set(handle, 0, 0).applyQuaternion(sword.quaternion).add(hip);
    sword.position.x += hx(f);
    sword.position.y += hy(f);
    sword.position.z += hz(f);
  }
}

export { slide, leave, returnToMouth };
