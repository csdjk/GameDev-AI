import * as T from "three";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { attachImpact, cinema, studioBounds } from "../examples/shot";
import { createSequence } from "./sequence";
import { DURATION, HIT, playbackTime } from "./score";

type Host = Pick<WebGLContext, "scene" | "camera" | "renderer" | "requestDraw" | "setPostEffect">;

// The host keeps the user orbit. The moving shot is applied only while drawing,
// so playback, reset and shared views never accumulate recoil or dolly motion.
export async function createDemo({ scene, camera, renderer, requestDraw, setPostEffect }: Host) {
  const sequence = await createSequence(scene);
  const screen = cinema(camera);
  const releaseImpact = attachImpact(screen, renderer, setPostEffect);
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
  const delta = new T.Vector3();
  let speed = 1, time = 0, prepared = false;
  return {
    layout: {
      kind: "grounded",
      supportY: 0,
      motion: new T.Box3(new T.Vector3(-19, -2.5, -19), new T.Vector3(19, 8, 19)),
    },
    studioBounds: studioBounds(),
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
    renderShot(cam, target, present) {
      if (!prepared) {
        // Warm the plunge materials with the host's lights, without displaying the pose.
        try {
          sequence.update(playbackTime(HIT + 3));
          renderer.compile(sequence.stage, cam, scene);
          prepared = true;
        } finally {
          sequence.update(time);
        }
      }
      eye.copy(cam.position);
      rotation.copy(cam.quaternion);
      const zoom = cam.zoom;
      offset.setFromVector3(delta.subVectors(eye, target));
      screen.view.yaw = offset.theta;
      screen.view.pitch = Math.PI / 2 - offset.phi - 0.53;
      screen.view.zoom = offset.radius / home.length();
      screen.view.pan.copy(target);
      try {
        screen.aim(sequence.frame.value);
        present();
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
      releaseImpact();
      sequence.dispose();
    },
  } satisfies PreviewEffect;
}
