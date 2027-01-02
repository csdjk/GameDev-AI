import * as T from "three";
import { curves } from "../quinn-motion";
import { length, radius, arcAt } from "../first-draw/arc";
import { handle } from "../first-draw/poses";

// Time is in sixtieths. Winding the body back also lowers the sword.
// The scabbard reaches back against the dash. At the stop its tail kicks up.
export const leave = 30,
  returnToMouth = 94;
const [x, y, z, azimuth, elevation, edge, draw] = curves([
  // Mouth relative to the solved pelvis, yaw, elevation, edge roll, distance out.
  [0, 0.328, 0.147, 0.209, 140, -14, 184, 0],
  [9, 0.343, 0.136, 0.201, 137, -13, 189, 0],
  [17, 0.332, 0.119, 0.257, 137, 2, 201, 0],
  [21, 0.331, 0.117, 0.281, 135, 10, 206, 0.028],
  [25, 0.332, 0.116, 0.287, 135, 13, 211, 0.044],
  [27, 0.342, 0.114, 0.224, 136, 9, 217, 0.176],
  [28, 0.352, 0.122, 0.111, 143, 4, 219, 0.349],
  [29, 0.361, 0.153, -0.029, 150, 2, 232, 0.678],
  [30, 0.348, 0.204, -0.179, 156, 0, 244, length + 0.032],
  [31, 0.356, 0.208, -0.222, 160, -1, 249, length + 0.25],
  [33, 0.381, 0.231, -0.125, 162, 2, 242, length + 0.32],
  [35, 0.451, 0.214, 0.129, 148, 6, 226, length + 0.32],
  [38, 0.482, 0.184, 0.296, 143, 13, 216, length + 0.32],
  [41, 0.488, 0.225, 0.298, 141, 19, 215, length + 0.32],
  [48, 0.474, 0.191, 0.273, 142, 16, 209, length + 0.32],
  [61, 0.469, 0.172, 0.264, 143, 12, 202, length + 0.32],
  [74, 0.443, 0.183, 0.196, 148, 1, 190, length + 0.32],
  [85, 0.407, 0.194, -0.048, 156, -12, 185, length + 0.23],
  [94, 0.381, 0.205, -0.254, 154, -15, 190, length + 0.035],
  [97, 0.374, 0.2, -0.239, 153, -15, 190, 0.997],
  [103, 0.354, 0.186, -0.146, 151, -14, 188, 0.739],
  [111, 0.345, 0.17, 0.118, 144, -14, 189, 0.119],
  [114, 0.344, 0.171, 0.145, 143, -13, 189, 0.067],
  [118, 0.344, 0.17, 0.143, 143, -13, 189, 0.061],
  [120, 0.321, 0.142, 0.179, 141, -12, 188, 0],
  [124, 0.324, 0.146, 0.176, 143, -13, 187, 0],
  [144, 0.32, 0.151, 0.155, 148, -17, 183, 0],
]);
export const slide = draw;
const d = Math.PI / 180,
  e = new T.Euler(),
  spin = new T.Quaternion(),
  Z = new T.Vector3(0, 0, 1);
function rail(f: number, m: T.Vector3, q: T.Quaternion) {
  m.set(x(f), y(f), z(f));
  q.setFromEuler(e.set(edge(f) * d, (azimuth(f) - 90) * d, elevation(f) * d, "YZX"));
}
function inTrack(f: number, m: T.Vector3, q: T.Quaternion, g: T.Vector3, b: T.Quaternion) {
  const s = draw(f);
  arcAt(-s, g).applyQuaternion(q).add(m);
  b.copy(q).multiply(spin.setFromAxisAngle(Z, -s / radius));
}
function boundary(f: number): [number, ...number[]] {
  const m = new T.Vector3(),
    g = new T.Vector3(),
    q = new T.Quaternion(),
    b = new T.Quaternion();
  rail(f, m, q);
  inTrack(f, m, q, g, b);
  g.add(new T.Vector3(-handle, 0, 0).applyQuaternion(b));
  e.setFromQuaternion(b, "YZX");
  return [f, g.x, g.y, g.z, e.y / d + 90, e.z / d, e.x / d + 360];
}

// A rising diagonal. Lead with the elbow, drag the point, then unfold at speed.
// After the low landing the blade stays above the shoulder while the body continues down.
const [gx, gy, gz, yaw, up, roll] = curves([
  boundary(29.75),
  boundary(leave),
  [31, -0.124, 0.224, 1.033, 132, -14, 273],
  [32, -0.104, 0.301, 1.109, 104, -17, 282],
  [33, -0.133, 0.407, 1.133, 66, -13, 284],
  [34, -0.312, 0.573, 1.042, 5, -2, 279],
  [35, -0.598, 0.714, 0.896, -45, 13, 272],
  [36, -0.827, 0.756, 0.637, -70, 22, 262],
  [38, -0.966, 0.746, 0.546, -85, 29, 246],
  [41, -0.968, 0.681, 0.498, -93, 34, 238],
  [46, -0.967, 0.669, 0.496, -92, 32, 234],
  [54, -0.968, 0.651, 0.504, -90, 28, 230],
  [63, -0.96, 0.632, 0.506, -88, 26, 222],
  [72, -0.85, 0.6, 0.374, -93, 13, 207],
  [77, -0.787, 0.555, 0.527, -85, -13, 198],
  [82, -0.549, 0.664, 0.711, -63, -42, 186],
  [86, -0.338, 0.687, 0.748, -9, -61, 177],
  [89, -0.221, 0.632, 0.806, 79, -55, 171],
  [92, -0.164, 0.537, 0.833, 139, -24, 180],
  boundary(returnToMouth),
  boundary(94.5),
]);

export function place(f: number, hip: T.Vector3, saya: T.Object3D, sword: T.Object3D) {
  const m = saya.position,
    q = saya.quaternion,
    b = sword.quaternion,
    g = sword.position;
  rail(f, m, q);
  m.add(hip);
  if (f <= leave || f >= returnToMouth) inTrack(f, m, q, g, b);
  else {
    b.setFromEuler(e.set(roll(f) * d, (yaw(f) - 90) * d, up(f) * d, "YZX"));
    g.set(handle, 0, 0).applyQuaternion(b).add(hip);
    g.x += gx(f);
    g.y += gy(f);
    g.z += gz(f);
  }
}
