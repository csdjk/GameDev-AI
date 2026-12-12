import * as T from "three";
import type { Edit } from "./material-inputs";
import { captureReflectionGeometry } from "../catalog/reflection-capture";

/** World-space horizontal plane, conventional perspective depth, oblique near clip. */
export function configurePoolReflectionCamera(source: T.PerspectiveCamera, mirror: T.PerspectiveCamera,
  waterY: number, bias: number, viewProjection: T.Matrix4) {
  source.updateWorldMatrix(true, false);
  source.getWorldPosition(mirror.position);
  if (mirror.position.y <= waterY + .001) return false;
  mirror.position.y = 2 * waterY - mirror.position.y;
  const direction = source.getWorldDirection(new T.Vector3());
  direction.y *= -1;
  mirror.up.set(0, 1, 0).applyQuaternion(source.getWorldQuaternion(new T.Quaternion()));
  mirror.up.y *= -1;
  mirror.lookAt(direction.add(mirror.position));
  mirror.near = source.near; mirror.far = source.far;
  mirror.layers.mask = source.layers.mask;
  mirror.updateMatrixWorld(true);
  mirror.projectionMatrix.copy(source.projectionMatrix);
  const m = mirror.projectionMatrix.elements;
  // Mirrored view offsets must follow the horizontally mirrored camera basis.
  m[8] *= -1; m[12] *= -1;
  viewProjection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
  const plane = new T.Plane(new T.Vector3(0, 1, 0), -waterY - bias)
    .applyMatrix4(mirror.matrixWorldInverse);
  const clip = new T.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const q = new T.Vector4((Math.sign(clip.x) + m[8]) / m[0],
    (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
  const denominator = clip.dot(q);
  if (!Number.isFinite(denominator) || denominator <= 1e-7) return false;
  clip.multiplyScalar(2 / denominator);
  m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  return true;
}

export function poolReflectionSize(width: number, height: number, scale: number, limit = 1280) {
  const ratio = Math.min(scale, limit / Math.max(1, width, height));
  return [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))] as const;
}

/** Only the mirrored geometry pass is repeated; no shadows or studio post passes. */
export function createPoolReflection(scene: T.Scene, surface: T.Mesh, waterY: number) {
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer:coarse)").matches;
  const enabled = { value: 1 }, resolution = { value: coarse ? .25 : .5 };
  const rate = { value: coarse ? 20 : 30 }, bias = { value: .005 };
  const uniforms = {
    poolReflectionAvailable: { value: false },
    poolReflectionTexture: { value: null as T.Texture | null },
    poolReflectionVP: { value: new T.Matrix4() },
    poolReflectionIntensity: { value: 1 },
    poolReflectionDistortion: { value: .22 },
    poolReflectionRoughness: { value: .12 },
  };
  let target: T.WebGLRenderTarget | undefined;
  let invalid = true, lastCapture = -Infinity, lastTime = NaN, disposed = false;
  const mirror = new T.PerspectiveCamera(), size = new T.Vector2();
  const lastWorld = new T.Matrix4(), lastProjection = new T.Matrix4(), pendingVP = new T.Matrix4();
  let canvas: HTMLCanvasElement | undefined;
  function control(label: string, uniform: { value: number }, min: number, max: number, step: number, recapture = false): Edit {
    return { label, value: uniform.value, min, max, step, integer: step === 1,
      read: () => uniform.value,
      set(value) {
        if (!Number.isFinite(value)) return;
        const next = T.MathUtils.clamp(value, min, max);
        if (recapture && next !== uniform.value) invalid = true;
        this.value = uniform.value = next;
      } };
  }
  function status(value: string) {
    if (canvas && canvas.dataset.poolReflection !== value) canvas.dataset.poolReflection = value;
  }
  function capture(renderer: T.WebGLRenderer, camera: T.Camera, time: number, dirty: boolean, paused: boolean) {
    canvas = renderer.domElement;
    if (disposed || enabled.value < .5 || uniforms.poolReflectionIntensity.value <= 0) {
      uniforms.poolReflectionAvailable.value = false;
      invalid = true; status("off");
      return;
    }
    if (!(camera instanceof T.PerspectiveCamera) || !surface.visible) {
      uniforms.poolReflectionAvailable.value = false; invalid = true; status("unavailable"); return;
    }
    camera.updateWorldMatrix(true, false);
    if (camera.matrixWorld.elements[13] <= waterY + .001) {
      uniforms.poolReflectionAvailable.value = false; invalid = true; status("below-plane"); return;
    }
    renderer.getDrawingBufferSize(size);
    const [w,h] = poolReflectionSize(size.x, size.y, resolution.value, Math.min(1280, renderer.capabilities.maxTextureSize));
    const resize = !target || target.width !== w || target.height !== h;
    const cameraChanged = !lastWorld.equals(camera.matrixWorld) || !lastProjection.equals(camera.projectionMatrix);
    const timeChanged = time !== lastTime;
    const now = performance.now();
    const force = invalid || resize || time < lastTime || now < lastCapture || (paused && dirty);
    if (!force && !cameraChanged && !timeChanged && !dirty) return;
    if (!force && now - lastCapture + .01 < 1000 / rate.value) return;
    if (!configurePoolReflectionCamera(camera, mirror, waterY, bias.value, pendingVP)) {
      uniforms.poolReflectionAvailable.value = false; invalid = true; status("unavailable"); return;
    }
    if (!target) {
      const hdr = renderer.extensions.has("EXT_color_buffer_float");
      target = new T.WebGLRenderTarget(w,h,{type:hdr?T.HalfFloatType:T.UnsignedByteType,
        minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
        depthBuffer:true,stencilBuffer:false,samples:0,generateMipmaps:true});
      target.texture.colorSpace = T.LinearSRGBColorSpace;
      target.texture.name = "Pool planar reflection";
    } else if (resize) target.setSize(w,h);
    const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear, xr = renderer.xr.enabled;
    const shadowAuto = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
    const visible = surface.visible;
    surface.visible = false;
    renderer.xr.enabled = false; renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    try {
      renderer.setRenderTarget(target);
      renderer.state.buffers.depth.setMask(true);
      captureReflectionGeometry(renderer, scene, () => renderer.render(scene, mirror));
      uniforms.poolReflectionTexture.value = target.texture;
      uniforms.poolReflectionVP.value.copy(pendingVP);
      uniforms.poolReflectionAvailable.value = true;
      lastWorld.copy(camera.matrixWorld); lastProjection.copy(camera.projectionMatrix);
      lastCapture = now; lastTime = time; invalid = false;
      status("active");
      const dimensions = w+"x"+h;
      if (canvas.dataset.poolReflectionResolution !== dimensions) canvas.dataset.poolReflectionResolution = dimensions;
    } catch (error) {
      // Reflection failure must not break the existing refraction pipeline.
      if (canvas.dataset.poolReflection !== "error") console.warn("Pool planar reflection unavailable",error);
      uniforms.poolReflectionAvailable.value = false;
      status("error"); lastCapture=now; invalid=false;
    } finally {
      surface.visible = visible;
      renderer.autoClear = autoClear; renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = shadowAuto; renderer.shadowMap.needsUpdate = shadowDirty;
      renderer.setRenderTarget(previous,face,level);
    }
  }
  return { uniforms, controls: [
    control("Planar reflection",enabled,0,1,1,true),
    control("Reflection intensity",uniforms.poolReflectionIntensity,0,1,.01),
    control("Reflection distortion",uniforms.poolReflectionDistortion,0,.8,.01),
    control("Reflection roughness",uniforms.poolReflectionRoughness,0,1,.01),
    control("Reflection resolution",resolution,.25,1,.25,true),
    control("Reflection update rate",rate,10,60,5,true),
    control("Reflection clip bias",bias,0,.05,.001,true),
  ], capture,
  dispose() {
    if (disposed) return;
    disposed=true; target?.dispose(); target=undefined;
    uniforms.poolReflectionTexture.value=null; uniforms.poolReflectionAvailable.value=false;
    if(canvas){delete canvas.dataset.poolReflection;delete canvas.dataset.poolReflectionResolution;}
  }};
}
