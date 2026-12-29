import * as T from "three";
import { cinema } from "../examples/shot";
import { horizon } from "./floor";
import { createSequence } from "./sequence";
import { DURATION, HIT, playbackTime } from "./score";

type Host = {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  renderer: T.WebGLRenderer;
  requestDraw(): void;
};

// The host keeps the user orbit. The moving shot is applied only while drawing,
// so playback, reset and shared views never accumulate recoil or dolly motion.
export async function createDemo({ scene, camera, renderer, requestDraw }: Host) {
  const sequence = await createSequence(scene);
  const screen = cinema(renderer, scene, camera);
  const savedBackground = scene.background;
  scene.background = horizon;
  camera.fov = 43;
  camera.near = 0.1;
  camera.far = 160;
  camera.updateProjectionMatrix();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const steady = () => {
    screen.view.steady = reduced.matches;
    requestDraw();
  };
  reduced.addEventListener("change", steady);
  steady();
  const home = new T.Vector3().setFromSphericalCoords(6, Math.PI / 2 - 0.53, 0);
  const offset = new T.Spherical(), eye = new T.Vector3(), rotation = new T.Quaternion();
  const delta = new T.Vector3(), size = new T.Vector2();
  let speed = 1, time = 0, prepared = false;
  const draw = () => {
    const output = renderer.getRenderTarget();
    if (!prepared) {
      // The plunge draws the blade trail, dust and both debris batches together.
      // Compile them off screen before showing the requested pose.
      try {
        sequence.update(playbackTime(HIT + 3));
        screen.expose(HIT + 3);
        prepared = true;
      } finally {
        renderer.setRenderTarget(output);
        sequence.update(time);
      }
    }
    screen.draw(sequence.frame.value, output);
  };
  return {
    layout: { kind: "independent" as const },
    homeOffset: home,
    timeline: {
      duration: DURATION,
      advance: (t: number, dt: number) => (t + speed * dt) % DURATION,
    },
    set(values: Record<string, number | string | boolean>) {
      sequence.set(values);
      speed = Number(values.playRate ?? 1);
      screen.view.wide = values.shot === "wide";
    },
    update(t: number) {
      time = t % DURATION;
      sequence.update(time);
    },
    renderShot(cam: T.PerspectiveCamera, target: T.Vector3, present: (render: () => void) => void) {
      renderer.getDrawingBufferSize(size);
      screen.resizeTargets(size.x, size.y);
      eye.copy(cam.position);
      rotation.copy(cam.quaternion);
      const zoom = cam.zoom;
      offset.setFromVector3(delta.subVectors(eye, target));
      screen.view.yaw = offset.theta;
      screen.view.pitch = Math.PI / 2 - offset.phi - 0.53;
      screen.view.zoom = offset.radius / home.length();
      screen.view.pan.copy(target);
      try {
        present(draw);
      } finally {
        cam.position.copy(eye);
        cam.quaternion.copy(rotation);
        if (cam.zoom !== zoom) {
          cam.zoom = zoom;
          cam.updateProjectionMatrix();
        }
        cam.updateMatrixWorld();
      }
    },
    dispose() {
      reduced.removeEventListener("change", steady);
      scene.background = savedBackground;
      screen.dispose();
      sequence.dispose();
    },
  };
}
