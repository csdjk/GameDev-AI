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

// Advance the fixed simulation clock, but let Chromium present each frame.
// Otherwise SwiftShader queues the whole sprint behind one blocking readPixels.
window.stepSnow = async count => {
  const gl = snow.renderer.getContext();
  const powder = snow.scene.getObjectByName("Kicked snow");
  let sprayed = false;
  for (let i = 0; i < count; i++) {
    galleryStep(.05);
    sprayed ||= powder.visible;
    await galleryComposited();
    if (gl.isContextLost()) throw Error("Lost snow WebGL context at step " + (i + 1) + "/" + count);
  }
  return sprayed;
};

// Exercise a straight run with long frames. Check the actual pressure
// buffer between poses, including the gaps between successive footfalls.
window.checkSnowRun = async () => {
  const { actor, renderer, scene } = snow;
  const start = actor.position.clone();
  const powder = scene.getObjectByName("Kicked snow");
  if (powder.visible) throw Error("Powder active before movement");
  const sprayed = await stepSnow(36);
  if (!sprayed) throw Error("No powder during sprint: " + JSON.stringify({
    distance: actor.position.distanceTo(start), reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    locked: document.pointerLockElement === renderer.domElement, focused: document.hasFocus(),
    hidden: document.hidden, contextLost: renderer.getContext().isContextLost()
  }));
  const end = actor.position;
  const mask = scene.getObjectByName("floor / 0").material.uniforms._MaskTex.value.renderTarget;
  const gl = renderer.getContext(), previous = renderer.getRenderTarget();
  const width = mask.width, height = mask.height;
  const pixels = new Uint8Array(width * height * 4);
  try {
    renderer.setRenderTarget(mask);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.isContextLost()) throw Error("Lost snow WebGL context reading the pressure mask");
  } finally {
    renderer.setRenderTarget(previous);
  }
  const steps = Math.ceil(start.distanceTo(end) * Math.max(width, height) / 50);
  const point = start.clone();
  for (let i = 0; i <= steps; i++) {
    point.lerpVectors(start, end, i / steps);
    const x = Math.floor((.5 - point.x / 50) * width);
    const y = Math.floor((.5 + point.z / 50) * height);
    if (pixels[(y * width + x) * 4] < 90) throw Error("Gap in snow trail at " + [x,y]);
  }
};
