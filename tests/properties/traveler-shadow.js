// Compare the same pose and camera with just the rig's shadow casting disabled.
// A painted ellipse or an unconnected shadow map gives identical frames.
window.checkTravelerShadow = ({ renderer, scene, camera, actor }) => {
  const meshes = [];
  actor.traverseVisible(node => { if (node.isMesh && node.castShadow) meshes.push(node); });
  if (!meshes.length) throw Error(actor.name + " has no Three.js shadow casters");
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const target = renderer.getRenderTarget();
  function frame() {
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.isContextLost()) throw Error(actor.name + " lost WebGL context during shadow comparison");
    return pixels;
  }
  try {
    const shaded = frame();
    for (const mesh of meshes) mesh.castShadow = false;
    const lit = frame();
    let count = 0;
    for (let i = 0; i < lit.length; i += 4) if (lit[i] - shaded[i] > 12) count++;
    if (count < w * h * .0002) throw Error(actor.name + " failed to cast a visible shadow: " + count);
    return count;
  } finally {
    for (const mesh of meshes) mesh.castShadow = true;
    renderer.setRenderTarget(target);
  }
};
