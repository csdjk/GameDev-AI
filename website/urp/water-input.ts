import * as T from "three";
import { bindCanvasTap } from "../ui/canvas-tap";
import { waterImpulses } from "../water-impulses";
import type { UrpEntry } from "./catalog";
import type { Controls } from "./surfaces";

export function bindUrpWater(root: T.Object3D, camera: T.Camera, canvas: HTMLCanvasElement, item: UrpEntry, uniforms: Controls) {
  if (item.kernel !== "wet" && item.kernel !== "ripple")
    return { dispose() {}, snapshot: () => () => {} };
  const impulses = waterImpulses();
  const tileCenter = new T.Vector2(.5, .5);
  uniforms.contactPoints = impulses.uniform;
  uniforms.tileCenter = { value: tileCenter };
  const lastDrop = uniforms.lastDrop = { value: -1 };
  const ray = new T.Raycaster(), pointer = new T.Vector2();
  const dispose = bindCanvasTap(canvas, point => {
    camera.updateMatrixWorld();
    root.updateWorldMatrix(true, true);
    ray.setFromCamera(pointer.set(point.x * 2 - 1, point.y * 2 - 1), camera);
    const hit = ray.intersectObject(root, true)[0];
    if (!hit?.uv) return;
    if (item.kernel === "wet") {
      // Use the projected surface position so drops cross the sphere's UV seam.
      const local = hit.object.worldToLocal(hit.point);
      impulses.add(local.x * .5 + .5, local.z * .5 + .5, uniforms.clock.value);
    } else if (item.variant === 1) {
      tileCenter.copy(hit.uv);
    } else {
      if (item.variant === 0) {
        tileCenter.copy(hit.uv);
        lastDrop.value = uniforms.clock.value;
      }
      impulses.add(hit.uv.x, hit.uv.y, uniforms.clock.value);
    }
  });
  return {
    dispose,
    snapshot() {
      const restoreImpulses = impulses.snapshot();
      const center = tileCenter.clone(), drop = lastDrop.value;
      return () => {
        restoreImpulses();
        tileCenter.copy(center);
        lastDrop.value = drop;
      };
    },
  };
}
