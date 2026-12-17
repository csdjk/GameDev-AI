import type { WebGLRenderer } from "three";
import type { WebGPURenderer } from "three/webgpu";

type Owner = WebGLRenderer | WebGPURenderer;
type Disposable = { dispose(): void };
/** Drain every owner even when one disposer fails. A failed lease must not be reused. */
export function releaseAll(tasks: Array<() => void>): boolean {
  let clean = true;
  for (const release of tasks) {
    try { release(); }
    catch (error) { clean = false; console.error(error); }
  }
  return clean;
}

/** A late result belongs to the expired lease, never to the next page. */
export async function acquireForPage<T extends Disposable>(
  signal: AbortSignal, pending: Promise<T> | T,
): Promise<T> {
  const value = await pending;
  if (signal.aborted) {
    value.dispose();
    signal.throwIfAborted();
  }
  return value;
}

const caches = new WeakMap<Owner, Map<string, Disposable>>();

// Only the host that owns and retires a renderer can extend resource lifetime.
export function enableRendererCache(renderer: Owner) {
  if (!caches.has(renderer)) caches.set(renderer, new Map());
}
export function releaseRendererCache(renderer: Owner) {
  const cache = caches.get(renderer);
  if (!cache) return;
  caches.delete(renderer);
  for (const resource of cache.values()) {
    try {
      resource.dispose();
    } catch (error) {
      console.error(error);
    }
  }
  cache.clear();
}

export function retainRendererResource<R extends Disposable>(
  renderer: Owner,
  key: string,
  create: () => R,
) {
  const cache = caches.get(renderer);
  if (!cache) {
    const resource = create();
    let released = false;
    return {
      resource,
      release() {
        if (released) return;
        released = true;
        resource.dispose();
      },
    };
  }
  let resource = cache.get(key) as R | undefined;
  if (!resource) {
    resource = create();
    cache.set(key, resource);
  }
  return { resource, release() {} };
}
