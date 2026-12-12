import * as T from "three";
import { defaultPreviewEnvironment, isPreviewEnvironmentId, previewEnvironmentPresets, type PreviewEnvironmentId } from "./studio-environment-presets";
import type { StudioEnvironmentState } from "./environment-sampling";
import { loadStudioLighting, skyboxWidth, type LoadedStudioEnvironment, type EnvironmentLoader,
  type LoadedStudioSky, type SkyboxLoader } from "./studio-environment-resources";
export type { LoadedStudioEnvironment } from "./studio-environment-resources";

export function createStudioBackdropUniforms() {
  return {
    studioBackdropPanorama: { value: null as T.Texture | null },
    studioBackdropEquirect: { value: false },
    studioBackdropRotation: { value: new T.Matrix3() },
    studioBackdropEnvironment: { value: false },
    studioBackdropBlur: { value: 0 },
  };
}
export type StudioBackdropUniforms = ReturnType<typeof createStudioBackdropUniforms>;
type EnvironmentStatus = "idle" | "loading" | "ready" | "error";

/** One owner per studio. At most two selected HDRs remain on the GPU. */
export function createStudioEnvironment(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  defaultTarget: T.WebGLRenderTarget,
  baseIntensity: number,
  invalidate: () => void,
  loader: EnvironmentLoader = (id, signal) => loadStudioLighting(renderer, id, signal),
  releaseDefault: () => void = () => defaultTarget.dispose(),
  loadSky?: SkyboxLoader,
  defaultSource?: T.Texture,
) {
  const canvas = renderer.domElement;
  const previous = {
    environment: scene.environment,
    intensity: scene.environmentIntensity,
    rotation: scene.environmentRotation.clone(),
    state: scene.userData.studioEnvironment,
  };
  const state: StudioEnvironmentState = { texture: defaultSource ?? null, intensity: 1, rotation: new T.Matrix3(), enabled: !!defaultSource };
  const backdropUniforms = createStudioBackdropUniforms();
  const cache = new Map<PreviewEnvironmentId, LoadedStudioEnvironment>();
  type LitMaterial = T.MeshStandardMaterial | T.MeshPhongMaterial | T.MeshLambertMaterial;
  const authoredMaps = new Map<LitMaterial, T.Texture>();
  const rotationMatrix = new T.Matrix4();
  let requested: PreviewEnvironmentId = defaultPreviewEnvironment;
  let active: PreviewEnvironmentId = defaultPreviewEnvironment;
  let status: EnvironmentStatus = "idle";
  let pending: AbortController | undefined;
  let revision = 0, disposed = false, showBackground = false;
  scene.userData.studioEnvironment = state;
  scene.environment = defaultTarget.texture;
  scene.environmentIntensity = baseIntensity;
  scene.environmentRotation.set(0, 0, 0);
  let selectedAsset: LoadedStudioEnvironment | undefined;
  let skyAsset: LoadedStudioSky | undefined, skyId: PreviewEnvironmentId | undefined;
  let skyPending: AbortController | undefined;
  let skyRevision = 0, skyQuality = 0;
  // Both lighting and the optional visible sky are part of the initial frame.
  // Wait for the latest request, including an explicitly requested fallback.
  const waiters = new Set<() => void>();
  const settled = () => disposed || (status !== "loading" && canvas.dataset.skyboxState !== "loading");
  function notifySettled() {
    if (!settled()) return;
    for (const finish of waiters) finish();
    waiters.clear();
  }
  function whenSettled(): Promise<void> {
    return settled() ? Promise.resolve() : new Promise(resolve => waiters.add(resolve));
  }
  const mobile = typeof matchMedia === "function" && matchMedia("(pointer:coarse)").matches;
  const maxTextureSize = renderer.capabilities?.maxTextureSize ?? 4096;
  function releaseSky() {
    skyAsset?.dispose(); skyAsset = undefined; skyId = undefined;
  }
  function showPanorama(source?: T.Texture | null) {
    backdropUniforms.studioBackdropPanorama.value = source ?? null;
    backdropUniforms.studioBackdropEquirect.value = Boolean(source);
  }
  function publishSky(next: "hidden" | "procedural" | "loading" | "ready" | "error", desired = 0) {
    if (disposed) return;
    canvas.dataset.skyboxState = next;
    canvas.dataset.skyboxResolution = next === "hidden" ? "" : next === "procedural" ? "procedural" :
      String(skyAsset?.width ?? (selectedAsset?.source.image as {width?: number} | undefined)?.width ?? 512);
    canvas.dataset.skyboxDesired = desired ? String(desired) : "";
    canvas.dispatchEvent(new CustomEvent("studioskyboxchange", {detail:{status:next}}));
    invalidate();
    // A paused preview must redraw after the async image arrives.
    canvas.dispatchEvent(new Event("studiosettingschange",{bubbles:true}));
    notifySettled();
  }
  async function refreshSky() {
    if (disposed) return;
    const current = ++skyRevision;
    skyPending?.abort(); skyPending = undefined;
    if (!showBackground || !selectedAsset || active === defaultPreviewEnvironment) {
      releaseSky(); showPanorama(null);
      publishSky(showBackground ? "procedural" : "hidden");
      return;
    }
    if (skyId !== active) releaseSky();
    showPanorama(skyAsset?.source ?? selectedAsset.source);
    const width = skyboxWidth(skyQuality,maxTextureSize,mobile);
    if (!loadSky || maxTextureSize < 1024 || skyAsset?.width === width) {
      publishSky("ready",width); return;
    }
    const id = active, controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    skyPending = controller; publishSky("loading",width);
    try {
      const result = await loadSky(id,width,controller.signal);
      if (disposed || current !== skyRevision) { result.dispose(); return; }
      releaseSky(); skyAsset = result; skyId = id;
      showPanorama(result.source); publishSky("ready",width);
    } catch {
      if (!disposed && current === skyRevision) publishSky("error",width);
    } finally { clearTimeout(timeout); if (current === skyRevision) skyPending = undefined; }
  }

  function publish(next: EnvironmentStatus) {
    if (disposed) return;
    status = next;
    canvas.dataset.environmentState = status;
    canvas.dataset.environmentRequested = requested;
    canvas.dataset.environmentActive = active;
    canvas.dispatchEvent(new CustomEvent("studioenvironmentchange", {
      detail: { status, id: requested, activeId: active },
    }));
    // Do not rely on a mounted panel to invalidate a paused render.
    invalidate();
    canvas.dispatchEvent(new Event("studiosettingschange", {bubbles:true}));
    notifySettled();
  }
  function restoreAuthoredMaps() {
    for (const [material, map] of authoredMaps) {
      if (material.envMap === null) {
        material.envMap = map;
        material.needsUpdate = true;
      }
    }
    authoredMaps.clear();
  }
  function syncMaterials() {
    if (!state.enabled || disposed) return;
    scene.traverse(node => {
      const object = node as T.Mesh;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const source of materials) {
        const material = source as LitMaterial | undefined;
        if (!material || !(material instanceof T.MeshStandardMaterial || material instanceof T.MeshPhongMaterial || material instanceof T.MeshLambertMaterial) || !material.envMap) continue;
        // Authored probes otherwise override the selected studio environment.
        // Retain them for disposal or a renderer without a studio panorama.
        authoredMaps.set(material, material.envMap);
        material.envMap = null;
        material.needsUpdate = true;
      }
    });
  }
  function commit(id: PreviewEnvironmentId, asset?: LoadedStudioEnvironment) {
    active = id;
    state.texture = asset?.source ?? defaultSource ?? null;
    state.enabled = !!state.texture;
    scene.environment = asset?.target.texture ?? defaultTarget.texture;
    selectedAsset = asset;
    backdropUniforms.studioBackdropEnvironment.value = showBackground;
    if (state.enabled) syncMaterials();
    else restoreAuthoredMaps();
    // Set sky's pending state before publishing the lighting terminal state.
    // Otherwise waiters could observe ready lighting and yesterday's sky.
    void refreshSky();
    publish("ready");
  }
  async function select(value: PreviewEnvironmentId) {
    if (disposed) return;
    const id = isPreviewEnvironmentId(value) ? value : defaultPreviewEnvironment;
    if (id === requested && (status === "loading" || status === "ready")) return;
    requested = id;
    const current = ++revision;
    pending?.abort();
    pending = undefined;
    if (id === defaultPreviewEnvironment) { commit(id); return; }
    const cached = cache.get(id);
    if (cached) {
      cache.delete(id); cache.set(id, cached);
      commit(id, cached);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    pending = controller;
    publish("loading");
    try {
      const asset = await loader(id, controller.signal);
      if (disposed || current !== revision) { asset.dispose(); return; }
      cache.set(id, asset);
      commit(id, asset);
      while (cache.size > 2) {
        const oldest = cache.keys().next().value!;
        const unused = cache.get(oldest)!;
        cache.delete(oldest);
        unused.dispose();
      }
    } catch {
      // A failed or superseded request never replaces the last usable scene.
      if (!disposed && current === revision) publish("error");
    } finally {
      clearTimeout(timeout);
      if (current === revision) pending = undefined;
    }
  }
  function setIntensity(value: number) {
    if (disposed) return;
    state.intensity = Number.isFinite(value) ? T.MathUtils.clamp(value, 0, 3) : 1;
    scene.environmentIntensity = baseIntensity * state.intensity;
    invalidate();
  }
  function setRotation(value: number) {
    if (disposed) return;
    const degrees = Number.isFinite(value) ? T.MathUtils.clamp(value, 0, 360) : 0;
    scene.environmentRotation.set(0, T.MathUtils.degToRad(degrees), 0);
    state.rotation.setFromMatrix4(rotationMatrix.makeRotationFromEuler(scene.environmentRotation)).transpose();
    backdropUniforms.studioBackdropRotation.value.copy(state.rotation);
    invalidate();
  }
  function setBackground(value: number) {
    if (disposed) return;
    const next = value === 1;
    if (next === showBackground) return;
    showBackground = next;
    backdropUniforms.studioBackdropEnvironment.value = showBackground;
    void refreshSky();
    invalidate();
  }
  function setSkyboxResolution(value: number) {
    if (disposed) return;
    const next = Number.isFinite(value) ? Math.round(T.MathUtils.clamp(value,0,3)) : 0;
    if (next === skyQuality) return;
    skyQuality = next; void refreshSky();
  }
  function setSkyboxBlur(value: number) {
    if (disposed) return;
    backdropUniforms.studioBackdropBlur.value = Number.isFinite(value) ? T.MathUtils.clamp(value,0,1) : 0;
    invalidate();
  }
  syncMaterials();
  publish("idle");
  canvas.dataset.skyboxState = "hidden";
  return {
    backdropUniforms,
    select,
    whenSettled,
    retry() { return status === "error" || status === "loading" ? select(requested) : refreshSky(); },
    setIntensity,
    setRotation,
    setBackground,
    setSkyboxResolution,
    setSkyboxBlur,
    syncMaterials,
    dispose() {
      if (disposed) return;
      disposed = true;
      notifySettled();
      ++revision;
      pending?.abort();
      ++skyRevision; skyPending?.abort(); releaseSky(); showPanorama(null);
      restoreAuthoredMaps();
      if (scene.userData.studioEnvironment === state) {
        scene.environment = previous.environment;
        scene.environmentIntensity = previous.intensity;
        scene.environmentRotation.copy(previous.rotation);
        if (previous.state === undefined) delete scene.userData.studioEnvironment;
        else scene.userData.studioEnvironment = previous.state;
      }
      for (const asset of cache.values()) asset.dispose();
      cache.clear();
      releaseDefault();
      for (const key of ["environmentState", "environmentRequested", "environmentActive", "skyboxState", "skyboxResolution", "skyboxDesired"]) delete canvas.dataset[key];
    },
  };
}
