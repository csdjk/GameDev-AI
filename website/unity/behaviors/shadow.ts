import * as T from "three";
import { createUnityShaderMaterial } from "../shaders";
import type { UnityMaterial } from "../../unity-assets/types";
import { CameraPasses } from "./renderer";
import {
  numberValue,
  vectorValue,
  type UnityBehavior,
  type UnityBehaviorContext,
  type SerializedBehavior,
} from "./types";

export function installShadow(
  ctx: UnityBehaviorContext,
  entry: SerializedBehavior,
): UnityBehavior | null {
  const index = numberValue(entry, "shadowType", 0);
  const keyword = [
    "SHADOW_SIMPLE",
    "SHADOW_PCF",
    "SHADOW_PCF_POISSON_DISK",
    "SHADOW_PCSS",
    "SHADOW_ESM",
    "SHADOW_VSM",
  ][index];
  const source = "Assets/Scenes/Shadows/CustomShadowMap/ShadowReceiver.shader";
  const sourceMat = Array.from(ctx.materials?.values() || []).find(
    (m) => m.userData.unity?.shaderPath === source,
  );
  const owner = ctx.scene.getObjectByName(entry.node);
  if (!sourceMat || !owner) return null;
  const d = sourceMat.userData.unity as UnityMaterial,
    receivers: T.Mesh[] = [];
  ctx.scene.traverse((o) => {
    const m = o as T.Mesh;
    if (
      m.isMesh &&
      (Array.isArray(m.material) ? m.material : [m.material]).includes(
        sourceMat,
      )
    )
      receivers.push(m);
  });
  if (!receivers.length) return null;
  const cam = new T.OrthographicCamera(-10, 10, 10, -10, 0.3, 100),
    size = numberValue(entry, "resolution", 1024);
  cam.layers.mask = vectorValue(entry, "shadowLayers").m_Bits || 1;
  const rt = new T.WebGLRenderTarget(size, size),
    factor = 2 ** numberValue(entry, "downSample", 1);
  const a = new T.WebGLRenderTarget(size / factor, size / factor, {
      depthBuffer: false,
    }),
    b = a.clone();
  const map = index >= 4 ? a : rt,
    program = new CameraPasses(ctx, false, true);
  const copy = program.pass("return sampleInput(uv);");
  const gaussian = program.pass(
    "vec2 d=direction*texel;return .4026*sampleInput(uv)+.2442*(sampleInput(uv+d)+sampleInput(uv-d))+.0545*(sampleInput(uv+2.*d)+sampleInput(uv-2.*d));",
  );
  const k = numberValue(entry, "expConst", 0),
    creator = new T.ShaderMaterial({
      // ShadowMapCreator.shader uses Cull Front. A single-sided floor only receives the shadow.
      side: T.BackSide,
      uniforms: { coefficient: { value: k } },
      vertexShader:
        "void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        `uniform float coefficient;void main(){float z=gl_FragCoord.z;` +
        (index === 5
          ? "gl_FragColor=vec4(z,z*z,0.,1.);"
          : (index === 4 ? "z=exp(z*coefficient);" : "") +
            "vec4 p=fract(z*vec4(1.,255.,65025.,16581375.));p-=p.yzww/255.;gl_FragColor=p;") +
        "}",
    });
  const originals = receivers.map((m) => m.material);
  let replacement: T.ShaderMaterial | undefined,
    disposed = false,
    debug = false;
  const vp = new T.Matrix4(),
    mirror = new T.Matrix4().makeScale(1, 1, -1);
  const params: Record<string, number> = {
    _gShadowStrength: numberValue(entry, "shadowStrength", 1),
    _gShadow_bias: numberValue(entry, "bias", 0.0001),
    _gFilterStride: numberValue(entry, "filterStride", 1),
    _gLightWidth: numberValue(entry, "lightWidth", 1),
    _gExpConst: k,
    _gLightLeakBias: numberValue(entry, "lightLeakBias", 0),
    _gVarianceBias: numberValue(entry, "varianceBias", 0),
  };
  void createUnityShaderMaterial(
    {
      ...d,
      keywords: [
        ...d.keywords.filter((v) => !v.startsWith("SHADOW_")),
        keyword,
      ],
    },
    ctx.textures,
  )
    .then((material) => {
      if (!material) return;
      if (disposed) {
        material.dispose();
        return;
      }
      replacement = material;
      material.userData.unity = d;
      // The inspector edits the archived material while the ESM variant renders it.
      if (sourceMat instanceof T.ShaderMaterial && sourceMat.uniforms._Color)
        material.uniforms._Color = sourceMat.uniforms._Color;
      for (const [name, value] of Object.entries(params))
        if (material.uniforms[name]) material.uniforms[name].value = value;
      if (material.uniforms._gShadowMapTexture)
        material.uniforms._gShadowMapTexture.value = map.texture;
      if (material.uniforms._gShadowMapTexture_TexelSize)
        material.uniforms._gShadowMapTexture_TexelSize.value = [
          1 / map.width,
          1 / map.height,
          map.width,
          map.height,
        ];
      if (material.uniforms.hlslcc_mtx4x4_gWorldToShadow)
        material.uniforms.hlslcc_mtx4x4_gWorldToShadow.value = vp.elements;
      receivers.forEach((mesh, i) => {
        const old = originals[i];
        mesh.material = Array.isArray(old)
          ? old.map((m) => (m === sourceMat ? material : m))
          : material;
      });
    })
    .catch((error) => console.warn("Unity shadow variant", error));
  const white = new T.Color(0xffffff);
  return {
    implemented: [entry.script, source],
    outputs: ["Light camera shadow map"],
    setOutput(name) {
      debug = !!name;
    },
    render() {
      const { scene, renderer } = ctx,
        dest = renderer.getRenderTarget(),
        over = scene.overrideMaterial,
        bg = scene.background;
      owner.getWorldPosition(cam.position);
      owner.getWorldQuaternion(cam.quaternion);
      cam.updateMatrixWorld();
      vp.multiplyMatrices(
        cam.projectionMatrix,
        cam.matrixWorldInverse,
      ).multiply(mirror);
      try {
        scene.overrideMaterial = creator;
        scene.background = white;
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
      } finally {
        scene.overrideMaterial = over;
        scene.background = bg;
      }
      if (index >= 4) {
        program.draw(copy, rt, a);
        const step = numberValue(entry, "blurRadius", 1);
        for (let i = 0; i < numberValue(entry, "iteration", 1); i++) {
          program.uniforms.direction.value.set(0, step);
          program.draw(gaussian, a, b);
          program.uniforms.direction.value.set(step, 0);
          program.draw(gaussian, b, a);
        }
      }
      if (debug) program.draw(copy, map, dest);
      else {
        renderer.setRenderTarget(dest);
        renderer.render(scene, ctx.camera);
      }
    },
    dispose() {
      disposed = true;
      receivers.forEach((m, i) => (m.material = originals[i]));
      replacement?.dispose();
      creator.dispose();
      rt.dispose();
      a.dispose();
      b.dispose();
      program.dispose();
    },
  };
}
