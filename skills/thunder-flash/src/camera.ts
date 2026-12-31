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
  return (cam: T.PerspectiveCamera, target: T.Vector3, show: () => void, f: number, hasTarget = true) => {
    eye.copy(cam.position);
    bearing.subVectors(eye, target);
    const full = extent(cam.aspect);
    const zoom = (bearing.length() * tangent) / full;
    const margin = 1 + 0.045 * (1 - T.MathUtils.smoothstep(cam.aspect, 0.7, 1.6));
    let view = full;
    focus.copy(wide);

    // Cut on the push-off flash. Both shots hold through their fast action.
    if (f < LAUNCH + 0.5) {
      // Leave room for the standing pose as well as the crouch. On wide
      // screens put the extra space behind the fighter, away from the target.
      view = Math.max(1.48, (2.04 * margin) / cam.aspect);
      const lead = Math.max(0, view * cam.aspect - 3.55);
      focus.copy(charge);
      focus.x += lead;
      focus.z += lead * dashSlope;
    } else if (f > BRAKE) {
      // Move in once, then hold both subjects through the raised blade,
      // sheathing and the fall. A manual close zoom still favours the hands.
      const group = hasTarget ? T.MathUtils.smoothstep(zoom, 0.5, 0.96) : 0;
      const end = Math.max(2.04, (T.MathUtils.lerp(2.22, 4.18, group) * margin) / cam.aspect);
      const t = T.MathUtils.smootherstep(f, BRAKE, 86);
      // Ease projected size so a perspective dolly doesn't rush the last few frames.
      const u = (full * t) / T.MathUtils.lerp(end, full, t);
      focus.lerpVectors(hands, finish, group).lerp(wide, 1 - u);
      view = T.MathUtils.lerp(full, end, u);
    }

    const weight = 0.5 + 0.5 * Math.min(1, zoom);
    try {
      cam.position.add(focus.sub(wide)).addScaledVector(bearing, (view / full - 1) * weight);
      cam.updateMatrixWorld();
      show();
    } finally {
      cam.position.copy(eye);
      cam.updateMatrixWorld();
    }
  };
}
