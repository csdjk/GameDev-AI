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
