import * as T from "three";
import type { Edit } from "./material-inputs";
import { createPoolReflection } from "./pool-reflection";
import { foamDistortionId, foamNoiseId } from "./pool-inputs";
import { optics, viewRay, waterColumn, diagnostic } from "./pool-optics";

// The imported pass packs a world-space view vector in u_xlat1, its final
// (scroll + particle + contact) normal in u_xlat7, and refracted UV in u_xlat8.
const reflectionStart = "u_xlat9.xyz = (-u_xlat1.xyz);";
const reflectionEnd = "SV_Target0.xyz = u_xlat1.xyz;";
const reflection = (study: boolean) => /* glsl */ `
    vec3 view = u_xlat1.xyz;
    vec3 ray = reflect(-view, u_xlat7.xyz);

    // The normal map has no wave geometry to intercept a ray below the waterline.
    // Bend grazing rays toward the sky, keeping the slope continuous at the join.
    // This pool is horizontal in world space. Above the transition the ray is exact.
    float occlusion = 1. - smoothstep(-.46, .12, ray.y);
    float horizon = max(.20 - ray.y, 0.);
    ray.y += horizon * horizon / (horizon + .14);
    // A steep, masked facet sees the neighbouring surface. Ease its direction
    // back toward the flat pool reflection instead of stretching one texel.
    ray = normalize(mix(ray, vec3(-view.x, view.y, -view.z), .46 * occlusion));

    // Use the visible half-vector for Fresnel too. The original back-facing
    // normals otherwise turn entire crests into mirrors. Air/water F0 is 2.04%.
    float cosTheta = sqrt(clamp(.5 + .5 * dot(view, ray), 0., 1.));
    float fresnel = mix(.0204, 1., pow(max(1. - cosTheta, 1.e-5), max(_FresnelPower, 0.)));
    vec3 incident = atlasCube(_Cubemap, ray).rgb;
    // Unity world Z is mirrored relative to the Three.js capture camera.
    // Project the perturbed world point into the last valid reflection frame,
    // rather than using screen UV (which is incorrect after moving the camera).
    if (poolReflectionAvailable && poolReflectionIntensity > 0.) {
      vec3 reflectedPoint = vec3(world.x, world.y, -world.z)
        + vec3(u_xlat7.x, 0., -u_xlat7.z) * poolReflectionDistortion;
      vec4 mirrored = poolReflectionVP * vec4(reflectedPoint, 1.);
      vec2 uvReflection = mirrored.xy / max(mirrored.w, .001) * .5 + .5;
      vec2 edge = min(uvReflection, 1. - uvReflection);
      float coverage = smoothstep(0., .045, min(edge.x, edge.y)) * step(.001, mirrored.w);
      if (coverage > 0.) {
        // Mipmap roughness is a single filtered texture lookup, with no blur pass.
        vec4 planar = textureLod(poolReflectionTexture, clamp(uvReflection, vec2(.001), vec2(.999)),
                                  poolReflectionRoughness * 4.);
        // The mirror captures actual geometry over transparent black. Its RGB
        // is coverage-weighted (including mipmaps), so empty sky always uses
        // the independent HDR environment and cannot reflect the UI backdrop.
        float weight = coverage * poolReflectionIntensity;
        incident = incident * (1. - weight * clamp(planar.a, 0., 1.))
                 + max(planar.rgb, vec3(0.)) * weight;
      }
    }
    // The studio panorama is linear. Only transmitted light traverses the water.
    ${study ? `
    fresnel = mix(.12,fresnel,pFresnel);
    vec3 glint = sunGlints(u_xlat7.xyz,view);
    vec3 radiance = mix(poolBody,max(incident,vec3(0.)),min(1.,pMirror*pReflect*fresnel)) + glint;
    ` : "vec3 radiance = mix(poolBody, max(incident, vec3(0.)), fresnel);"}
    radiance = mix(radiance, poolFoamColor, poolFoam);
    ${study ? diagnostic : ""}
    // Studio's beauty target already stores linear light. Do not encode and
    // decode every water pixel merely to conform to the legacy Gamma wrapper.
    SV_Target0.xyz = unityDecodeDisplayRGB ? radiance :
      mix(12.92 * radiance, 1.055 * pow(radiance, vec3(1. / 2.4)) - .055,
          greaterThan(radiance, vec3(.0031308)));`;

// Color and depth are captured together just before the late opaque water draw.
// Reject dry geometry at the actual color texels, not at a separately rendered
// depth buffer. A fully valid bilinear footprint needs just one color fetch.
const poolSampling = /* glsl */ `
uniform bool poolPairedDepth;
uniform bool poolReflectionAvailable;
uniform highp sampler2D poolReflectionTexture;
uniform highp mat4 poolReflectionVP;
uniform highp float poolReflectionIntensity;
uniform highp float poolReflectionDistortion;
uniform highp float poolReflectionRoughness;
uniform highp float poolNormalStrength;
uniform highp float poolAbsorption;
uniform highp float poolFoamWidth;
uniform highp float poolFoamStrength;
uniform highp float poolFoamSpeed;
uniform highp float poolFoamFalloff;
uniform highp float poolFoamHardness;
uniform highp float poolFoamScale;
uniform highp float poolFoamCutoff;
uniform highp float poolFoamDistortion;
uniform highp float poolFoamDistortionScale;
uniform highp float poolFoamScrollX;
uniform highp float poolFoamScrollY;
uniform highp float poolFoamWaveInfluence;
uniform highp float poolFoamWavePush;
uniform highp float poolFoamRecovery;
uniform bool poolFoamAvailable;
uniform sampler2D poolFoamNoise;
uniform sampler2D poolFoamDistortionMap;
uniform highp vec3 poolFoamColor;
uniform highp vec3 poolCubeCenter;
uniform highp vec3 poolCubeHalfSize;
uniform highp vec4 poolSphere;
uniform highp vec4 hlslcc_mtx4x4unity_MatrixVP[4];

highp float poolEyeDepth(float z) {
  return 1. / max(z * _ZBufferParams.z + _ZBufferParams.w, 1.e-7);
}

float poolOpticalDepth(float sceneZ, float waterZ) {
  return clamp(poolEyeDepth(sceneZ) - poolEyeDepth(clamp(waterZ, 0., 1.)), 0., 8.);
}

float poolWaterZ(ivec2 pixel, vec2 slope) {
  return gl_FragCoord.z + dot(vec2(pixel) + .5 - gl_FragCoord.xy, slope);
}

vec3 poolColorAt(ivec2 pixel) {
  return max(texelFetch(_RefractionTex, pixel, 0).rgb, vec3(0.));
}

// Returns scene radiance (in the captured color space) plus the corresponding
// submerged path length. Never add black for rejected texels. Resolve invalid
// coverage with the actual undistorted background, not a synthetic dark color.
vec4 poolSafeSample(vec2 uv, ivec2 basePixel, float baseThickness, vec2 slope) {
  ivec2 size = textureSize(_RefractionTex, 0);
  vec2 p = clamp(uv * vec2(size) - .5, vec2(0.), vec2(size - 1));
  if (!poolPairedDepth || length(p - vec2(basePixel)) < .01)
    return vec4(poolColorAt(basePixel), baseThickness);
  ivec2 a = ivec2(floor(p));
  ivec2 b = min(a + ivec2(1, 0), size - 1);
  ivec2 c = min(a + ivec2(0, 1), size - 1);
  ivec2 d = min(a + ivec2(1, 1), size - 1);
  vec2 f = fract(p);
  vec4 weights = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y),
                      (1. - f.x) * f.y, f.x * f.y);
  vec4 z = vec4(texelFetch(_CameraDepthTexture, a, 0).r,
                texelFetch(_CameraDepthTexture, b, 0).r,
                texelFetch(_CameraDepthTexture, c, 0).r,
                texelFetch(_CameraDepthTexture, d, 0).r);
  vec4 water = vec4(poolWaterZ(a, slope), poolWaterZ(b, slope),
                    poolWaterZ(c, slope), poolWaterZ(d, slope));
  // A 24-bit depth resolve can differ by one quantization step. Reject
  // foreground samples conservatively, with a small positive bias.
  vec4 wet = step(water + vec4(2.e-7), z);
  vec4 valid = weights * wet;
  float coverage = dot(valid, vec4(1.));
  if (coverage >= .99999) {
    // Avoid the four manual color taps on the common all-submerged path.
    vec3 color = max(textureLod(_RefractionTex, (p + .5) / vec2(size), 0.).rgb, vec3(0.));
    return vec4(color, poolOpticalDepth(dot(weights, z), dot(weights, water)));
  }
  vec3 baseColor = poolColorAt(basePixel);
  if (coverage <= .00001) return vec4(baseColor, baseThickness);
  // Only the partially occluded edge executes these explicit color fetches.
  vec3 color = baseColor * (1. - coverage);
  if (valid.x > 0.) color += poolColorAt(a) * valid.x;
  if (valid.y > 0.) color += poolColorAt(b) * valid.y;
  if (valid.z > 0.) color += poolColorAt(c) * valid.z;
  if (valid.w > 0.) color += poolColorAt(d) * valid.w;
  float thickness = poolOpticalDepth(dot(valid, z) / coverage, dot(valid, water) / coverage);
  return vec4(color, mix(baseThickness, thickness, coverage));
}

// Foam calculation from LearnUnityShader:
// Assets/Scenes/ToonShading/CartoonWater/CartoonWater.shader
// Distorted scrolling noise, depth-normalized threshold, smoothstep AA.
// The source's screen depth is adapted to the pool's horizontal contact SDF,
// so the foam stays attached around the whole object when orbiting the camera.
vec3 contactField(vec2 surface, float time);

float poolBoxSection(vec3 world) {
  float cubeY = abs(world.y - poolCubeCenter.y);
  if (poolCubeHalfSize.y <= 0. || cubeY >= poolCubeHalfSize.y) return 1.e3;
  float r = min(poolCubeHalfSize.x, poolCubeHalfSize.z) * .15;
  float cap = max(cubeY - (poolCubeHalfSize.y - r), 0.);
  float crossR = sqrt(max(r * r - cap * cap, 0.));
  vec2 q = abs(world.xz - poolCubeCenter.xz) - (poolCubeHalfSize.xz - r);
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - crossR;
}

float poolSphereSection(vec3 world) {
  float dy = world.y - poolSphere.y;
  if (poolSphere.w <= 0. || abs(dy) >= poolSphere.w) return 1.e3;
  float radius = sqrt(max(poolSphere.w * poolSphere.w - dy * dy, 0.));
  return length(world.xz - poolSphere.xz) - radius;
}

vec2 poolWorldSlope(vec2 slope) {
  return vec2(dot(vs_TEXCOORD2.xy, slope), dot(vs_TEXCOORD4.xy, slope));
}

float poolContactFoam(vec3 world, vec3 wave, vec2 surfaceUV, float clock, bool stylized) {
  // Compute derivatives before conditional work; use explicit gradients on
  // the two original texture samples to avoid unstable mip levels at edges.
  vec2 dx = dFdx(world.xz), dy = dFdy(world.xz);
  float pixel = max(length(dx), length(dy));
  if (!poolFoamAvailable || poolFoamWidth <= 0. || poolFoamStrength <= 0.) return 0.;
  float box = poolBoxSection(world), ball = poolSphereSection(world);
  float distance = min(box, ball), width = poolFoamWidth;
  float maxPush = min(poolFoamWavePush * poolFoamWaveInfluence, width * 1.15);
  if (distance < -.025 || distance > width * 1.7 + maxPush * 1.5 + .04) return 0.;

  vec2 local = world.xz - (ball < box ? poolSphere.xz : poolCubeCenter.xz);
  vec2 radial = local / max(length(local), .001);
  vec2 tangent = vec2(-radial.y, radial.x);
  vec3 wake = vec3(0.);
  if (poolFoamRecovery > 0. && poolFoamWaveInfluence > 0.)
    wake = contactField(surfaceUV, clock - poolFoamRecovery) * clamp(_RingPower, 0., 2.);
  float height = clamp(wave.z + .42 * wake.z, -1., 1.);
  vec2 slope = poolWorldSlope(wave.xy + .42 * wake.xy);
  slope /= max(1., length(slope));
  float push = maxPush * (.5 * height + .75 * dot(slope, radial));
  // A splash spreads the ribbon even as the prop goes down. Keep a narrow
  // connection to the waterline on the receding side of the wave.
  if (stylized) push = clamp(push, -.28 * width, .70 * maxPush) + .52 * maxPush * abs(height);
  // Keep the inner edge anchored to the true waterline while the crest
  // changes the width and advects the pattern on the water plane.
  float depthDifference = max(0., distance) / max(.001, width + push);
  float foamDepthDifference01 = clamp(depthDifference, 0., 1.);
  foamDepthDifference01 = pow(foamDepthDifference01, max(.1, poolFoamFalloff));

  // Original HLSL: (distortion.xy * 2 - 1) * amount; then
  // noiseUV = noiseUV + _Time.y * _SurfaceNoiseScroll + distortSample.
  // World units keep the same pattern density on the larger pool.
  float noiseScale = poolFoamScale / (stylized ? 17. : 30.);
  float distortionScale = poolFoamDistortionScale / 15.;
  vec2 drift = clock * poolFoamSpeed * vec2(poolFoamScrollX, poolFoamScrollY);
  vec2 advect = maxPush * (slope + tangent * height * .65);
  // In the interactive pool, sample along the waterline. Neighbouring pixels
  // across the band then share a contour instead of cutting holes in the fill.
  vec2 anchor = world.xz + advect;
  if (stylized) anchor -= radial * max(distance, 0.);
  vec2 distortUV = anchor * distortionScale;
  vec2 distortSample = (textureGrad(poolFoamDistortionMap, distortUV,
       dx * distortionScale, dy * distortionScale).xy * 2. - 1.) * poolFoamDistortion;
  vec2 noiseUV = anchor * noiseScale + drift + distortSample * (stylized ? .32 : 1.);
  float surfaceNoiseSample = textureGrad(poolFoamNoise, noiseUV,
       dx * noiseScale, dy * noiseScale).r;
  if (stylized) surfaceNoiseSample = .14 + .81 * smoothstep(.22, .77, surfaceNoiseSample);
  float surfaceNoiseCutoff = foamDepthDifference01 * poolFoamCutoff;
  // The source can also paint foam in open water. In this pool, restrict
  // that same noise threshold to the contact band and fade it to zero.
  float outside = smoothstep(1., 1.42, depthDifference);
  surfaceNoiseCutoff = mix(surfaceNoiseCutoff, 1.05, outside);
  float footprint = stylized ? clamp(pixel * .55 / width, .006, .35) : clamp(pixel * noiseScale * 2., .005, .10);
  float aa = max(mix(.055, .01, poolFoamHardness), footprint);
  float foam = smoothstep(surfaceNoiseCutoff - aa, surfaceNoiseCutoff + aa, surfaceNoiseSample);
  float wetSide = smoothstep(-max(pixel * .55, .003), max(pixel * .15, .001), distance);
  return clamp(foam * wetSide * (1. - outside) * poolFoamStrength, 0., 1.);
}
`;

/** Gallery preset layered onto the original depth/refraction shader. */
export function createPoolWaterAppearance(material: T.RawShaderMaterial, scene: T.Scene, surface: T.Mesh, textures?: Map<string, T.Texture>, study = false) {
  const depthStart = "u_xlat22.xy = vs_TEXCOORD0.xy / vs_TEXCOORD0.ww;";
  const depthSite = "u_xlat16_2.x = u_xlat16_22 / _DepthMaxDistance;";
  const transmissionStart = "u_xlat8.xy = u_xlat7.xy * vec2(_Distortion);";
  const transmissionEnd = "u_xlat8.xyz = u_xlat8.xyz;";
  const source = material.fragmentShader;
  const start = source.indexOf(reflectionStart);
  const end = source.indexOf(reflectionEnd, start);
  const depthFrom = source.indexOf(depthStart), depthTo = source.indexOf(depthSite);
  const transmissionFrom = source.indexOf(transmissionStart), transmissionTo = source.indexOf(transmissionEnd);
  if (start < 0 || end < 0 || depthFrom < 0 || depthTo < depthFrom ||
      transmissionFrom < 0 || transmissionTo < transmissionFrom) return;
  const planar = createPoolReflection(scene, surface, scene.userData.waterShowcase.waterY);
  const saved = new Map<string, unknown>();
  const preset: Record<string, number | number[]> = {
    _ShallowColor: [.61, .89, .86, .725],
    _DeepColor: [.085, .36, .39, 1],
    _Distortion: 28,
    _NormalTex_ST: [2.2, 2.2, 0, 0],
    _FresnelPower: 3.2,
    _DepthMaxDistance: 3.8,
    _WaveXSpeed: .012,
    _WaveYSpeed: .008,
    _RingPower: 1.5,
  };
  for (const [key, value] of Object.entries(preset)) {
    const uniform = material.uniforms[key];
    if (!uniform) continue;
    saved.set(key, uniform.value);
    uniform.value = Array.isArray(value) ? new Float32Array(value) : value;
  }
  const normalStrength = { value: .38 };
  const absorption = { value: study ? 1.02 : .8 };
  const foamWidth = { value: .10 };
  const foamStrength = { value: .96 };
  const foamSpeed = { value: .85 };
  const foamFalloff = { value: 1 };
  const foamHardness = { value: .86 };
  const foamScale = { value: 8.5 };
  const foamCutoff = { value: .799 };
  const foamDistortion = { value: .737 };
  const foamDistortionScale = { value: 1 };
  const foamScrollX = { value: -.02 };
  const foamScrollY = { value: .02 };
  const foamNoise = textures?.get(foamNoiseId);
  const foamDistortionMap = textures?.get(foamDistortionId);
  const foamWaveInfluence = { value: 1.2 };
  const foamWavePush = { value: .19 };
  const foamRecovery = { value: .22 };
  const foamColor = { value: new T.Color(.94, .985, 1) };
  const cubeCenter = { value: new T.Vector3() };
  const cubeHalfSize = { value: new T.Vector3() };
  const sphere = { value: new T.Vector4() };
  const localUniforms = {
    ...planar.uniforms,
    poolPairedDepth: { value: false },
    poolNormalStrength: normalStrength, poolAbsorption: absorption,
    poolFoamWidth: foamWidth, poolFoamStrength: foamStrength,
    poolFoamSpeed: foamSpeed, poolFoamFalloff: foamFalloff,
    poolFoamHardness: foamHardness, poolFoamScale: foamScale,
    poolFoamCutoff: foamCutoff, poolFoamDistortion: foamDistortion,
    poolFoamDistortionScale: foamDistortionScale, poolFoamScrollX: foamScrollX, poolFoamScrollY: foamScrollY,
    poolFoamWaveInfluence: foamWaveInfluence,
    poolFoamWavePush: foamWavePush, poolFoamRecovery: foamRecovery,
    poolFoamColor: foamColor, poolFoamAvailable: { value: Boolean(foamNoise && foamDistortionMap) },
    poolFoamNoise: { value: foamNoise ?? null }, poolFoamDistortionMap: { value: foamDistortionMap ?? null },
    poolCubeCenter: cubeCenter, poolCubeHalfSize: cubeHalfSize, poolSphere: sphere,
  };
  Object.assign(material.uniforms, localUniforms);
  let cubeMesh: T.Mesh | undefined, sphereMesh: T.Mesh | undefined;
  scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    if (object.name === "Cube") cubeMesh = object;
    if (object.name === "Sphere") sphereMesh = object;
  });
  const bounds = new T.Box3(), center = new T.Vector3(), halfSize = new T.Vector3();
  function propBounds(mesh: T.Mesh) {
    mesh.updateWorldMatrix(true, false);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    bounds.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
    bounds.getCenter(center);
    bounds.getSize(halfSize).multiplyScalar(.5);
  }
  function update() {
    if (cubeMesh) {
      propBounds(cubeMesh);
      cubeCenter.value.set(center.x, center.y, -center.z);
      cubeHalfSize.value.copy(halfSize);
    }
    if (sphereMesh) {
      propBounds(sphereMesh);
      sphere.value.set(center.x, center.y, -center.z, Math.min(halfSize.x, halfSize.y, halfSize.z));
    }
  }
  update();
  // Stable English identifiers are used for replay links and prompts. The
  // inspector translates their visible captions independently of site language.
  function control(label: string, uniform: { value: number }, max: number, min = 0, step = .01): Edit {
    return {
      label, value: uniform.value, min, max, step,
      read: () => uniform.value,
      set(value) {
        if (!Number.isFinite(value)) return;
        this.value = uniform.value = T.MathUtils.clamp(value, min, max);
      },
    };
  }
  const colorFields: Edit[] = (["r", "g", "b"] as const).map(channel => ({
    label: "Foam color." + channel,
    value: foamColor.value[channel], min: 0, max: 1, step: .001, linearColor: true,
    read: () => foamColor.value[channel],
    set(value) {
      if (Number.isFinite(value)) this.value = foamColor.value[channel] = T.MathUtils.clamp(value, 0, 1);
    },
  }));
  return {
    controls: [
      control("Surface ripple strength", normalStrength, 1.5),
      control("Water absorption", absorption, 2),
      ...planar.controls,
      ...colorFields,
      control("Contact foam width", foamWidth, .45),
      control("Contact foam strength", foamStrength, 1),
      control("Foam edge hardness", foamHardness, 1),
      control("Foam noise scale", foamScale, 60, 2, .1),
      control("Foam noise cutoff", foamCutoff, 1, 0, .001),
      control("Foam distortion strength", foamDistortion, 1, 0, .001),
      control("Foam distortion scale", foamDistortionScale, 8, .1, .1),
      control("Foam scroll X", foamScrollX, .1, -.1, .001),
      control("Foam scroll Y", foamScrollY, .1, -.1, .001),
      control("Foam edge falloff", foamFalloff, 3),
      control("Foam flow speed", foamSpeed, 3, -3),
      control("Foam wave influence", foamWaveInfluence, 2),
      control("Foam wave displacement", foamWavePush, .4),
      control("Foam recovery time", foamRecovery, .6),
    ],
    update,
    prepareRender: planar.capture,
    fragment() {
      // Move transmission after the native particle normal has been combined.
      // Both reflection and refraction must use that same final normal.
      const transmission = /* glsl */ `
    vec3 world = vec3(vs_TEXCOORD2.w, vs_TEXCOORD3.w, vs_TEXCOORD4.w);
    mat4 vp = mat4(hlslcc_mtx4x4unity_MatrixVP[0], hlslcc_mtx4x4unity_MatrixVP[1],
                   hlslcc_mtx4x4unity_MatrixVP[2], hlslcc_mtx4x4unity_MatrixVP[3]);
    ${study ? viewRay : `
    vec3 bent = refract(-u_xlat1.xyz, u_xlat7.xyz, 1. / 1.333);
    vec3 calmRay = refract(-u_xlat1.xyz, vec3(0., 1., 0.), 1. / 1.333);
    // Scale with submerged path length; no arbitrary fixed pixel strip or
    // resolution-dependent distortion. Project in the current camera basis.
    float path = min(poolThickness, 3.) * .65 * clamp(_Distortion / 28., 0., 4.);
    vec4 clip = vp * vec4(world + (bent - calmRay) * path, 1.);
    vec2 uv = clip.xy / max(clip.w, .001) * .5 + .5;
    vec2 delta = clamp(uv - u_xlat0, vec2(-.055), vec2(.055));
    `}
    vec2 baseUV = (vec2(poolBasePixel) + .5) * _RefractionTex_TexelSize.xy;
    // Fade the bend toward the viewport boundary instead of dragging a strip
    // of the final texel across the water.
    vec2 border = min(baseUV, 1. - baseUV);
    ${study ? `
    vec2 reach = min(baseUV+delta,1.-baseUV-delta);
    float confidence = smoothstep(.0,.05,min(reach.x,reach.y));
    ` : "delta *= smoothstep(0., .055, min(border.x, border.y));"}
    vec2 depthSlope = vec2(dFdx(gl_FragCoord.z), dFdy(gl_FragCoord.z));
    ${study ? `
    // The captured surface may be a submerged prop above the nominal floor.
    // Reconstruct its height along the camera ray. Reject only dry occluders:
    // reverting to the unbent pixel on a wet step would duplicate its edge.
    if (poolPairedDepth && pBend > 0.) {
      // Interpolate rays at unit eye depth: distortion and the screen-space
      // cap change the sampled pixel, so its occlusion and depth must move too.
      vec3 eyeToWater = world - _WorldSpaceCameraPos;
      vec3 sampleRay = mix(eyeToWater*gl_FragCoord.w,
                           (eyeToWater+bent*path)/max(.001,clip.w),bend*min(1.,bendLimit));
      if (path >= farHit && path > .45) confidence *= visibilityAt(sampleRay);
      vec2 dst = baseUV+delta;
      vec2 d = _RefractionTex_TexelSize.xy*.8;
      vec4 depths = vec4(textureLod(_CameraDepthTexture,dst-d,0.).r,
        textureLod(_CameraDepthTexture,dst+d,0.).r,
        textureLod(_CameraDepthTexture,dst+vec2(-d.x,d.y),0.).r,
        textureLod(_CameraDepthTexture,dst+vec2(d.x,-d.y),0.).r);
      float front = poolEyeDepth(min(min(depths.x,depths.y),min(depths.z,depths.w)));
      float eyeHeight = _WorldSpaceCameraPos.y-world.y;
      float vertical = -sampleRay.y;
      confidence *= smoothstep(-.04,.06,vertical*front-eyeHeight);
      float captured = poolEyeDepth(textureLod(_CameraDepthTexture,dst,0.).r);
      float wetPath = max(0.,vertical*captured-eyeHeight)/max(.01,-bent.y);
      path = mix(path,min(path,wetPath),confidence);
    }
    ` : ""}
    vec4 shifted = poolSafeSample(baseUV + delta, poolBasePixel, poolThickness, depthSlope);
    ${study ? `
    // Blend the two radiances at the border. Fading the UV offset instead
    // stretches a single row of tiles into long streaks near the frame.
    if (confidence < 1.) shifted = mix(vec4(poolColorAt(poolBasePixel),poolThickness),shifted,confidence);
    ` : ""}
    vec3 background = shifted.rgb;
    if (!unityDecodeDisplayRGB) {
      background = mix(background / 12.92, pow((background + .055) / 1.055, vec3(2.4)),
                       greaterThan(background, vec3(.04045)));
    }
    ${study ? waterColumn : `
    float refractedDepth = clamp(shifted.a / max(float(_DepthMaxDistance), .001), 0., 1.);
    vec3 tint = mix(_ShallowColor.xyz, _DeepColor.xyz, refractedDepth);
    // Absorption follows the actual refracted surface, not the unrelated
    // depth of the original pixel. Preserve the small shallow-water tint.
    vec3 transmission = exp(-vec3(.73, .16, .095) * (shifted.a + .045) * poolAbsorption);
    vec3 poolBody = background * transmission * mix(vec3(1.), tint, .16 + .30 * refractedDepth)
                  + .07 * tint * (1. - transmission);
    float poolFoam = poolContactFoam(world, contact, contactUV, contactTime, false);
    `}
`;
      const shaded = source.slice(0, start) + transmission + reflection(study) + source.slice(end + reflectionEnd.length);
      const noEarlySample = shaded.slice(0, transmissionFrom) + shaded.slice(transmissionTo + transmissionEnd.length);
      return (noEarlySample.slice(0, depthFrom) + /* glsl */ `
    ivec2 poolBasePixel = clamp(ivec2(gl_FragCoord.xy), ivec2(0), textureSize(_RefractionTex, 0) - 1);
    float poolThickness = poolPairedDepth
      ? poolOpticalDepth(texelFetch(_CameraDepthTexture, poolBasePixel, 0).r, gl_FragCoord.z)
      : .45;
    float poolDepth = clamp(poolThickness / max(float(_DepthMaxDistance), .001), 0., 1.);
    u_xlat16_2.x = poolDepth;
    ` + noEarlySample.slice(depthTo + depthSite.length))
        .replace("uniform mediump sampler2D _RefractionTex", "uniform highp sampler2D _RefractionTex")
        .replace(/void main\(\)/, poolSampling + (study ? optics : "") + "\nvoid main()");
    },
    dispose() {
      planar.dispose();
      for (const [key, value] of saved) material.uniforms[key].value = value;
      for (const key of Object.keys(localUniforms)) delete material.uniforms[key];
    },
  };
}
