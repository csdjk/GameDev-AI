// Observe the real renderer without adding test hooks to the viewer.
window.__THREE_DEVTOOLS__ = new EventTarget();
__THREE_DEVTOOLS__.addEventListener("observe", ({ detail: renderer }) => {
  if (!renderer.isWebGLRenderer) return;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    // Ignore the studio's mirrored camera under the ground.
    const actor = camera.isPerspectiveCamera && camera.position.y > 0 && scene.getObjectByName("Snow walker");
    if (actor) window.snow = { renderer, scene, camera, actor };
    return render(scene, camera);
  };
});

// Compare the same pose and camera with just the rig's shadow casting disabled.
// A painted ellipse or an unconnected shadow map gives identical frames.
window.checkSnowShadow = () => {
  const { renderer, scene, camera, actor } = snow;
  const meshes = [];
  actor.traverseVisible(node => { if (node.isMesh && node.castShadow) meshes.push(node); });
  if (!meshes.length) throw Error("Snow walker has no Three.js shadow casters");
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const target = renderer.getRenderTarget();
  function frame() {
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }
  try {
    const shaded = frame();
    for (const mesh of meshes) mesh.castShadow = false;
    const lit = frame();
    let count = 0;
    for (let i = 0; i < lit.length; i += 4) if (lit[i] - shaded[i] > 12) count++;
    if (count < w * h * .0002) throw Error("Snow did not receive the rig shadow: " + count);
    return count;
  } finally {
    for (const mesh of meshes) mesh.castShadow = true;
    renderer.setRenderTarget(target);
  }
};

window.checkSnowLook = (locked, before, bounded = false) => {
  const { renderer, camera } = snow;
  if (document.pointerLockElement !== (locked && !bounded ? renderer.domElement : null))
    throw Error("Unexpected snow canvas pointer lock, expected " + locked);
  if ((getComputedStyle(renderer.domElement).cursor === "none") !== locked)
    throw Error("Snow cursor visibility did not follow mouse control");
  const direction = camera.getWorldDirection(camera.position.clone()).toArray();
  if (before) {
    const change = Math.hypot(...direction.map((v, i) => v - before[i]));
    if (locked ? change < .01 : change > .001)
      throw Error("Unexpected camera motion without a mouse button: " + change);
  }
  return direction;
};
