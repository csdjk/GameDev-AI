import * as T from "three";

interface Capture {
  texture: T.FramebufferTexture;
  frame: number;
  references: number;
}
const copies = new WeakMap<T.WebGLRenderer, Map<string, Capture>>();
const size = new T.Vector2();

/** Named GrabPass textures are shared by all matching draws in the same frame. */
export function attachGrab(mat: T.ShaderMaterial, name: string) {
  const slot = mat.uniforms[name];
  if (!slot) return;
  const frameHook = mat.onBeforeRender;
  const references = new Map<Map<string, Capture>, Set<string>>();
  mat.onBeforeRender = function (
    renderer,
    scene,
    camera,
    geometry,
    object,
    group,
  ) {
    frameHook.call(this, renderer, scene, camera, geometry, object, group);
    if (mat.userData.externalUnityGrab) return;
    const rt = renderer.getRenderTarget();
    renderer.getDrawingBufferSize(size);
    const w = rt?.width ?? size.x,
      h = rt?.height ?? size.y;
    if (w < 1 || h < 1) return;
    let pool = copies.get(renderer);
    if (!pool) {
      pool = new Map();
      copies.set(renderer, pool);
    }
    const key =
      scene.uuid +
      "|" +
      camera.uuid +
      "|" +
      (rt?.texture.uuid ?? "screen") +
      "|" +
      name +
      (name === "_GrabTexture" ? "|" + object.id : "");
    let capture = pool.get(key);
    if (!capture) {
      const tex = new T.FramebufferTexture(w, h);
      // WebGL2 disallows copying a floating-point HDR framebuffer into an RGBA8 texture.
      // The pool key already separates the screen, reflection and studio beauty targets.
      if (rt) {
        tex.type = rt.texture.type;
        tex.format = rt.texture.format;
        tex.internalFormat = rt.texture.internalFormat;
        tex.colorSpace = rt.texture.colorSpace;
      }
      tex.magFilter = T.LinearFilter;
      tex.minFilter = T.LinearFilter;
      tex.generateMipmaps = false;
      capture = { texture: tex, frame: -1, references: 0 };
      pool.set(key, capture);
    }
    let held = references.get(pool);
    if (!held) {
      held = new Set();
      references.set(pool, held);
    }
    if (!held.has(key)) {
      held.add(key);
      capture.references++;
    }
    const texture = capture.texture;
    if (texture.image.width !== w || texture.image.height !== h) {
      texture.dispose();
      texture.image = { width: w, height: h };
      texture.needsUpdate = true;
      capture.frame = -1;
    }
    if (capture.frame !== renderer.info.render.frame) {
      renderer.copyFramebufferToTexture(texture);
      capture.frame = renderer.info.render.frame;
    }
    slot.value = texture;
    const texels = mat.uniforms[name + "_TexelSize"];
    if (texels) texels.value = [1 / w, 1 / h, w, h];
    mat.uniformsNeedUpdate = true;
  };
  mat.addEventListener("dispose", () => {
    for (const [pool, keys] of references)
      for (const key of keys) {
        const ref = pool.get(key);
        if (ref && --ref.references === 0) {
          ref.texture.dispose();
          pool.delete(key);
        }
      }
    references.clear();
  });
}
