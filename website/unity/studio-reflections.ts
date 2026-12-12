import type * as T from "three";
import { bindStudioEnvironment, studioEnvironmentGLSL } from "../catalog/environment-sampling";

// These slots are world environments. InteriorMapping's _Cube and a sky lesson's
// _Tex are content textures, so even when both use atlasCube they stay untouched.
const sampleCall = /\batlasCube(Lod)?\s*\(\s*(unity_SpecCube[01]|_Cubemap|_CustomReflectTex|_SkyBox)\s*,/g;

const helpers = studioEnvironmentGLSL + /* glsl */ `
vec4 studioAtlasCube(highp sampler2D source, highp vec3 direction) {
  // The converted Unity program is left handed. Rotate in Three world space,
  // then return to the existing helper's coordinate convention for its fallback.
  vec3 world = studioEnvironmentRotation * (direction * vec3(1., 1., -1.));
  vec4 value = studioEnvironmentEnabled
    ? texture(studioEnvironmentMap, studioEnvironmentUV(world))
    : atlasCube(source, world * vec3(1., 1., -1.));
  value.rgb *= studioEnvironmentIntensity;
  return value;
}
vec4 studioAtlasCubeLod(highp sampler2D source, highp vec3 direction, highp float lod) {
  vec3 world = studioEnvironmentRotation * (direction * vec3(1., 1., -1.));
  vec4 value = studioEnvironmentEnabled
    ? textureLod(studioEnvironmentMap, studioEnvironmentUV(world), max(0., lod))
    : atlasCubeLod(source, world * vec3(1., 1., -1.), lod);
  value.rgb *= studioEnvironmentIntensity;
  return value;
}
`;

export function studioReflectionSource(source: string) {
  let used = false;
  const sampled = source.replace(sampleCall, (_, lod: string | undefined, name: string) => {
    used = true;
    return `studioAtlasCube${lod ?? ""}(${name},`;
  });
  if (!used) return source;
  // The color-space adapter renames the original main to unitySurface. Insert
  // after atlasCube's declarations, before either form of the surface program.
  return sampled.replace(/void\s+(?:main|unitySurface)\s*\(\s*\)/, helpers + "\n$&");
}

export function installStudioReflections(material: T.RawShaderMaterial) {
  // A material variant can acquire a reflection call after its first compile.
  // Recognize world-reflection uniforms as well as the current fragment text.
  if (!material.fragmentShader.match(sampleCall) &&
      !["unity_SpecCube0", "unity_SpecCube1", "_Cubemap", "_CustomReflectTex", "_SkyBox"].some(key => key in material.uniforms)) return;
  if (material.userData.studioEnvironmentSampling) return;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.fragmentShader = studioReflectionSource(shader.fragmentShader);
  };
  bindStudioEnvironment(material);
  // Keep scene-wide HDR lighting, but let this material's own panorama win
  // when the user explicitly replaces an authored reflection sampler.
  const render = material.onBeforeRender;
  material.onBeforeRender = function (...args) {
    render.apply(this, args);
    const u = this.uniforms;
    if (u._Cubemap?.value?.userData?.localTexture || u._CustomReflectTex?.value?.userData?.localTexture ||
        u._SkyBox?.value?.userData?.localTexture) u.studioEnvironmentEnabled.value = false;
  };
}
