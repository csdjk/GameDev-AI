import * as T from "three";
import { observePreviewSize, runPreviewFrames } from "./preview-frames";
import { mountPreviewPerformance } from "./preview-performance";

type Options = T.WebGLRendererParameters & { reuse?: boolean };
type Lease = {
  renderer: T.WebGLRenderer;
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
const caches = new WeakMap<T.WebGLRenderer, Map<string, { dispose(): void }>>();
const pooled = new WeakSet<T.WebGLRenderer>();
function retire(renderer: T.WebGLRenderer, detach = true) {
  for (const resource of caches.get(renderer)?.values() ?? []) {
    try { resource.dispose(); } catch (error) { console.error(error); }
  }
  caches.delete(renderer);
  pooled.delete(renderer);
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
/** Cache resources only within a single renderer/JS realm. Their GPU owner retires them. */
export function retainRendererResource<TResource extends { dispose(): void }>(
  renderer: T.WebGLRenderer, key: string, create: () => TResource,
): { resource: TResource; release(): void } {
  if (!pooled.has(renderer)) {
    const resource = create();
    let released = false;
    return { resource, release: () => { if (!released) { released = true; resource.dispose(); } } };
  }
  let cache = caches.get(renderer);
  if (!cache) caches.set(renderer, cache = new Map());
  let resource = cache.get(key) as TResource | undefined;
  if (!resource) { resource = create(); cache.set(key, resource); }
  return { resource, release() {} };
}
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
    renderer = new T.WebGLRenderer(parameters);
  }
  if (poolable) pooled.add(renderer);
  resetRenderer(renderer);
  const canvas = renderer.domElement;
  if (reused) {
    for (const attr of Array.from(canvas.attributes))
      if (attr.name.startsWith("data-") || attr.name === "style" || attr.name === "class" || attr.name.startsWith("aria-") || attr.name === "tabindex") canvas.removeAttribute(attr.name);
  }
  canvas.dataset.previewRuntime = "studio";
  canvas.dataset.rendererReused = String(reused);
  canvas.dataset.previewLease = String(++generation);
  const controller = new AbortController(), cleanups: (() => void)[] = [];
  let disposed = false, stopFrames: (() => void) | undefined;
  const lost = () => { reusableContext = false; };
  let reusableContext = true;
  canvas.addEventListener("webglcontextlost", lost, { signal: controller.signal });
  return {
    renderer, signal: controller.signal,
    observeSize(target, resize) { cleanups.push(observePreviewSize(target, resize)); },
    startFrames(frame) {
      stopFrames?.();
      if (!disposed) stopFrames = runPreviewFrames(canvas, frame);
    },
    defer(cleanup) { if (disposed) cleanup(); else cleanups.push(cleanup); },
    performance(options) { const monitor = mountPreviewPerformance(renderer, options); cleanups.push(() => monitor.dispose()); return monitor; },
    stop() { stopFrames?.(); stopFrames = undefined; },
    dispose(reusable = true) {
      if (disposed) return;
      disposed = true;
      controller.abort();
      stopFrames?.();
      for (const cleanup of cleanups.reverse()) {
        try { cleanup(); } catch (error) { reusableContext = false; console.error(error); }
      }
      cleanups.length = 0;
      if (!parameters.canvas) canvas.remove();
      if (!poolable || !reusable || unloading || !reusableContext || renderer.getContext().isContextLost()) {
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
    },
  };
}
