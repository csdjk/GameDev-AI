// Geometry, motion curves and shader formulas adapted from Rainbow Black Hole,
// © 2026 00GameDevs (@00vchannel), MIT. See ../LICENSE.
// https://00gamedevs.com/en/effects/rainbow-black-hole/
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { BlackHole, createLens, defaults } from "./layers";
import type { createGPU } from "./gpu";

type Post = (
  color: T.Texture,
  depth: T.DepthTexture,
  w: number,
  h: number,
) => T.Texture;
type Host = {
  THREE: typeof T;
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  renderer: T.WebGLRenderer;
  cameraManagedByHost?: boolean;
  setPostEffect: (post?: Post) => void;
  requestDraw?: () => void;
  lang?: "en" | "zh";
};
type GPUStage = Awaited<ReturnType<typeof createGPU>>;
type Values = Record<string, string | number | boolean>;

// The studio owns a WebGL2 drawing buffer. Pass its actual linear color and
// depth to WebGPU through canvas copies, without a synchronous CPU readback.
// Compact HDR into the 8-bit transfer surface, then restore before grading.
function studioBridge(
  renderer: T.WebGLRenderer,
  quad: FullScreenQuad,
  stage: GPUStage,
  output: T.WebGLRenderTarget,
) {
  const map = new T.CanvasTexture(stage.canvas);
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const transfer = new T.ShaderMaterial({
    uniforms: {
      source: { value: null as T.Texture | null },
      mode: { value: 0 },
    },
    vertexShader: `varying vec2 vUv;
   void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `uniform sampler2D source;uniform int mode;varying vec2 vUv;
   void main(){
    vec3 c=max(texture2D(source,vUv).rgb,vec3(0.));
    if(mode==1){
     float d=c.r*255.;
     c=vec3(floor(d)/255.,fract(d),0.);
    }else if(mode==0)c=sqrt(c/(1.+c));
    else c=c*c/max(vec3(.001),1.-c*c);
    gl_FragColor=vec4(c,1.);
   }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const viewport = new T.Vector4();
  function draw(source: T.Texture, mode: number) {
    transfer.uniforms.source.value = source;
    transfer.uniforms.mode.value = mode;
    quad.material = transfer;
    quad.render(renderer);
  }
  return {
    render(
      camera: T.Camera,
      color: T.Texture,
      depth: T.Texture,
      w: number,
      h: number,
    ) {
      renderer.getViewport(viewport);
      try {
        renderer.setRenderTarget(null);
        const dpr = renderer.getPixelRatio();
        renderer.setViewport(0, 0, w / dpr, h / dpr);
        stage.render(camera, w, h, (isDepth) => {
          if (isDepth) draw(depth, 1);
          else draw(color, 0);
          return renderer.domElement;
        });
      } finally {
        renderer.setViewport(viewport);
      }
      map.needsUpdate = true;
      renderer.setRenderTarget(output);
      draw(map, 2);
    },
    dispose() {
      map.dispose();
      transfer.dispose();
      stage.dispose();
    },
  };
}

export function createDemo({
  scene,
  camera,
  cameraManagedByHost,
  renderer,
  setPostEffect,
  requestDraw,
  lang,
}: Host) {
  const settings = { ...defaults, backend: "webgl2", loop: true };
  const initialZoom = camera.zoom;
  const root = new T.Group();
  root.name = "Rainbow Black Hole";
  // The paired jets reach 9.45 units. The expanding arcs reach almost 14.
  // Keep the studio independent of the layers visible on the first frame.
  function stageBounds(size: number) {
    const half = 14.5 * Math.max(1, size);
    return new T.Box3(new T.Vector3(-half, -half, -half), new T.Vector3(half, half, half));
  }
  const framing = new T.Box3(new T.Vector3(-7.65, -14.5, 0), new T.Vector3(7.65, 11.5, 0));
  // Let the stage apply its scale-relative gap below the complete motion envelope.
  const layoutFor = (size: number) => ({
    kind: "floating" as const, motion: stageBounds(size), framing,
  });
  let layout = layoutFor(settings.size);
  scene.add(root);
  let fx = new BlackHole(settings);
  root.add(fx.group);
  const lens = createLens();
  const material = new T.ShaderMaterial({
    ...lens,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const output = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has("EXT_color_buffer_float")
      ? T.HalfFloatType
      : T.UnsignedByteType,
    depthBuffer: false,
  });
  const quad = new FullScreenQuad(material);
  let bridge: ReturnType<typeof studioBridge> | undefined;
  let device: GPUDevice | undefined;
  let generation = 0,
    status = "",
    finished = false;
  const canvas = renderer.domElement;
  function sync() {
    root.visible = !bridge && !finished;
    root.userData.reflectionOnly = !!bridge && !finished;
    canvas.dataset.blackHoleBackend = bridge ? "webgpu" : "webgl2";
    requestDraw?.();
  }
  function release() {
    generation++;
    bridge?.dispose();
    bridge = undefined;
    device?.destroy();
    device = undefined;
    status = "";
    sync();
  }
  function failed(error: unknown) {
    console.error("Rainbow Black Hole WebGPU", error);
    release();
    status =
      lang === "zh"
        ? "WebGPU 不可用，正在使用 WebGL2"
        : "WebGPU unavailable. Using WebGL2.";
    canvas.dataset.blackHoleBackend = "webgl2-fallback";
  }
  async function startGPU() {
    const ticket = generation;
    status = lang === "zh" ? "正在启动 WebGPU…" : "Starting WebGPU…";
    try {
      const [gpu, adapter] = await Promise.all([
        import("./gpu"),
        navigator.gpu?.requestAdapter(),
      ]);
      if (ticket !== generation) return;
      if (!adapter) throw Error("WebGPU adapter unavailable");
      const next = await adapter.requestDevice();
      if (ticket !== generation) {
        next.destroy();
        return;
      }
      device = next;
      next.lost.then((reason) => {
        if (ticket === generation) failed(reason);
      });
      next.addEventListener("uncapturederror", (e) => {
        if (ticket === generation) failed(e.error);
      });
      const stage = await gpu.createGPU(next, fx, lens);
      if (ticket !== generation) {
        stage.dispose();
        return;
      }
      bridge = studioBridge(renderer, quad, stage, output);
      status = "";
      sync();
    } catch (error) {
      if (ticket === generation) failed(error);
    }
  }
  setPostEffect((color, depth, w, h) => {
    if (finished || (!bridge && settings.warpStrength <= 0.001)) return color;
    fx.syncLensingPass(lens, camera, w / h);
    // The lens shader passes through once the final shock has faded. The
    // optional bridge still has to composite the subject in this interval.
    if (!bridge && lens.uniforms.uWarpStrength.value <= .001) return color;
    output.setSize(w, h);
    const target = renderer.getRenderTarget();
    try {
      if (bridge) bridge.render(camera, color, depth, w, h);
      else {
        lens.uniforms.tDiffuse.value = color;
        renderer.setRenderTarget(output);
        quad.material = material;
        quad.render(renderer);
      }
      return output.texture;
    } finally {
      renderer.setRenderTarget(target);
    }
  });
  sync();
  return {
    // Keep the saved viewing direction and fit the disk to the viewport.
    homeOffset: new T.Vector3(-3.76, 20.2, 43),
    get layout() { return layout; },
    get studioBounds() { return layout.motion; },
    previewBounds: () => framing.clone(),
    timeline: {
      duration: fx.duration,
      advance(time: number, dt: number) {
        const next = time + Math.min(dt, 0.05) * settings.speed;
        return settings.loop ? next % fx.duration : Math.min(next, fx.duration);
      },
    },
    metrics: () => status,
    set(values: Values) {
      const previous = settings.backend,
        quality = settings.quality;
      for (const k of Object.keys(settings)) {
        if (
          k in values &&
          typeof values[k] === typeof settings[k as keyof typeof settings]
        )
          Object.assign(settings, { [k]: values[k] });
      }
      if (root.scale.x !== settings.size) {
        root.scale.setScalar(settings.size);
        layout = layoutFor(settings.size);
      }
      if (quality !== settings.quality) {
        const next = new BlackHole(settings);
        // The studio sets shadow participation when it attaches the initial subject.
        next.coreMesh.castShadow = fx.coreMesh.castShadow;
        root.remove(fx.group);
        root.add(next.group);
        fx.dispose();
        fx = next;
      } else {
        for (const k of [
          "tiltDeg",
          "coreScale",
          "jetIntensity",
          "ribbonIntensity",
          "flareIntensity",
          "finaleIntensity",
          "warpStrength",
          "warpRadius",
          "chromaticStrength",
        ] as const)
          if (fx.params[k] !== settings[k]) fx.setParam(k, settings[k]);
        for (const k of [
          "gold",
          "magenta",
          "cyan",
          "lime",
          "violet",
          "orange",
        ] as const)
          fx.setColor(k, settings[k]);
      }
      if (previous !== settings.backend || quality !== settings.quality) {
        release();
        if (settings.backend === "webgpu") void startGPU();
      }
    },
    update(time: number) {
      finished = !settings.loop && time >= fx.duration;
      root.visible = !bridge && !finished;
      root.userData.reflectionOnly = !!bridge && !finished;
      if (!finished) fx.setTime(time, camera);
      // Only narrow views need extra space for the expanding arcs. Derive it
      // from playback time so seeking and pausing leave the orbit untouched.
      const t = finished ? fx.duration : fx.time;
      const blast = settings.finaleIntensity === 0 ? 0 : T.MathUtils.smoothstep(t, 8.12, 8.85) *
        (1 - T.MathUtils.smoothstep(t, 9.55, fx.duration));
      const fit = cameraManagedByHost ? 1 : Math.min(1, camera.aspect / 0.62);
      const zoom = initialZoom * fit * T.MathUtils.lerp(1, T.MathUtils.clamp(camera.aspect, 0.69, 1), blast);
      if (camera.zoom !== zoom) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
    },
    dispose() {
      camera.zoom = initialZoom;
      camera.updateProjectionMatrix();
      setPostEffect();
      release();
      delete canvas.dataset.blackHoleBackend;
      root.removeFromParent();
      fx.dispose();
      quad.dispose();
      material.dispose();
      output.dispose();
    },
  };
}
