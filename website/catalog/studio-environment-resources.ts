import * as T from "three";
import { previewEnvironmentPresets, type PreviewEnvironmentId } from "./studio-environment-presets";

export type SkyboxWidth = 1024 | 2048 | 4096;
export type LoadedStudioEnvironment = { source: T.Texture; target: T.WebGLRenderTarget; dispose(): void };
export type LoadedStudioSky = { source: T.Texture; width: SkyboxWidth; dispose(): void };
export type EnvironmentLoader = (id: PreviewEnvironmentId, signal: AbortSignal) => Promise<LoadedStudioEnvironment>;
export type SkyboxLoader = (id: PreviewEnvironmentId, width: SkyboxWidth, signal: AbortSignal) => Promise<LoadedStudioSky>;

export function skyboxWidth(quality: number, maxTextureSize: number, mobile: boolean): SkyboxWidth {
  const requested = quality === 1 ? 1024 : quality === 2 ? 2048 : quality === 3 ? 4096 : mobile ? 1024 : 2048;
  return requested >= 4096 && maxTextureSize >= 4096 ? 4096 :
    requested >= 2048 && maxTextureSize >= 2048 ? 2048 : 1024;
}

async function loadHDR(url: string, signal: AbortSignal, name: string) {
  const [{ HDRLoader }, response] = await Promise.all([
    import("three/addons/loaders/HDRLoader.js"), fetch(url, { signal }),
  ]);
  if (!response.ok) throw Error("HDR request failed");
  let buffer = await response.arrayBuffer();
  signal.throwIfAborted();
  // Static hosts serve .hdr.gz as bytes. Also accept a host which already
  // applied Content-Encoding:gzip, without attempting to decompress twice.
  const magic = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    buffer = await new Response(stream).arrayBuffer();
  }
  signal.throwIfAborted();
  const data = new HDRLoader().setDataType(T.HalfFloatType).parse(buffer);
  if (!data || !data.width || !data.height || data.width < 1 || data.height < 1) throw Error("Invalid HDR panorama");
  const source = new T.DataTexture(data.data, data.width, data.height, T.RGBAFormat, data.type);
  source.name = name;
  source.mapping = T.EquirectangularReflectionMapping;
  source.colorSpace = T.LinearSRGBColorSpace;
  source.flipY = data.flipY ?? true;
  source.wrapS = T.RepeatWrapping;
  source.wrapT = T.ClampToEdgeWrapping;
  source.minFilter = T.LinearMipmapLinearFilter;
  source.magFilter = T.LinearFilter;
  source.generateMipmaps = true;
  source.needsUpdate = true;
  return source;
}

export async function loadStudioLighting(renderer: T.WebGLRenderer, id: PreviewEnvironmentId, signal: AbortSignal): Promise<LoadedStudioEnvironment> {
  const preset = previewEnvironmentPresets.find(p => p.id === id);
  if (!preset?.lighting) throw Error("Unknown lighting preset");
  const source = await loadHDR(preset.lighting, signal, "Preview lighting: " + id);
  const generator = new T.PMREMGenerator(renderer);
  try {
    // Three uses equirectangular width / 4 for its cube face size.
    if (source.image.width !== 512 || source.image.height !== 256) throw Error("Lighting HDR must be 512x256");
    const target = generator.fromEquirectangular(source);
    target.texture.name = source.name + " (128 PMREM)";
    let disposed = false;
    return { source, target, dispose() {
      if (disposed) return; disposed = true;
      target.dispose(); source.dispose();
    } };
  } catch (error) { source.dispose(); throw error; }
  finally { generator.dispose(); }
}

export const loadStudioSky: SkyboxLoader = async (id, width, signal) => {
  const preset = previewEnvironmentPresets.find(p => p.id === id);
  const url = width === 4096 ? preset?.sky4k : width === 2048 ? preset?.sky2k : preset?.hdr;
  if (!url) throw Error("Unknown skybox preset");
  const source = await loadHDR(url, signal, "Preview skybox: " + id + " " + width);
  if (source.image.width !== width || source.image.height !== width / 2) {
    source.dispose(); throw Error("Skybox resolution mismatch");
  }
  let disposed = false;
  return { source, width, dispose() { if (!disposed) { disposed = true; source.dispose(); } } };
};

/** Leases remain valid until their scene releases them. At rest retain only
 * two lighting sets and one photographic background per renderer. */
export function createEnvironmentResourceCache<K, V extends { dispose(): void }>(limit: number,
    load: (key: K, signal: AbortSignal) => Promise<V>) {
  type Entry = { value: V; refs: number };
  const entries = new Map<K, Entry>();
  let disposed = false;
  function trim() {
    for (const [key, entry] of entries) {
      if (entries.size <= limit) break;
      if (!entry.refs) { entries.delete(key); entry.value.dispose(); }
    }
  }
  return {
    async acquire(key: K, signal: AbortSignal) {
      signal.throwIfAborted();
      if (disposed) throw Error("Environment cache disposed");
      let entry = entries.get(key);
      if (!entry) {
        const value = await load(key, signal);
        if (disposed || signal.aborted) {
          value.dispose(); signal.throwIfAborted(); throw Error("Environment cache disposed");
        }
        entry = entries.get(key);
        if (entry) value.dispose();
        else entry = { value, refs: 0 };
      }
      entries.delete(key); entries.set(key, entry);
      entry.refs++; trim();
      let released = false;
      return { value: entry.value, release() {
        if (released) return;
        released = true; entry!.refs--; trim();
      } };
    },
    dispose() {
      if (disposed) return; disposed = true;
      for (const entry of entries.values()) entry.value.dispose();
      entries.clear();
    },
  };
}
export function createStudioEnvironmentResources(renderer: T.WebGLRenderer) {
  const lighting = createEnvironmentResourceCache(2, (id: PreviewEnvironmentId, signal) => loadStudioLighting(renderer,id,signal));
  const sky = createEnvironmentResourceCache(1, (key: string, signal) => {
    const [id,width] = key.split(":");
    return loadStudioSky(id as PreviewEnvironmentId,Number(width) as SkyboxWidth,signal);
  });
  const loadLighting: EnvironmentLoader = async (id,signal) => {
    const lease = await lighting.acquire(id,signal);
    return { ...lease.value, dispose: lease.release };
  };
  const loadSky: SkyboxLoader = async (id,width,signal) => {
    const lease = await sky.acquire(id+":"+width,signal);
    return { ...lease.value, dispose: lease.release };
  };
  return { loadLighting, loadSky, dispose() { lighting.dispose(); sky.dispose(); } };
}
