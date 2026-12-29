import * as T from "three";
import { shot, linkedShot } from "./shot";
import { timingAt } from "./timing";
import { valley } from "./valley";
import { createSequence } from "../src/sequence";
import { takeTime } from "../src/continuous";
import { ease, plane } from "../src/motion";

// The standalone player frames the cut against the moonlit lake.
export function stage(renderer: T.WebGLRenderer, timed = false) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  const cut = createSequence(scene, timed);
  const view = valley(renderer, scene, camera, timed);

  const normal = new T.Vector3(0, 0, 1).applyQuaternion(plane);
  const elevation = new T.Vector3(),
    right = new T.Vector3();

  const hilt = new T.Vector3();
  const weapon = scene.getObjectByName("Nichirin")!;
  function draw(
    cursor: number,
    aspect: number,
    yaw: number,
    pitch: number,
    scale: number,
    focus: T.Vector3,
  ) {
    const key = timed ? timingAt(cursor) : undefined;
    const seconds = key?.pose ?? takeTime(cursor);
    const width = cut.update(seconds);
    const far = (width - 6.36) / 7.92;
    // Portrait framing rolls the slash and keeps the horizon level.
    const portrait = 1 - ease(0.53, 1.17, aspect);
    const dolly = timed ? shot(seconds) : linkedShot(seconds);
    // Keep room for the recovering tip when rotating the cut for portrait.
    const land =
      ease(4.327, 5.172, seconds) * (1 - ease(5.725, 6.912, seconds));
    const flip = ease(2.445, 3.03, seconds) * (1 - ease(3.209, 3.877, seconds));
    const plunge =
      ease(0.794, 1.357, seconds) * (1 - ease(1.547, 1.949, seconds));
    const roll = timed
      ? 0.94 - 1.451 * land - 1.443 * flip - 0.849 * plunge
      : 0.94 -
        1.451 * land -
        1.16 * ease(0.492, 1.13, seconds) * (1 - ease(1.218, 1.662, seconds)) -
        0.77 * ease(2.32, 2.827, seconds) * (1 - ease(3.388, 3.809, seconds));
    const bank = dolly.bank * (1 - 0.72 * portrait);
    const angle = yaw + dolly.yaw;
    const eye = pitch + dolly.pitch;
    camera.position.setFromSphericalCoords(20, Math.PI / 2 - eye, angle);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(-roll * portrait + bank);
    elevation.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const projected = Math.sqrt(Math.max(0, 1 - normal.dot(elevation) ** 2));
    const height = Math.max(
      width * (0.5625 + 0.45 * portrait),
      far * (11.34 * projected + 2.58),
    );
    const turn = Math.min(1, Math.abs(roll / 0.94));
    const opening = 1 - ease(0.536, 1.147, seconds) + ease(6.21, 7.1, seconds);
    const end = ease(5.368, 5.945, seconds) * (1 - ease(6.449, 6.856, seconds));
    const fit =
      0.984 -
      0.222 * turn +
      0.037 * land -
      0.176 * opening -
      0.079 * end -
      0.327 * plunge * (1 - ease(1.347, 1.629, seconds));
    const displayWidth = 1 - portrait + fit * portrait;
    const frame =
      Math.max(width * displayWidth, aspect * height) *
      (dolly.zoom + portrait * (1 - dolly.zoom) * 0.76);
    // Allow room for the forward dive on oblique, user-controlled views.
    // This depends on the view axes, never on whichever particles survived.
    const offAxis = Math.sin(yaw / 2);
    const orbit = ease(0.008, 0.697, Math.hypot(offAxis * 1.91, pitch * 1.72));
    const flight =
      ease(timed ? 3.23 : 0.48, timed ? 3.94 : 1.27, seconds) *
      (1 - ease(5.46, 6.294, seconds));
    const breadth =
      14.79 +
      1.65 * Math.abs(Math.sin(2 * yaw)) +
      0.91 * Math.abs(Math.sin(yaw));
    const depth = 8.82 + 8.89 * Math.abs(Math.sin(pitch));
    const envelope = Math.max(breadth, depth * aspect);
    const travel = orbit * flight;
    const firstTurn =
      ease(1.294, 1.781, seconds) * (1 - ease(2.39, 2.985, seconds));
    const clearance =
      firstTurn * orbit * ease(0.357, 0.982, Math.abs(pitch)) * 1.872;
    const w = frame + clearance + Math.max(0, envelope - frame) * travel;
    let lift =
      ((far * 0.173 + dolly.y) * (1 - portrait) +
        (dolly.x * 0.64 * roll - 0.14 * land + 0.91 * plunge) * portrait) *
      (1 - 0.76 * travel);
    let centre = dolly.x * (1 - 0.87 * portrait) * (1 - 0.86 * travel);
    let span = w;
    if (key) {
      // Frame the guard relative to a 16:9 film gate. On portrait screens or
      // when orbiting, hand the camera back to the full 3D framing above.
      const weight = ease(1.04, 1.66, aspect) * (1 - orbit);
      const gate = w / key.zoom;
      weapon.getWorldPosition(hilt);
      const x =
        hilt.dot(right) + (0.5 - key.x) * gate * Math.min(1, 16 / (9 * aspect));
      const y =
        hilt.dot(elevation) + ((key.y - 0.5) * gate) / Math.max(aspect, 16 / 9);
      centre += (x - centre) * weight;
      lift += (y - lift) * weight;
      span += (gate - span) * weight;
    }
    if (!timed) {
      // Give the inside crest room to pass under the guard as the wrist rolls.
      const reverse =
        ease(2.245, 2.448, seconds) * (1 - ease(2.69, 2.982, seconds));
      const crossing =
        ease(2.84, 3.388, seconds) * (1 - ease(3.596, 3.99, seconds));
      span *= 1 + 0.167 * portrait * reverse;
      centre -= 0.62 * portrait * reverse * (1 - orbit);
      lift -= (0.287 + portrait * 0.86) * crossing * (1 - orbit);
    }
    centre += focus.dot(right);
    lift += focus.dot(elevation);
    span *= scale;
    camera.left = -span / 2 + centre;
    camera.right = span / 2 + centre;
    camera.top = span / (2 * aspect) + lift;
    camera.bottom = -span / (2 * aspect) + lift;
    camera.updateProjectionMatrix();
    view.draw(seconds, width, angle, eye, dolly, timed ? undefined : weapon);
  }
  return {
    camera,
    elevation,
    right,
    weapon,
    draw,
    set: cut.set,
    initial: view.initial,
    prepare: view.prepare,
    initTextures: () => cut.initTextures(renderer),
    dispose() {
      view.dispose();
      cut.dispose();
    },
  };
}
