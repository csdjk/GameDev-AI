import * as T from "three";

interface Capture {
  texture: T.FramebufferTexture;
  resolved?: T.WebGLRenderTarget;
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
    // Gallery water uses the very same framebuffer for both opaque color and
    // depth. Unlike a camera prepass this includes the current AA jitter and
    // adaptive render resolution, without drawing the opaque scene twice.
    const paired = Boolean(mat.userData.poolRefractionComposite && rt?.depthBuffer && rt.depthTexture);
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
      name + (paired ? "|paired-depth" : "") +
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
      if (rt && (rt.samples > 0 || paired)) {
        // Resolve the opaque draws so far, never sample a texture attached to
        // the framebuffer being rendered. Depth formats must match for WebGL2
        // MSAA depth resolves (including DEPTH24_STENCIL8 when enabled).
        const resolved = capture.resolved ??= new T.WebGLRenderTarget(w, h, {
          type: rt.texture.type, format: rt.texture.format as T.PixelFormat,
          internalFormat: rt.texture.internalFormat, colorSpace: rt.texture.colorSpace as T.ColorSpace,
          minFilter: T.LinearFilter, magFilter: T.LinearFilter,
          depthBuffer: paired, stencilBuffer: paired && rt.stencilBuffer,
          // For color-only resolves leave Three's null depth attachment intact.
          ...(paired ? {
            depthTexture: new T.DepthTexture(w, h, rt.depthTexture!.type,
              undefined, undefined, undefined, T.NearestFilter, T.NearestFilter, undefined,
              rt.depthTexture!.format),
          } : {}),
        });
        resolved.setSize(w, h);
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const source = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer;
        const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
        renderer.setRenderTarget(resolved);
        try {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | (paired ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST);
        } finally {
          renderer.setRenderTarget(rt, face, mip);
        }
      } else {
        renderer.copyFramebufferToTexture(texture);
      }
      capture.frame = renderer.info.render.frame;
    }
    slot.value = rt && (rt.samples > 0 || paired) ? capture.resolved!.texture : texture;
    if (mat.uniforms.poolPairedDepth) {
      mat.uniforms.poolPairedDepth.value = paired;
      if (paired) mat.uniforms._CameraDepthTexture.value = capture.resolved!.depthTexture;
    }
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
          ref.resolved?.dispose();
          pool.delete(key);
        }
      }
    references.clear();
  });
}
