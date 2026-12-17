import * as T from "three";
import type { WebGPURenderer } from "three/webgpu";
import { closeDevice, openDevice, type Route } from "../rendering/backend";
import { enableRendererCache, releaseRendererCache } from "../rendering/resources";
export { retainRendererResource } from "../rendering/resources";
import { createBaseline } from "../rendering/backend";
import { observePreviewSize, runPreviewFrames } from "./preview-frames";
import { mountPreviewPerformance } from "./preview-performance";

type Options = T.WebGLRendererParameters & { reuse?: boolean };
type Lease<R = T.WebGLRenderer> = {
  renderer: R;
  signal: AbortSignal;
  observeSize(target: Element, resize: () => void): void;
  startFrames(frame: (now: number, elapsed: number) => void): void;
  defer(cleanup: () => void): void;
  performance(options: Parameters<typeof mountPreviewPerformance>[1]): ReturnType<typeof mountPreviewPerformance>;
  stop(): void;
  dispose(reusable?: boolean): void;
};
type Idle = { renderer: T.WebGLRenderer; key: string; timer: number };
let idle: Idle | undefined;
let unloading = false;
let generation = 0;
function retire(renderer: T.WebGLRenderer, detach = true) {
  releaseRendererCache(renderer);
  renderer.dispose();
  renderer.forceContextLoss();
  if (detach) renderer.domElement.remove();
}
export function releaseIdlePreviewRuntime() {
  if (!idle) return;
  const old = idle;
  idle = undefined;
  clearTimeout(old.timer);
  retire(old.renderer);
}
if (typeof window !== "undefined") window.addEventListener("pagehide", e => {
  if (!e.persisted) { unloading = true; releaseIdlePreviewRuntime(); }
});
function resetRenderer(renderer: T.WebGLRenderer) {
  renderer.setAnimationLoop(null);
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.resetState();
  renderer.renderLists.dispose();
  renderer.info.reset();
  renderer.autoClear = true;
  renderer.autoClearColor = renderer.autoClearDepth = renderer.autoClearStencil = true;
  renderer.sortObjects = true;
  renderer.clippingPlanes = [];
  renderer.localClippingEnabled = false;
  renderer.toneMapping = T.NoToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.autoUpdate = true;
  renderer.shadowMap.needsUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
}
/** Each effect owns one exclusive lease. A compatible, detached canvas may be
 * reused in this document only; a failed/lost context is never pooled. */
export function acquirePreviewRuntime(options: Options = {}): Lease {
  const { reuse = false, ...parameters } = options;
  const poolable = reuse && !parameters.canvas && !parameters.context;
  const key = JSON.stringify([parameters.alpha ?? false, parameters.depth ?? true,
    parameters.stencil ?? false, parameters.antialias ?? false,
    parameters.premultipliedAlpha ?? true, parameters.preserveDrawingBuffer ?? false,
    parameters.powerPreference ?? "default", parameters.failIfMajorPerformanceCaveat ?? false,
    parameters.reversedDepthBuffer ?? false, parameters.logarithmicDepthBuffer ?? false, parameters.precision, parameters.outputBufferType]);
  let renderer: T.WebGLRenderer;
  let reused = false;
  if (poolable && idle?.key === key && !idle.renderer.getContext().isContextLost()) {
    renderer = idle.renderer;
    clearTimeout(idle.timer); idle = undefined;
    reused = true;
  } else {
    if (poolable) releaseIdlePreviewRuntime();
    renderer = createBaseline(parameters);
  }
  if (poolable) enableRendererCache(renderer);
  resetRenderer(renderer);
  const canvas = renderer.domElement;
  if (reused) {
    for (const attr of Array.from(canvas.attributes))
      if (attr.name.startsWith("data-") || attr.name === "style" || attr.name === "class" || attr.name.startsWith("aria-") || attr.name === "tabindex") canvas.removeAttribute(attr.name);
  }
  return lease(renderer, reused, reusable => {
    if (!parameters.canvas) canvas.remove();
    if (!poolable || !reusable || unloading || renderer.getContext().isContextLost()) {
      retire(renderer, !parameters.canvas);
      return;
    }
    resetRenderer(renderer);
    // Release the large drawing buffer while idle, but preserve the context.
    renderer.setSize(1, 1, false);
    releaseIdlePreviewRuntime();
    const slot: Idle = { renderer, key, timer: 0 };
    slot.timer = window.setTimeout(() => { if (idle === slot) releaseIdlePreviewRuntime(); }, 15000);
    idle = slot;
  });
}

export async function acquireNodeRuntime(route: Exclude<Route,"A">, recover: () => void) {
  releaseIdlePreviewRuntime();
  const device = await openDevice(route, false);
  if (device.route === "A") throw Error("Unexpected legacy renderer");
  if (device.route === "B" && !(device.renderer.getContext() as WebGL2RenderingContext).getExtension("EXT_color_buffer_float")) {
    await closeDevice(device);
    throw Error("Node studio requires HDR color attachments");
  }
  const runtime = lease(device.renderer, false, () => {
    void closeDevice(device).catch(error => console.error("Preview disposal failed", error));
  });
  const lost = () => {
    if (!runtime.signal.aborted) recover();
  };
  device.renderer.onDeviceLost = lost;
  device.renderer.domElement.addEventListener("webglcontextlost", lost, { signal: runtime.signal });
  return runtime;
}

function lease<R extends T.WebGLRenderer | WebGPURenderer>(
  renderer: R, reused: boolean, release: (reusable: boolean) => void,
): Lease<R> {
  const canvas = renderer.domElement;
  canvas.dataset.previewRuntime = "studio";
  if (renderer instanceof T.WebGLRenderer) canvas.dataset.rendererRoute = "A";
  canvas.dataset.rendererReused = String(reused);
  canvas.dataset.previewLease = String(++generation);
  const controller = new AbortController(), cleanups: (() => void)[] = [];
  let disposed = false, stopFrames: (() => void) | undefined;
  let reusableContext = true, contextLost = false;
  let activeFrame: Parameters<Lease["startFrames"]>[0] | undefined;
  function startFrames(frame: NonNullable<typeof activeFrame>) {
    stopFrames?.();
    activeFrame = frame;
    if (!disposed && !contextLost) stopFrames = runPreviewFrames(canvas, frame);
  }
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    reusableContext = false;
    contextLost = true;
    stopFrames?.();
    stopFrames = undefined;
  }, { signal: controller.signal });
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    if (activeFrame) startFrames(activeFrame);
  }, { signal: controller.signal });
  return {
    renderer, signal: controller.signal,
    observeSize(target, resize) { cleanups.push(observePreviewSize(target, resize)); },
    startFrames,
    defer(cleanup) { if (disposed) cleanup(); else cleanups.push(cleanup); },
    performance(options) { const monitor = mountPreviewPerformance(renderer, options); cleanups.push(() => monitor.dispose()); return monitor; },
    stop() { activeFrame = undefined; stopFrames?.(); stopFrames = undefined; },
    dispose(reusable = true) {
      if (disposed) return;
      disposed = true;
      controller.abort();
      stopFrames?.();
      for (const cleanup of cleanups.reverse()) {
        try { cleanup(); } catch (error) { reusableContext = false; console.error(error); }
      }
      cleanups.length = 0;
      release(reusable && reusableContext);
    },
  };
}
