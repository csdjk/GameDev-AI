import * as T from "three";

/** Reflection attachments contain premultiplied scene color and geometry coverage.
 * The display-only backdrop must never replace the material's environment.
 */
export function captureReflectionGeometry<TValue>(
  renderer: T.WebGLRenderer, scene: T.Scene, draw: () => TValue,
): TValue {
  const background = scene.background;
  const color = renderer.getClearColor(new T.Color()).clone();
  const alpha = renderer.getClearAlpha();
  const clear = renderer.autoClearColor;
  const hidden = new Map<T.Object3D, boolean>();
  function hide(object: T.Object3D) {
    if (!hidden.has(object)) { hidden.set(object, object.visible); object.visible = false; }
  }
  for (const object of scene.userData.studioBackdrop ?? []) hide(object);
  scene.traverse(object => {
    if (object.userData.displayOnlySky) hide(object);
    // A WebGPU subject is composited after the main camera pass. Its Three.js
    // meshes still belong in the studio's WebGL mirror.
    if (object.userData.reflectionOnly && !object.visible) {
      hidden.set(object, false);
      object.visible = true;
    }
  });
  scene.background = null;
  renderer.setClearColor(0, 0);
  renderer.autoClearColor = true;
  try { return draw(); }
  finally {
    scene.background = background;
    renderer.setClearColor(color, alpha);
    renderer.autoClearColor = clear;
    for (const [object, visible] of hidden) object.visible = visible;
  }
}
