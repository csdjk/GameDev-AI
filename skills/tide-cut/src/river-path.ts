import * as T from "three";
import { sin, cos, ease, pose, length } from "./motion";
import { profile } from "./blade";

// Sampling by time keeps the world-space trace identical when seeking,
// playing slowly or looking back through the exported sword animation.
const sword = new T.Group();
const a = new T.Vector3(),
  b = new T.Vector3();
export const liftOff = 5.137;
export function current(t: number, linger = 1) {
  const lead = Math.min(liftOff, t);
  const span =
    (0.404 +
      0.606 * ease(3.16, 4.13, t) +
      0.021 * ease(4.16, 4.67, t) -
      0.406 * ease(4.147, 4.714, t) +
      0.146 * ease(4.733, 5.245, t)) *
    linger;
  const tail = Math.max(3.01, lead - span + 1.14 * ease(5.096, 5.724, t));
  return { lead, tail };
}
export function edgeAt(weapon: T.Group, u: number, out: T.Vector3) {
  const { back, width } = profile(u);
  return out
    .set(u * length, back - width, 0)
    .applyQuaternion(weapon.quaternion)
    .add(weapon.position);
}
export function section() {
  return {
    p: new T.Vector3(),
    across: new T.Vector3(),
    up: new T.Vector3(),
    forward: new T.Vector3(),
    r: 0,
    s: 0,
  };
}
export type Plane = ReturnType<typeof section>;

// The very same outer streamline supports the sheet, the folded rim,
// its detached spindrift and the moving reflection on the lake.
function route(s: number, t: number, p: T.Vector3) {
  pose(s, sword);
  edgeAt(sword, 1, p);
  const age = Math.max(0, t - s),
    free = ease(0.011, 0.214, age);
  const loose = Math.max(t - liftOff, 0);
  const settle = ease(0.188, 1.09, age);
  p.x +=
    free * (0.067 * sin(12.1 * s - 4.1 * t) + 0.021 * cos(28 * s - 10.4 * t)) +
    loose * (0.537 + 0.32 * sin(20 * s));
  p.y +=
    free * (0.073 * sin(11 * s - 2.7 * t) + 0.029 * cos(32 * s - 4 * t)) -
    0.721 * settle -
    loose * loose * (8.55 + 2.13 * sin(15 * s));
  p.z += free * 0.143 * sin(18 * s + 3 * t) + 0.198 * settle;
  return p;
}
const upright = new T.Vector3(0, 1, 0);
export function flowFrame(s: number, t: number, out: Plane, smooth = false) {
  const step = smooth ? 0.064 : 0.011;
  const { forward, up, across } = out;
  forward.subVectors(route(s + step, t, a), route(s - step, t, b)).normalize();
  route(s, t, out.p);
  across
    .crossVectors(forward, upright)
    .normalize()
    .applyAxisAngle(forward, 0.137 * sin(6 * s));
  up.crossVectors(across, forward);
  out.s = s;
  out.r = 0.43 + 0.67 * ease(3.32, 3.91, s);
  return out;
}
