import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";

const { lerp, smoothstep } = MathUtils;

// All angles are in the traveler's frame. Interpolate the bearing itself so
// that a long recovery goes around the front, never through the torso.
export function createYaeMotion() {
  const rest = new Vector3(), angles = new Vector3(), start = new Vector3();
  const x = new Vector3(), y = new Vector3(), z = new Vector3();
  const basis = new Matrix4();

  function orient(out: Quaternion, { x: bearing, y: elevation, z: roll }: Vector3) {
    const s = Math.sin(bearing), c = Math.cos(bearing);
    const h = Math.sin(elevation), r = Math.cos(elevation);
    y.set(s * r, h, c * r);
    // Tangent to the meridian stays well defined even over the shoulder.
    x.set(s * h, -r, c * h).applyAxisAngle(y, -roll);
    z.crossVectors(x, y);
    out.setFromRotationMatrix(basis.makeBasis(x, y, z));
  }

  function idle(time: number, ready: Quaternion) {
    rest.set(-1.7 + 0.035 * Math.sin(time), -0.46 + 0.03 * Math.sin(time * 1.7),
      -0.72 + 0.04 * Math.sin(time * 1.7 - 0.6));
    orient(ready, rest);
  }

  function sample(combo: number, t: number, fade: number, release: number, pose: number[], slot: Quaternion) {
    // The waist leads the elbow, the point follows last. Leave room at the
    // end of each stroke to interrupt it smoothly with the next one.
    const turn = smoothstep(t, 0.105, 0.365);
    const reach = smoothstep(t, 0.135, 0.396);
    const arc = smoothstep(t, 0.16, 0.424);
    const sweep = Math.sin(Math.PI * reach);
    const rise = smoothstep(t, 0.15, 0.44);
    let azimuth: number, elevation: number, roll: number;
    let armYaw: number, armLift: number;
    if (combo === 0) {
      // Low outside draw, rising into a suspended cross-body pose.
      pose[0] = lerp(-0.65, 0.84, turn);
      pose[1] = -0.12 * turn;
      armYaw = lerp(-1.62, 0.81, reach);
      armLift = -0.64 + 0.81 * reach + 0.21 * sweep;
      azimuth = lerp(-1.98, 1.41, arc);
      elevation = lerp(-0.54, 0.52, rise);
      roll = lerp(-0.86, 1.12, arc);
    } else if (combo === 1) {
      // Open the sleeve and reverse through a shallow, lower crescent.
      pose[0] = lerp(0.91, -0.78, turn);
      pose[1] = 0.08 * sweep;
      armYaw = lerp(0.99, -1.59, reach);
      armLift = -0.17 + 0.14 * sweep - 0.13 * reach;
      azimuth = lerp(1.78, -1.8, arc);
      elevation = 0.08 - 0.41 * sweep - 0.13 * arc;
      roll = lerp(1.09, -0.94, arc);
    } else {
      // Lift clear of the hair, then let the falling arc pass the far knee.
      pose[0] = lerp(-0.57, 0.71, turn);
      pose[1] = lerp(-0.23, 0.16, reach);
      armYaw = lerp(-1.12, 0.61, reach);
      armLift = lerp(0.92, -0.46, reach);
      azimuth = lerp(-1.22, 1.18, arc);
      elevation = lerp(1.16, -0.62, smoothstep(t, 0.173, 0.36));
      roll = lerp(-0.71, 0.98, arc);
    }
    angles.set(azimuth, elevation, roll).lerp(start, 1 - fade).lerp(rest, release);
    // Unfold the wrist before lowering the arm back to the hip.
    angles.y += (combo === 2 ? 0.38 : 0.18) * Math.sin(Math.PI * release);
    orient(slot, angles);
    pose[3] = Math.sin(armYaw) * Math.cos(armLift);
    pose[4] = Math.sin(armLift);
    pose[5] = Math.cos(armYaw) * Math.cos(armLift);
    // Forearm leads the palm slightly on extension. The socket keeps
    // its fixed translation and the hand solver limits the remaining bend.
    const flex = 0.5 + 0.2 * sweep;
    x.multiplyScalar(Math.cos(flex)).addScaledVector(y, Math.sin(flex)).toArray(pose, 6);
  }

  return {
    idle,
    sample,
    settle: () => angles.copy(rest),
    begin: () => start.copy(angles),
  };
}
