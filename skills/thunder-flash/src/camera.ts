import * as T from "three";
import { BRAKE, LAUNCH, dashSlope } from "./pose";

const fov = 35;
const tangent = Math.tan((fov * Math.PI) / 360);
const extent = (aspect: number) => Math.max(2.71, 6.98 / aspect);
const wide = new T.Vector3(-1.35, 1.06, 0.02);
const charge = new T.Vector3(2.92, 1.02, -0.34);
const hands = new T.Vector3(-5.74, 1.12, 0.36);
// Keep the space beyond the low side of the cut in frame through touchdown.
const finish = new T.Vector3(-3.37, 1.23, 0.18);

// The camera holds the whole path during travel. A higher eye separates
// the near and far sides of the orbit without following its rotation.
export const shots = {
  first:    [LAUNCH + 0.5, BRAKE, 6.98, 1.06],
  six:      [13, 68, 7.86, 1.62],
  eight:    [12, 68, 7.86, 1.62],
  godspeed: [49, 68, 7.18, 1.31],
  rice:     [24, 72, 7.02, 1.56],
  swarm:    [24, 72, 7.12, 1.18],
  distant:  [26, 71, 7.57, 1.77],
  heat:     [23, 73, 7.12, 1.58],
  burst:    [25, 76, 7.61, 1.64],
  dragon:   [37, 77, 7.52, 1.75],
} as const;
export type Technique = keyof typeof shots;

export function home(aspect: number) {
  const target = wide.clone();
  const slim = 1 - T.MathUtils.smoothstep(aspect, 0.56, 1.35);
  const eye = new T.Vector3(-dashSlope, 0.16 + 0.17 * slim, 1).setLength(extent(aspect) / tangent).add(target);
  return { eye, target, fov };
}

export function makeShot() {
  const eye = new T.Vector3();
  const bearing = new T.Vector3();
  const focus = new T.Vector3();
  const savedRotation = new T.Quaternion(), axis = new T.Vector3(), center = new T.Vector3();
  return (cam: T.PerspectiveCamera, target: T.Vector3, show: () => void, f: number, hasTarget = true,
    form: Technique = "first") => {
    const [opening, stop, halfWidth, centerY] = shots[form];
    eye.copy(cam.position);
    bearing.subVectors(eye, target);
    const full = extent(cam.aspect);
    const zoom = (bearing.length() * tangent) / full;
    const margin = 1 + 0.045 * (1 - T.MathUtils.smoothstep(cam.aspect, 0.7, 1.6));
    const fullView = form === "first" ? full : Math.max(full, halfWidth / cam.aspect, 3.05);
    let view = fullView;
    center.copy(wide).y = centerY;
    focus.copy(center);

    // Cut on the push-off flash. Both shots hold through their fast action.
    if (f < opening) {
      // Leave room for the standing pose as well as the crouch. On wide
      // screens put the extra space behind the fighter, away from the target.
      view = Math.max(1.48, (2.04 * margin) / cam.aspect);
      const lead = Math.max(0, view * cam.aspect - 3.55);
      focus.copy(charge);
      focus.x += lead;
      focus.z += lead * dashSlope;
      if (form === "godspeed") focus.set(3.47 + lead, 1.05, -2.34 + lead * dashSlope);
    } else if (f < 59 && (form === "rice" || form === "heat" || form === "burst" || form === "distant" || form === "dragon")) {
      // Keep the blade and the target together during the wind-up. Open
      // the frame before contact so the dash has room to travel left.
      const reveal = T.MathUtils.smootherstep(f, form === "dragon" ? 48 : 47, 59);
      focus.x = T.MathUtils.lerp(1.45, center.x, reveal);
      view = T.MathUtils.lerp(Math.max(2.61, 4.79 / cam.aspect), fullView, reveal);
    } else if (f > stop) {
      // Move in once, then hold both subjects through the raised blade,
      // sheathing and the fall. A manual close zoom still favours the hands.
      const group = hasTarget ? T.MathUtils.smoothstep(zoom, 0.5, 0.96) : 0;
      const end = Math.max(2.04, (T.MathUtils.lerp(2.22, 4.18, group) * margin) / cam.aspect);
      const t = T.MathUtils.smootherstep(f, stop, Math.max(86, stop + 15));
      // Ease projected size so a perspective dolly doesn't rush the last few frames.
      const u = (fullView * t) / T.MathUtils.lerp(end, fullView, t);
      focus.lerpVectors(hands, finish, group).lerp(center, 1 - u);
      view = T.MathUtils.lerp(fullView, end, u);
    }

    const weight = 0.5 + 0.5 * Math.min(1, zoom);
    const lift = form === "swarm" && f >= opening ? 0.38 * (1 - T.MathUtils.smootherstep(f, 53, 60)) : 0;
    savedRotation.copy(cam.quaternion);
    try {
      if (lift) {
        axis.set(1, 0, 0).applyQuaternion(savedRotation);
        bearing.applyAxisAngle(axis, -lift);
        cam.position.copy(target).add(bearing);
        cam.rotateOnWorldAxis(axis, -lift);
      }
      cam.position.add(focus.sub(wide)).addScaledVector(bearing, (view / full - 1) * weight);
      cam.updateMatrixWorld();
      show();
    } finally {
      cam.position.copy(eye);
      cam.quaternion.copy(savedRotation);
      cam.updateMatrixWorld();
    }
  };
}
