import * as T from "three";
import { ease } from "../../tide-cut/src/motion";
import { advance } from "./pose";

const origin = new T.Vector3(0.02, 1.61, 0.16);
const fov = 34;
const slope = Math.tan(T.MathUtils.degToRad(fov / 2));
const height = (aspect: number) => Math.max(2.04, 3.76 / aspect);
const ringHeight = (aspect: number) => Math.max(2.04, 2.35 / aspect);

// One continuous take. Move around the scabbard side during the draw, leave
// space above the tip before it rises, then coast around the ring as it turns.
export function makeShot(canvas?: HTMLCanvasElement) {
  // Reserve the upper part of a short portrait view for the studio's two
  // rows of controls. A tall view already has room above the raised tip.
  let margin = 0;
  function home(aspect: number) {
    const narrow = canvas && canvas.clientWidth <= 540 && aspect < 1.35;
    const covered = narrow ? 112 / Math.max(1, canvas.clientHeight) : 0;
    margin = narrow
      ? T.MathUtils.clamp(
          2.12 * (covered - 0.5 + 1 / ringHeight(aspect)),
          0,
          0.32,
        )
      : 0;
    const extent = Math.max(height(aspect), 2.04 / (1 - margin));
    const target = origin.clone();
    target.y += margin * extent * 0.9;
    const eye = new T.Vector3(0.33, 0.108, 1)
      .setLength(extent / slope)
      .add(target);
    return { eye, target, fov };
  }
  const eye = new T.Vector3(),
    aim = new T.Vector3();
  const rotation = new T.Quaternion(),
    offset = new T.Spherical();
  function draw(
    camera: T.PerspectiveCamera,
    target: T.Vector3,
    show: () => void,
    frame: number,
    targetVisible = false,
  ) {
    const wide = Math.max(height(camera.aspect), 2.04 / (1 - margin));
    const load = ease(3, 20, frame) * (1 - ease(26, 40, frame));
    // Keep the camera behind the dash and let the point clear the frame
    // centre before catching up. Lead the return as the sword turns over.
    const lunge = ease(28, 43, frame) * (1 - ease(86, 102, frame));
    const cut = ease(28, 46, frame);
    const crest = ease(38, 46, frame);
    const settle = ease(44, 65, frame);
    const recover = ease(83, 106, frame);
    const drift = ease(53, 109, frame);
    const hold = crest * (1 - recover);
    const close = Math.max(
      (1.19 - 0.321 * load) / (1 - margin),
      (1.43 - 0.22 * load) / camera.aspect,
    );
    const open =
      Math.max(ringHeight(camera.aspect), 2.04 / (1 - margin)) *
      (1.038 - 0.053 * settle);
    const travel = cut * (1 - recover);
    // In the optional travelling shot, settle on both hands and the
    // distant target before the sword seats. Stay wide for the debris.
    const spread = targetVisible
      ? ease(73, 97, frame) * (1 - ease(149, 165, frame))
      : 0;
    const view = T.MathUtils.lerp(
      T.MathUtils.lerp(close, open, travel),
      wide,
      spread,
    );
    const azimuth =
      (-0.21 - load * 0.48 + (0.38 * drift - 0.14 * cut) * (1 - recover)) *
      (1 - spread);
    const lift = (-0.083 * cut * (1 - recover) + 0.025 * load) * (1 - spread);
    const footfall = ease(34, 36, frame) * (1 - ease(36, 40, frame));
    const recoil = ease(42.7, 44.5, frame) * (1 - ease(44.5, 51, frame));
    eye.copy(camera.position);
    rotation.copy(camera.quaternion);
    offset.setFromVector3(aim.subVectors(eye, target));
    // Add the shot to the user's orbit, leaving their pan and zoom intact.
    offset.theta += azimuth;
    offset.phi -= lift;
    offset.makeSafe();
    offset.radius *= (view + 0.09 * recoil) / wide;
    aim.set(
      0.91 + advance - 0.055 * load - (1.1 + advance) * lunge,
      0.978 - 0.235 * load,
      0.11 + 0.07 * load,
    );
    aim.x *= 1 - crest * (1 - ease(84, 99, frame));
    aim.y = T.MathUtils.lerp(aim.y, origin.y, hold);
    aim.z = T.MathUtils.lerp(aim.z, origin.z, hold);
    aim.lerp(origin, spread);
    aim.sub(origin).add(target);
    aim.x += 0.037 * recoil;
    aim.y +=
      0.08 * (travel - hold) -
      0.045 * recoil -
      0.036 * footfall +
      (view - wide) * margin * 0.9;
    try {
      camera.position.setFromSpherical(offset).add(aim);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      show();
    } finally {
      camera.position.copy(eye);
      camera.quaternion.copy(rotation);
      camera.updateMatrixWorld();
    }
  }
  // The studio refits the orbit to this box on resize. Keep its centre
  // on the same mark as the fixed shot, including the pre-dash scabbard.
  const framing = new T.Box3().setFromCenterAndSize(
    origin,
    new T.Vector3(7.52, 3.76, 1.5),
  );
  return { home, draw, framing };
}
