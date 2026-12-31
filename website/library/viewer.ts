import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createStudio, createStudioCamera, configureStudioOrbit } from "../catalog/studio";
import { acquirePreviewRuntime } from "../ui/preview-runtime";
import type { Performance } from "../animation/types";
import { measurePerformance } from "../animation/object";

export type View = "home" | "front" | "side" | "back";

export function createViewer(canvas: HTMLCanvasElement, advance: (dt: number) => void) {
  const runtime = acquirePreviewRuntime({ canvas, alpha: true, antialias: false, powerPreference: "high-performance" });
  const { renderer, signal } = runtime;
  const scene = new T.Scene(), camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "library");
  runtime.defer(studio.dispose);
  const orbit = new OrbitControls(camera, canvas);
  configureStudioOrbit(orbit, .3, 40);
  orbit.enableDamping = false;
  studio.setLightOrbit(orbit);
  runtime.defer(() => orbit.dispose());
  let current: Performance | undefined;
  let dirty = true, view: View = "home", custom = false;
  const bounds = new T.Box3();
  let anchor: T.Object3D | undefined;
  const lastAnchor = new T.Vector3(), shift = new T.Vector3();

  function invalidate() {
    dirty = true;
    studio.resetHistory();
  }

  function frame(next: View = "home") {
    view = next;
    if (!current) return;
    const broad = bounds.max.x - bounds.min.x > bounds.max.y - bounds.min.y;
    const pitch = next === "home" ? (broad && current.duration ? .12 : .205) : .045;
    const yaw = { home: broad && current.duration ? .08 : .32, front: 0, side: Math.PI / 2, back: Math.PI }[next];
    const direction = new T.Vector3().setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);
    bounds.getCenter(orbit.target);
    const right = new T.Vector3().crossVectors(camera.up, direction).normalize();
    const up = new T.Vector3().crossVectors(direction, right);
    const tangent = Math.tan(T.MathUtils.degToRad(camera.fov * .5));
    const p = new T.Vector3();
    let distance = 0;
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          p.set(x, y, z).sub(orbit.target);
          distance = Math.max(distance, p.dot(direction) + Math.max(
            Math.abs(p.dot(up)) / (tangent * .82),
            Math.abs(p.dot(right)) / (tangent * camera.aspect * .89),
          ));
        }
    camera.position.copy(orbit.target).addScaledVector(direction, distance);
    if (anchor) {
      anchor.getWorldPosition(lastAnchor);
      camera.position.add(shift.subVectors(lastAnchor, orbit.target));
      orbit.target.copy(lastAnchor);
    }
    camera.near = Math.max(.001, distance * .001);
    camera.far = Math.max(120, distance * 12);
    camera.updateProjectionMatrix();
    orbit.minDistance = distance * .08;
    orbit.maxDistance = distance * 4;
    orbit.update();
    custom = false;
    invalidate();
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(devicePixelRatio, 2);
    renderer.setDrawingBufferSize(w, h, dpr);
    studio.resize(w, h, dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!custom) frame(view);
    invalidate();
  }
  orbit.addEventListener("change", invalidate);
  orbit.addEventListener("start", () => { custom = true; });
  runtime.observeSize(canvas, resize);
  canvas.addEventListener("webglcontextrestored", resize, { signal });
  resize();

  function release(subject?: Performance) {
    if (!subject) return;
    studio.detachSubject(subject.root);
    subject.dispose();
  }
  runtime.defer(() => release(current));
  runtime.startFrames((_now, elapsed) => {
    if (!current) return;
    advance(elapsed);
    if (dirty || studio.needsSamples()) {
      studio.render();
      dirty = false;
    }
  });

  return {
    frame, signal, ready: studio.settleEnvironment(),
    closeUp(enabled: boolean) {
      // Follow the pivot, not the changing extents of a raised weapon.
      anchor = enabled ? current?.root.getObjectByName("pelvis") ?? current?.root.getObjectByName("Bip001_Pelvis") : undefined;
      camera.zoom = enabled ? 1.85 : 1;
      frame(view);
    },
    show(subject: Performance, time: number, sameModel: boolean) {
      const box = measurePerformance(subject);
      subject.sample(time);
      // Keep the last good rig alive until the new one has rendered a frame.
      const previous = current, previousBox = bounds.clone(), previousView = view;
      const previousAnchor = anchor, zoom = camera.zoom;
      previous?.root.removeFromParent();
      try {
        current = subject;
        anchor = undefined;
        camera.zoom = 1;
        bounds.copy(box);
        scene.add(subject.root);
        studio.attachSubject([subject.root], bounds, subject.floor ?? bounds.min.y);
        frame(sameModel ? view : "home");
        scene.userData.studioTime = time;
        scene.userData.studioPaused = true;
        studio.render();
        dirty = false;
      } catch (error) {
        studio.detachSubject(subject.root);
        subject.root.removeFromParent();
        current = previous;
        if (previous) {
          anchor = previousAnchor;
          camera.zoom = zoom;
          bounds.copy(previousBox);
          scene.add(previous.root);
          studio.attachSubject([previous.root], bounds, previous.floor ?? bounds.min.y);
          frame(previousView);
        }
        throw error;
      }
      release(previous);
    },
    sample(seconds: number, running: boolean, reset = false) {
      current?.sample(seconds);
      if (anchor) {
        anchor.getWorldPosition(shift);
        shift.sub(lastAnchor);
        lastAnchor.add(shift);
        camera.position.add(shift);
        orbit.target.add(shift);
        orbit.update();
      }
      scene.userData.studioTime = seconds;
      scene.userData.studioPaused = !running;
      if (reset) studio.resetHistory();
      dirty = true;
    },
    dispose() { runtime.dispose(false); },
  };
}
