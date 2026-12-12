import * as T from "three";

/** Shared by the studio and shaders that implement their own reflection model. */
export type StudioEnvironmentState = {
  /** Linear equirectangular HDR source; its owner is the studio, not the material. */
  texture: T.Texture | null;
  /** User multiplier. Authored material reflection weights remain in the shader. */
  intensity: number;
  /** Inverse world-to-environment rotation, matching Three's envMapRotation. */
  rotation: T.Matrix3;
  /** Whether a studio panorama is ready, including the procedural default. */
  enabled: boolean;
};

export function studioEnvironmentUniforms() {
  return {
    studioEnvironmentMap: { value: null as T.Texture | null },
    studioEnvironmentIntensity: { value: 1 },
    studioEnvironmentRotation: { value: new T.Matrix3() },
    studioEnvironmentEnabled: { value: false },
  };
}

/** Keep live state out of generated GLSL so changing an environment never recompiles it. */
export function bindStudioEnvironment(material: T.ShaderMaterial) {
  if (material.userData.studioEnvironmentSampling) return;
  Object.assign(material.uniforms, studioEnvironmentUniforms());
  const before = material.onBeforeRender;
  material.onBeforeRender = function (...args) {
    before.apply(this, args);
    const state = args[1].userData.studioEnvironment as StudioEnvironmentState | undefined;
    const u = material.uniforms;
    u.studioEnvironmentEnabled.value = !!(state?.enabled && state.texture);
    u.studioEnvironmentMap.value = state?.enabled ? state.texture : null;
    u.studioEnvironmentIntensity.value = state && Number.isFinite(state.intensity)
      ? Math.max(0, state.intensity) : 1;
    if (state) u.studioEnvironmentRotation.value.copy(state.rotation);
    else u.studioEnvironmentRotation.value.identity();
    material.uniformsNeedUpdate = true;
  };
  material.userData.studioEnvironmentSampling = true;
}

export const studioEnvironmentGLSL = /* glsl */ `
uniform highp sampler2D studioEnvironmentMap;
uniform float studioEnvironmentIntensity;
uniform mat3 studioEnvironmentRotation;
uniform bool studioEnvironmentEnabled;
vec2 studioEnvironmentUV(vec3 direction) {
  // Total internal reflection can supply a zero refraction vector.
  float lengthSquared = dot(direction, direction);
  vec3 d = lengthSquared > 1e-12
    ? direction * inversesqrt(lengthSquared) : vec3(1., 0., 0.);
  return vec2(atan(d.z, d.x) / 6.28318530718 + .5,
              asin(clamp(d.y, -1., 1.)) / 3.14159265359 + .5);
}
`;
