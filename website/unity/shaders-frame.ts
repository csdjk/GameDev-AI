import * as T from "three";
import { applyStudyProbe } from "./reflection-study";

const mirror = new T.Matrix4().makeScale(1, 1, -1);
const eye = new T.Vector3();
const target = new T.Vector3();
const lightPosition = new T.Vector3();
const drawingSize = new T.Vector2();
const objectToWorld = new T.Matrix4();
const worldToObject = new T.Matrix4();
const view = new T.Matrix4();
const inverseView = new T.Matrix4();
const vp = new T.Matrix4();
const inverseVP = new T.Matrix4();
const worldToLight = new T.Matrix4();
const rangeScale = new T.Matrix4();
const start = performance.now();

export function attachUnityFrame(
  mat: T.RawShaderMaterial,
  mode: string,
  textures: Map<string, T.Texture>,
) {
  const u = mat.uniforms;
  // hlslcc indexes arrays of vec4; Three uploads the column-major arrays directly.
  const matrix = (key: string, value: T.Matrix4) => {
    if (u[key]) u[key].value = value.elements;
  };
  const vector = (key: string, x: number, y: number, z: number, w = 0) => {
    const a = u[key]?.value;
    if (!a || typeof a === "number") return;
    a[0] = x;
    a[1] = y;
    if (a.length > 2) a[2] = z;
    if (a.length > 3) a[3] = w;
  };
  let previous = performance.now();
  let lastScene: T.Scene | undefined;
  let frame = -1;
  let light: T.DirectionalLight | T.PointLight | T.SpotLight | undefined;
  const direct = new T.Color();
  mat.onBeforeRender = (renderer, scene, cam, _geometry, object) => {
    const now = performance.now();
    const seconds =
      typeof scene.userData.unityTime === "number"
        ? scene.userData.unityTime
        : (now - start) * 0.001;
    const camera = cam as T.PerspectiveCamera;
    objectToWorld.copy(mirror).multiply(object.matrixWorld).multiply(mirror);
    view.copy(camera.matrixWorldInverse).multiply(mirror);
    vp.multiplyMatrices(camera.projectionMatrix, view);
    matrix("hlslcc_mtx4x4unity_ObjectToWorld", objectToWorld);
    matrix("hlslcc_mtx4x4mesh_Object2World", objectToWorld);
    if (u.hlslcc_mtx4x4unity_WorldToObject) matrix(
      "hlslcc_mtx4x4unity_WorldToObject",
      worldToObject.copy(objectToWorld).invert(),
    );
    matrix("hlslcc_mtx4x4unity_MatrixVP", vp);
    matrix("hlslcc_mtx4x4unity_MatrixV", view);
    if (u.hlslcc_mtx4x4unity_MatrixInvV || u.hlslcc_mtx4x4unity_CameraToWorld) {
      // V = camera.matrixWorldInverse * mirror. The reflection is its own inverse.
      inverseView.multiplyMatrices(mirror, camera.matrixWorld);
      matrix("hlslcc_mtx4x4unity_MatrixInvV", inverseView);
      matrix("hlslcc_mtx4x4unity_CameraToWorld", inverseView);
    }
    matrix(
      "hlslcc_mtx4x4unity_CameraInvProjection",
      camera.projectionMatrixInverse,
    );
    matrix("hlslcc_mtx4x4glstate_matrix_projection", camera.projectionMatrix);
    if (u.hlslcc_mtx4x4_InverseVPMatrix) matrix("hlslcc_mtx4x4_InverseVPMatrix", inverseVP.multiplyMatrices(mirror, camera.matrixWorld).multiply(camera.projectionMatrixInverse));
    matrix("hlslcc_mtx4x4_CameraMatxVP", vp);
    if (u._WorldSpaceCameraPos) {
      eye.setFromMatrixPosition(camera.matrixWorld);
      vector("_WorldSpaceCameraPos", eye.x, eye.y, -eye.z, 1);
    }
    if (u.unity_WorldTransformParams) vector(
      "unity_WorldTransformParams",
      0,
      0,
      0,
      objectToWorld.determinant() < 0 ? -1 : 1,
    );
    const rt = renderer.getRenderTarget();
    if (u.unityDecodeDisplayRGB)
      u.unityDecodeDisplayRGB.value =
        rt?.texture.colorSpace === T.LinearSRGBColorSpace &&
        scene.userData.unity?.colorSpace !== "Linear";
    if (u._ScreenParams) {
      const { width: w, height: h } = rt ?? renderer.getDrawingBufferSize(drawingSize);
      vector("_ScreenParams", w, h, 1 + 1 / w, 1 + 1 / h);
    }
    const near = camera.near,
      far = camera.far;
    const ratio = far / Math.max(1e-6, near);
    vector("_ProjectionParams", 1, near, far, 1 / far);
    vector("_ZBufferParams", 1 - ratio, ratio, (1 - ratio) / far, ratio / far);
    vector("_Time", seconds / 20, seconds, seconds * 2, seconds * 3);
    if (u._SinTime) vector(
      "_SinTime",
      Math.sin(seconds / 8),
      Math.sin(seconds / 4),
      Math.sin(seconds / 2),
      Math.sin(seconds),
    );
    if (u._CosTime) vector(
      "_CosTime",
      Math.cos(seconds / 8),
      Math.cos(seconds / 4),
      Math.cos(seconds / 2),
      Math.cos(seconds),
    );
    if (lastScene !== scene || frame !== renderer.info.render.frame) {
      const dt = Math.max(0.001, (now - previous) * 0.001);
      previous = now;
      vector("unity_DeltaTime", dt, 1 / dt, dt, 1 / dt);
      frame = renderer.info.render.frame;
      lastScene = scene;
      light = undefined;
      if (
        u._WorldSpaceLightPos0 ||
        u._LightColor0 ||
        u.hlslcc_mtx4x4unity_WorldToLight
      ) {
        const consider = (node: T.Object3D) => {
          if (!(
            node instanceof T.DirectionalLight ||
            node instanceof T.PointLight ||
            node instanceof T.SpotLight
          ))
            return;
          const preferPoint = mode.toUpperCase() === "FORWARDADD";
          const preferred = preferPoint
            ? node instanceof T.PointLight
            : node instanceof T.DirectionalLight;
          const alreadyPreferred = preferPoint
            ? light instanceof T.PointLight
            : light instanceof T.DirectionalLight;
          if (!light || (preferred && !alreadyPreferred)) light = node;
        };
        const authored = scene.userData.unityPreviewLights as T.Light[] | undefined;
        const studio = scene.userData.galleryStudioLights as {edited:boolean;lights:T.Light[]}|undefined;
        if(studio?.edited) studio.lights.forEach(consider);
        else if (authored?.length) authored.forEach(consider);
        else scene.traverseVisible(consider);
      }
    }
    const studioEdited = scene.userData.galleryStudioLights?.edited === true;
    const selected = object.userData.galleryAddLight ?? light;
    if (selected) {
      const lamp = selected as T.DirectionalLight | T.PointLight | T.SpotLight;
      lamp.getWorldPosition(lightPosition);
      if (lamp instanceof T.DirectionalLight)
        lightPosition.sub(lamp.target.getWorldPosition(target)).normalize();
      vector(
        "_WorldSpaceLightPos0",
        lightPosition.x,
        lightPosition.y,
        -lightPosition.z,
        lamp instanceof T.DirectionalLight ? 0 : 1,
      );
      const source = studioEdited ? undefined : lamp.userData.unity?.light;
      direct.copy(lamp.color);
      const c = source?.color;
      const power = source?.intensity ?? lamp.intensity;
      vector("_LightColor0", (c?.[0]??direct.r)*power, (c?.[1]??direct.g)*power, (c?.[2]??direct.b)*power, 1);
      if (u.hlslcc_mtx4x4unity_WorldToLight) {
        worldToLight
          .copy(mirror)
          .multiply(lamp.matrixWorld)
          .multiply(mirror)
          .invert();
        const range =
          lamp instanceof T.PointLight || lamp instanceof T.SpotLight
            ? lamp.distance
            : 1;
        if (range > 0)
          worldToLight.premultiply(
            rangeScale.makeScale(1 / range, 1 / range, 1 / range),
          );
        matrix("hlslcc_mtx4x4unity_WorldToLight", worldToLight);
      }
    } else {
      vector("_WorldSpaceLightPos0", 0.36, 0.8, -0.48, 0);
      vector("_LightColor0", studioEdited?0:1, studioEdited?0:0.98, studioEdited?0:0.93, 1);
    }
    const env = scene.userData.unity?.environment;
    const ambient = env?.ambientMode === "Flat" ? env.ambient : env?.sky;
    const [r, g, b] = ambient ?? [0.23, 0.25, 0.3];
    const strength = env?.ambientIntensity ?? 1;
    vector(
      "glstate_lightmodel_ambient",
      // UnityCG defines UNITY_LIGHTMODEL_AMBIENT as twice this binding.
      r * strength * 0.5,
      g * strength * 0.5,
      b * strength * 0.5,
      1,
    );
    vector("unity_SHAr", 0, 0, 0, r * strength);
    vector("unity_SHAg", 0, 0, 0, g * strength);
    vector("unity_SHAb", 0, 0, 0, b * strength);
    const baked = object.userData.unity?.baked;
    const sh = (baked?.probe ?? env?.ambientProbe) as number[] | undefined;
    const lightmap =
      scene.userData.unity?.lighting?.lightmaps?.[baked?.lightmap];
    if (lightmap) {
      for (const [key, id] of [
        ["unity_Lightmap", lightmap.color],
        ["unity_LightmapInd", lightmap.direction],
        ["unity_ShadowMask", lightmap.shadow],
      ]) {
        if (u[key] && textures.has(id)) u[key].value = textures.get(id);
      }
      const st = baked.scaleOffset;
      if (st) vector("unity_LightmapST", st[0], st[1], st[2], st[3]);
    }
    if (sh?.length === 27) {
      ["r", "g", "b"].forEach((channel, k) => {
        vector(
          "unity_SHA" + channel,
          sh[9 + k],
          sh[3 + k],
          sh[6 + k],
          sh[k] - sh[18 + k],
        );
        vector(
          "unity_SHB" + channel,
          sh[12 + k],
          sh[15 + k],
          3 * sh[18 + k],
          sh[21 + k],
        );
      });
      vector("unity_SHC", sh[24], sh[25], sh[26], 1);
    }
    const panorama = scene.userData.unityPanorama ?? scene.environment;
    if (panorama?.mapping === T.EquirectangularReflectionMapping && u.unity_SpecCube0) {
      u.unity_SpecCube0.value = panorama;
      vector("unity_SpecCube0_HDR", env?.reflectionIntensity ?? 1, 1, 0, 0);
    }
    const reflections = baked?.reflections ?? [];
    for (let i = 0; i < Math.min(2, reflections.length); i++) {
      const choice = reflections[i],
        datum = scene.userData.unity?.nodes?.[choice.node]?.reflectionProbe;
      const key = "unity_SpecCube" + i,
        map = textures.get(datum?.texture);
      if (datum && map && u[key]) {
        u[key].value = i === 0 ? applyStudyProbe(mat, scene, scene.userData.unity.nodes[choice.node], map) : map;
        vector(key + "_HDR", datum.intensity ?? 1, 1, 0, 0);
        if (i === 0 && u.unity_SpecCube0_BoxMin)
          u.unity_SpecCube0_BoxMin.value[3] = choice.weight;
      }
    }
    mat.uniformsNeedUpdate = true;
  };
}
