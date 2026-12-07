import * as T from "three";
import { createUnityShaderMaterial, lookupUnityShader } from "./shaders";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Program } from "./index-types";
import { imageSequence } from "./program-image-sequence";
import type { UnityMaterial } from "../unity-assets/types";

export function addImageSubjects(scene: T.Scene) {
  const shapes = [
    new T.Mesh(
      new T.TorusKnotGeometry(0.47, 0.15, 106, 24),
      new T.MeshStandardMaterial({
        color: 0x578ca6,
        roughness: 0.27,
        metalness: 0.52,
      }),
    ),
    new T.Mesh(
      new T.SphereGeometry(0.37, 48, 28),
      new T.MeshStandardMaterial({
        color: 0xf0bb76,
        emissive: 0xffa763,
        emissiveIntensity: 1.4,
        roughness: 0.24,
      }),
    ),
    new T.Mesh(
      new T.BoxGeometry(0.6, 0.85, 0.55),
      new T.MeshStandardMaterial({ color: 0x945043, roughness: 0.52 }),
    ),
  ];
  shapes[0].position.set(-0.37, 0.76, 0.12);
  shapes[1].name = "Image motion subject";
  shapes[1].position.set(0.74, 0.38, 0.19);
  shapes[2].position.set(0.38, 0.44, -0.82);
  for (const shape of shapes) {
    shape.castShadow = shape.receiveShadow = true;
    scene.add(shape);
  }
  return () =>
    shapes.forEach((s) => {
      s.geometry.dispose();
      s.material.dispose();
    });
}

export async function imageProgram(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  scene: T.Scene,
  program: Program,
  primary: T.ShaderMaterial,
  maps: Map<string, T.Texture>,
) {
  const sequence = await imageSequence(
    renderer,
    camera,
    scene,
    program,
    primary,
  );
  if (sequence) return sequence;
  const info = lookupUnityShader(program.id)!;
  const descriptor = primary.userData.unity as Partial<UnityMaterial>;
  const materials = [primary];
  if (/^Bloom(?:Mobile)?$/i.test(program.name)) {
    for (const p of info.passes)
      if (p.index !== info.primary) {
        const material = await createUnityShaderMaterial(
          descriptor,
          maps,
          p.index,
        );
        if (material) materials.push(material);
      }
    materials.sort(
      (a, b) =>
        a.userData.unityShader.passIndex - b.userData.unityShader.passIndex,
    );
  }
  const geometry = new T.PlaneGeometry(2, 2),
    plane = new T.Mesh(geometry, primary);
  const screen = new T.Scene(),
    screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  screenCamera.position.z = 1;
  screenCamera.updateMatrixWorld();
  screen.add(plane);
  // Reconstruction samples depth from the studio camera. The orthographic camera
  // draws the full-screen quad and cannot supply its world position or far-plane rays.
  const worldFromClip = new T.Matrix4();
  const unityAxes = new T.Matrix4().makeScale(1, 1, -1);
  const eye = new T.Vector3();
  const ray = new T.Vector3();
  const corners = geometry.getAttribute("uv");
  const vertexIndexed = program.name === "ReconstructPositionViewPortRay2";
  function updateReconstruction(material: T.ShaderMaterial) {
    const u = material.uniforms;
    const rays = u.hlslcc_mtx4x4_ViewPortRay;
    const inverse = u.hlslcc_mtx4x4_InverseVPMatrix;
    if (!rays && !inverse) return;
    worldFromClip.copy(unityAxes).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    if (inverse) inverse.value = worldFromClip.elements;
    if (!rays) return;
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(unityAxes);
    if (u._WorldSpaceCameraPos) eye.toArray(u._WorldSpaceCameraPos.value);
    for (let i = 0; i < 4; i++) {
      const x = vertexIndexed ? corners.getX(i) : i % 2;
      const y = vertexIndexed ? corners.getY(i) : Math.floor(i / 2);
      ray.set(2*x-1, 2*y-1, 1).applyMatrix4(worldFromClip).sub(eye);
      // Unity SetRow is emitted by HLSLcc as one entry in each GLSL column.
      rays.value[i] = ray.x;
      rays.value[4+i] = ray.y;
      rays.value[8+i] = ray.z;
      rays.value[12+i] = 0;
    }
  }
  const outputs = materials.map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        depthBuffer: false,
      }),
  );
  const uniforms: Record<string, number | number[]> = {
    _BloomColor: [1, 0.88, 0.72, 1],
    _BloomAmount: 1.3,
    _Filter: [0.65, 0.3, 1.3, 0.23],
    _LuminanceThreshold: 0.65,
    _Size: 0.32,
    _Pos: [0.5, 0.5],
    _EdgeBlurLength: 0.08,
    _ZoomFactor: 0.6,
    _EdgeFactor: 0.12,
    _BlurFactor: 0.09,
    _BlurCenter: [0.5, 0.5],
    _BlurRadius: 3,
    _BlurSize: 2,
    _Offsets: [2, 0, 0, 0],
    _ScanLineJitter: [0.028, 0.76],
    _VerticalJump: [0.035, 0.1],
    _HorizontalShake: 0.009,
    _ColorDrift: [0.02, 0.65],
    _waveWidth: 0.16,
    _waveLength: 45,
    _waveHeight: 0.06,
    _startPos: [0.5, 0.5, 0, 0],
    _distanceFactor: 38,
    _totalFactor: 0.04,
    _timeFactor: 2.2,
  };
  for (const mat of materials) {
    mat.side = T.DoubleSide;
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.blending = T.NoBlending;
    for (const [key, value] of Object.entries(uniforms)) {
      const uniform = mat.uniforms[key];
      if (
        uniform &&
        !descriptor.floats?.some((p) => p.name === key) &&
        !descriptor.vectors?.some((p) => p.name === key)
      )
        uniform.value = Array.isArray(value) ? new Float32Array(value) : value;
    }
    const prev = mat.onBeforeRender;
    mat.onBeforeRender = function (...args) {
      prev.apply(this, args);
      // The quad uses an orthographic draw camera; depth belongs to the perspective studio camera.
      updateReconstruction(mat);
      const ratio = camera.far / camera.near;
      if (mat.uniforms._ZBufferParams)
        mat.uniforms._ZBufferParams.value = [
          1 - ratio,
          ratio,
          (1 - ratio) / camera.far,
          ratio / camera.far,
        ];
      if (mat.uniforms._ProjectionParams)
        mat.uniforms._ProjectionParams.value = [
          1,
          camera.near,
          camera.far,
          1 / camera.far,
        ];
    };
  }
  const render: StudioPostEffect = (color, depth, width, height) => {
    let result = color;
    screen.userData.unityTime = scene.userData.unityTime;
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i],
        u = m.uniforms,
        dest = outputs[i],
        composite = !!u._BlurTex;
      const w =
        materials.length > 1 && !composite ? Math.max(1, width >> 1) : width;
      const h =
        materials.length > 1 && !composite ? Math.max(1, height >> 1) : height;
      if (dest.width !== w || dest.height !== h) dest.setSize(w, h);
      if (u._MainTex) u._MainTex.value = composite ? color : result;
      if (u._BlurTex) u._BlurTex.value = result;
      if (u._CameraDepthTexture) u._CameraDepthTexture.value = depth;
      if (u._MainTex_TexelSize)
        u._MainTex_TexelSize.value = [1 / w, 1 / h, w, h];
      if (u._BlurOffset) u._BlurOffset.value = [2 / w, 2 / h, 0, 0];
      for (const key of ["_curWaveDis", "_currentWaveDis"])
        if (u[key])
          u[key].value =
            0.12 + ((Number(screen.userData.unityTime || 0) * 0.24) % 0.5);
      plane.material = m;
      renderer.setRenderTarget(dest);
      renderer.render(screen, screenCamera);
      result = dest.texture;
    }
    return result;
  };
  return {
    render,
    dispose() {
      outputs.forEach((t) => t.dispose());
      materials.filter((m) => m !== primary).forEach((m) => m.dispose());
      geometry.dispose();
    },
  };
}
