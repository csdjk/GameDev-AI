// Adapted from Rainbow Black Hole, © 2026 00GameDevs (@00vchannel), MIT. See ../LICENSE.
// Each vertex input corresponds to a Three.js BufferAttribute. Uniform slots
// follow the matrices in the same order as the WGSL structure below.
export const shaders: Record<
  string,
  { attributes: string[]; uniforms: string[]; code: string }
> = {
  Lens: {
    attributes: [],
    uniforms: [
      "uCenter",
      "uAspect",
      "uHorizonRadius",
      "uWarpRadius",
      "uTime",
      "uWarpStrength",
      "uChromaticStrength",
      "uOverdrive",
      "uIgnite",
      "uPinch",
      "uShockWave",
      "uShockRadius",
      "uColorCyan",
      "uColorMagenta",
      "uColorGold",
    ],
    code: `
struct Params {
  @align(16) uCenter: vec2f,
  @align(16) uAspect: f32,
  @align(16) uHorizonRadius: f32,
  @align(16) uWarpRadius: f32,
  @align(16) uTime: f32,
  @align(16) uWarpStrength: f32,
  @align(16) uChromaticStrength: f32,
  @align(16) uOverdrive: f32,
  @align(16) uIgnite: f32,
  @align(16) uPinch: f32,
  @align(16) uShockWave: f32,
  @align(16) uShockRadius: f32,
  @align(16) uColorCyan: vec3f,
  @align(16) uColorMagenta: vec3f,
  @align(16) uColorGold: vec3f,
}
fn lens(inData: Interpolants) -> vec4f {
  var delta: vec2f = inData.vUv - params.uCenter;
  var aspectDelta: vec2f = vec2f(delta.x * params.uAspect, delta.y);
  var dist: f32 = length(aspectDelta);
  var R: f32 = max(params.uHorizonRadius, 0.022);
  var wellMaxR: f32 = R * max(params.uWarpRadius, 1.25);
  var shockOuterR: f32 = max(wellMaxR, R * (params.uShockRadius + 1.15));

  var hasWell: bool = ((params.uIgnite > 0.001 && dist > R * 0.92) || (params.uPinch > 0.001 && dist > R * 0.16)) && dist < wellMaxR;
  var hasShock: bool = params.uShockWave > 0.002 && dist < shockOuterR && dist > R * 0.18;

  if (params.uWarpStrength <= 0.001 || (!hasWell && !hasShock)) {
    return  sampleFrame(inData.vUv);

  }

  var dir: vec2f = select(vec2f(1.0, 0.0), (aspectDelta / dist), dist > 1e-5);
  var warpedAspect: vec2f = aspectDelta;
  var dispMask: f32 = 0.0;
  var rimGlint: f32 = 0.0;

  // 1. Steady + Collapse Gravitational Well (Einstein radial bend + Kerr frame dragging)
  if (hasWell) {
    var innerEnv: f32 = smoothstep(R * 0.96, R * 1.28, dist);
    var outerEnv: f32 = 1.0 - smoothstep(R * 1.32, wellMaxR, dist);
    var localMask: f32 = innerEnv * outerEnv * outerEnv * params.uIgnite;
    var normR: f32 = clamp((dist - R) / max(wellMaxR - R, 0.01), 0.0, 1.0);

    var pull: f32 = params.uWarpStrength * (1.0 + 0.52 * params.uOverdrive) * 0.088 * pow(1.0 - normR, 1.55) * localMask;
    var swirlAng: f32 = params.uWarpStrength * (0.14 + 0.12 * params.uOverdrive) * pow(1.0 - normR, 1.75) * localMask;
    var cs: f32 = cos(swirlAng);
    var sn: f32 = sin(swirlAng);
    var twisted: vec2f = vec2f(
      aspectDelta.x * cs - aspectDelta.y * sn,
      aspectDelta.x * sn + aspectDelta.y * cs
    );

    // Act 1A inward vacuum compression pinch
    var pinchEnv: f32 = smoothstep(R * 0.18, R * 0.95, dist) * (1.0 - smoothstep(R * 0.95, wellMaxR * 0.95, dist));
    var pinchPull: f32 = -params.uPinch * params.uWarpStrength * 0.075 * pinchEnv;

    warpedAspect = twisted + dir * (pull + pinchPull);
    dispMask = max(dispMask, localMask * (1.0 + 0.65 * params.uOverdrive) + pinchEnv * params.uPinch * 0.85);
  }

  // 2. Dynamic Expanding Relativistic Shockwave Ripple (Act 1B rupture, tidal pulses, Act 4 supernova)
  if (hasShock) {
    var sRad: f32 = R * params.uShockRadius;
    var bandW: f32 = max(R * 0.78, 0.052);
    var dShock: f32 = (dist - sRad) / bandW;
    var ring: f32 = exp(-dShock * dShock * 1.45) * params.uShockWave;
    var wavePush: f32 = ring * params.uWarpStrength * 0.048;
    warpedAspect += dir * wavePush;
    dispMask = max(dispMask, ring * 1.85);
    rimGlint = ring;
  }

  var baseUv: vec2f = params.uCenter + vec2f(warpedAspect.x / params.uAspect, warpedAspect.y);
  var caMag: f32 = params.uChromaticStrength * 0.0052 * dispMask;
  var caOff: vec2f = vec2f(dir.x / params.uAspect, dir.y) * caMag;

  var rCh: f32 = sampleFrame(clamp(baseUv + caOff, vec2f(0.001), vec2f(0.999))).r;
  var gCh: f32 = sampleFrame(clamp(baseUv, vec2f(0.001), vec2f(0.999))).g;
  var bCh: f32 = sampleFrame(clamp(baseUv - caOff, vec2f(0.001), vec2f(0.999))).b;
  var col: vec3f = vec3f(rCh, gCh, bCh);

  if (rimGlint > 0.004) {
    var angle: f32 = atan2(aspectDelta.y, aspectDelta.x);
    var prism: vec3f = mix(params.uColorCyan, params.uColorMagenta, 0.5 + 0.5 * sin(angle * 3.0 + params.uTime * 5.2));
    prism = mix(prism, params.uColorGold, 0.32 * (0.5 + 0.5 * cos(angle * 5.0 - params.uTime * 3.8)));
    col += prism * rimGlint * 0.24 * params.uWarpStrength;
  }

  return  vec4f(col, 1.0);
}
`,
  },
  EventHorizonCore: {
    attributes: ["position", "normal"],
    uniforms: ["uOverdrive", "uColViolet", "uColGold"],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uOverdrive: f32,
  @align(16) uColViolet: vec3f,
  @align(16) uColGold: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vViewNormal: vec3f,
  @location(1) vViewPos: vec3f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  var mv: vec4f = params.modelViewMatrix * vec4f(a.position, 1.0);
  out.vViewPos = -mv.xyz;
  out.vViewNormal = normalize(params.normalMatrix * a.normal);
  out.clip = params.projectionMatrix * mv;
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var ndv: f32 = clamp(dot(normalize(inData.vViewNormal), normalize(inData.vViewPos)), 0.0, 1.0);
  var rim: f32 = pow(1.0 - ndv, 7.5);
  // Pitch-black center with razor gravitational horizon edge sheen
  var edgeCol: vec3f = mix(params.uColViolet * 0.25, params.uColGold * 0.55, smoothstep(0.55, 0.98, rim));
  return  vec4f(edgeCol * rim * (0.35 + 0.55 * params.uOverdrive), 1.0);
}
`,
  },
  VoidAbsorptionAura: {
    attributes: ["position"],
    uniforms: ["uTime", "uIgnite", "uCollapse", "uPulse", "uColViolet"],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uIgnite: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uColViolet: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var r: f32 = length(inData.vLocal);
  if (r > 6.4 || params.uIgnite < 0.01) { discard; }
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x);
  var u: f32 = fract(ang / 6.2831853 + 0.5);
  var logR: f32 = log(max(r, 0.4));
  var swirl: f32 = textureSample(image, bilinear, vec2f(fract(u * 2.0 + logR * 0.45 - params.uTime * 0.42), fract(r * 0.14 + params.uTime * 0.25))).r;
  var outerR: f32 = (5.4 + 0.65 * swirl + 0.45 * params.uPulse) * (1.0 - 0.55 * params.uCollapse);
  var halo: f32 = (1.0 - smoothstep(1.36, outerR, r)) * smoothstep(1.05, 1.42, r);
  var tendril: f32 = smoothstep(0.28, 0.85, swirl) * (1.0 - smoothstep(2.2, outerR, r));
  var alpha: f32 = clamp((halo * 0.72 + tendril * 0.28) * params.uIgnite * (1.0 - smoothstep(0.75, 0.99, params.uCollapse)), 0.0, 0.82);
  if (alpha < 0.01) { discard; }
  var voidCol: vec3f = mix(vec3f(0.010, 0.003, 0.028), params.uColViolet * 0.08, smoothstep(1.6, 4.4, r));
  return  vec4f(voidCol, alpha);
}
`,
  },
  PhotonRingAndGlow: {
    attributes: ["position"],
    uniforms: [
      "uTime",
      "uIgnite",
      "uOverdrive",
      "uPulse",
      "uFlareIntensity",
      "uColGold",
      "uColOrange",
      "uColMagenta",
      "uColCyan",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uIgnite: f32,
  @align(16) uOverdrive: f32,
  @align(16) uPulse: f32,
  @align(16) uFlareIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColOrange: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColCyan: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var r: f32 = length(inData.vLocal);
  if (r < 1.30 || r > 5.75 || params.uIgnite < 0.01) { discard; }
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x);
  var u: f32 = fract(ang / 6.2831853 + 0.5);

  // Kerr Doppler relativistic beaming: brighter on approaching lower-left quadrant
  var doppler: f32 = 0.86 + 0.34 * cos(ang + 2.35);
  var shimmer: f32 = 0.88 + 0.16 * sin(ang * 3.0 + params.uTime * 7.2) + 0.10 * cos(ang * 7.0 - params.uTime * 11.4);
  var nSoft: f32 = textureSample(image, bilinear, vec2f(fract(u * 2.0 - params.uTime * 0.45), clamp((r - 1.36) * 0.22, 0.0, 1.0))).b;

  var innerCut: f32 = smoothstep(1.315, 1.365, r);
  var outerCut: f32 = 1.0 - smoothstep(4.2, 5.72, r);
  var dr: f32 = max(r - 1.385, 0.0);

  // Tier 1: Razor incandescent white-hot event-horizon photon hairline
  var hairline: f32 = exp(-square((r - 1.395) / 0.032)) * 1.55 * shimmer;
  // Tier 2: Warm-gold inner molten corona
  var tightGlow: f32 = exp(-dr * 3.6) * (0.78 + 0.22 * nSoft) * innerCut;
  // Tier 3: Level-2 calibrated wide smoothing outer prismatic bloom
  var midGlow: f32 = exp(-dr * 1.38) * 0.38 * innerCut;
  var wideGlow: f32 = exp(-dr * 0.62) * 0.165 * innerCut * outerCut;

  var whiteHot: vec3f = vec3f(1.0, 0.97, 0.89);
  var warmMid: vec3f = mix(params.uColGold, params.uColOrange, smoothstep(0.08, 0.82, dr));
  var prismOuter: vec3f = mix(params.uColMagenta, params.uColCyan, 0.5 + 0.5 * sin(ang * 2.0 - params.uTime * 1.4 + dr * 0.65));
  prismOuter = mix(warmMid, prismOuter, smoothstep(0.40, 2.10, dr));

  var col: vec3f = whiteHot * hairline
           + mix(whiteHot, warmMid, 0.50) * tightGlow
           + prismOuter * (midGlow + wideGlow);

  var energy: f32 = doppler * (1.0 + 0.38 * params.uOverdrive + 0.42 * params.uPulse) * clamp(params.uFlareIntensity * 0.90, 0.0, 2.0) * params.uIgnite;
  var alpha: f32 = clamp((hairline + tightGlow + midGlow + wideGlow) * energy, 0.0, 1.0);
  if (alpha < 0.008) { discard; }
  return  vec4f(col * energy, alpha);
}
`,
  },
  HorizonProminences: {
    attributes: ["position"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uIgniteHalo",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uColGold",
      "uColOrange",
      "uColMagenta",
      "uColCyan",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteHalo: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColOrange: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColCyan: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteHalo < 0.01) { discard; }
  var r: f32 = length(inData.vLocal);
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x);
  var u: f32 = fract(ang / 6.2831853 + 0.5);
  var dr: f32 = r - 1.36;
  if (dr < 0.0) { discard; }

  var pt: f32 = params.uPhaseTime;
  var swirl: f32 = dr * 0.42;
  var n1: f32 = textureSample(image, bilinear, vec2f(fract(u * 3.0 - pt * 0.92 + swirl), clamp(dr * 0.72, 0.0, 1.0))).r;
  var ridge: f32 = textureSample(image, bilinear, vec2f(fract(u * 5.0 + pt * 1.25 - swirl * 1.4), clamp(dr * 0.95 - pt * 0.4, 0.0, 1.0))).a;

  var reach: f32 = (0.48 + 0.52 * ridge + 0.28 * sin(ang * 4.0 + pt * 5.0) * 0.5)
              * (1.0 + 0.45 * params.uOverdrive + 0.35 * params.uPulse) * (1.0 - 0.62 * params.uCollapse);
  var t: f32 = clamp(dr / max(reach, 0.16), 0.0, 1.0);
  var tongue: f32 = smoothstep(0.32 + t * 0.48, 0.72 + t * 0.20, ridge * 0.68 + n1 * 0.52);
  var env: f32 = smoothstep(0.0, 0.08, dr) * (1.0 - smoothstep(0.55, 1.0, t));

  var col: vec3f = mix(vec3f(1.0, 0.96, 0.78), params.uColGold * 1.15, smoothstep(0.05, 0.30, t));
  col = mix(col, params.uColOrange * 1.15, smoothstep(0.28, 0.58, t));
  col = mix(col, mix(params.uColMagenta, params.uColCyan, smoothstep(0.45, 0.92, ridge)), smoothstep(0.54, 0.92, t));

  var alpha: f32 = tongue * env * 0.88 * params.uIgniteHalo * (1.0 - smoothstep(0.84, 1.0, params.uCollapse));
  if (alpha < 0.015) { discard; }
  return  vec4f(col * (1.05 + 0.45 * params.uOverdrive + 0.35 * params.uPulse + 0.30 * params.uCollapse), clamp(alpha, 0.0, 0.95));
}
`,
  },
  Primary3DAccretionDisk: {
    attributes: ["position", "uv"],
    uniforms: [
      "uTime",
      "uCollapse",
      "uPhaseTime",
      "uIgniteDisk",
      "uOverdrive",
      "uPulse",
      "uRibbonIntensity",
      "uColGold",
      "uColOrange",
      "uColMagenta",
      "uColViolet",
      "uColCyan",
      "uColLime",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uCollapse: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteDisk: f32,
  @align(16) uOverdrive: f32,
  @align(16) uPulse: f32,
  @align(16) uRibbonIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColOrange: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColViolet: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColLime: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vFrontness: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  var p: vec3f = a.position;
  var shrink: f32 = 1.0 - 0.78 * params.uCollapse;
  { let pair = p.xz * (shrink); p.x = pair.x; p.z = pair.y; }
  p.y *= (1.0 - 0.55 * params.uCollapse);
  var mvPos: vec4f = params.modelViewMatrix * vec4f(p, 1.0);
  var mvOrigin: vec3f = (params.modelViewMatrix * vec4f(0.0, 0.0, 0.0, 1.0)).xyz;
  out.vFrontness = clamp((mvPos.z - mvOrigin.z) * 0.42, -1.0, 1.0);
  out.clip = params.projectionMatrix * mvPos;
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteDisk < 0.01 || params.uCollapse > 0.995) { discard; }
  var v: f32 = inData.vUv.y;
  var maxReach: f32 = mix(0.08, 1.0, smoothstep(0.0, 0.95, params.uIgniteDisk)) * (1.0 - 0.42 * params.uCollapse);
  if (v > maxReach) { discard; }

  // Monotonic integrated phase time: accelerates smoothly into collapse with zero jitter or reversal!
  var logV: f32 = log(v + 0.14);
  var pt: f32 = params.uPhaseTime;
  var inwardAdv: f32 = pt * 0.28;
  var sp1: f32 = fract(inData.vUv.x * 2.0 - logV * 0.62 - pt * 0.78);
  var sp2: f32 = fract(inData.vUv.x * 4.0 - logV * 1.05 - pt * 1.04);
  var sp3: f32 = fract(inData.vUv.x * 3.0 - logV * 0.82 - pt * 0.72);

  var f1: f32 = textureSample(image, bilinear, vec2f(sp1, fract(v * 1.25 + inwardAdv))).r;
  var f2: f32 = textureSample(image, bilinear, vec2f(sp2, fract(v * 1.95 + inwardAdv * 1.35))).g;
  var ridge: f32 = textureSample(image, bilinear, vec2f(sp3, fract(v * 1.65 + inwardAdv * 1.1))).a;

  var arms: f32 = 0.56 + 0.44 * sin((inData.vUv.x * 3.0 - logV * 0.85) * 6.2831853 - pt * 2.5);
  var plasmaField: f32 = f1 * 0.48 + f2 * 0.28 + ridge * 0.46;
  var cutout: f32 = smoothstep(0.20 + v * 0.38, 0.56 + v * 0.22, plasmaField);
  var innerCoreBand: f32 = smoothstep(0.02, 0.14, v) * (1.0 - smoothstep(0.14, 0.30, v));
  var innerFade: f32 = smoothstep(0.0, 0.18, v);
  var outerFade: f32 = 1.0 - smoothstep(maxReach * 0.44, maxReach, v);

  // Crisp temperature-ordered rainbow accretion spectrum
  var whiteHot: vec3f = vec3f(1.0, 0.97, 0.85);
  var col: vec3f = mix(whiteHot, params.uColGold * 1.22, smoothstep(0.02, 0.16, v));
  col = mix(col, params.uColOrange * 1.18, smoothstep(0.14, 0.34, v));
  col = mix(col, params.uColMagenta * 1.18, smoothstep(0.32, 0.54, v));
  col = mix(col, params.uColViolet * 1.15, smoothstep(0.50, 0.72, v));
  col = mix(col, params.uColCyan * 1.24, smoothstep(0.66, 0.88, v));
  var limeTip: f32 = smoothstep(0.70, 0.96, v) * smoothstep(0.54, 0.84, ridge);
  col = mix(col, params.uColLime * 1.18, limeTip * 0.75);

  var hotVein: f32 = smoothstep(0.64, 0.86, ridge) * (1.0 - smoothstep(0.20, 0.72, v));
  col = mix(col, whiteHot, hotVein * 0.82);

  // Sculpted cosmic ink grooves for crisp anime material layering
  var inkSlit: f32 = smoothstep(0.70, 0.90, 1.0 - f2) * smoothstep(0.14, 0.32, v) * (1.0 - smoothstep(0.78, 0.96, v));
  col = mix(col, vec3f(0.018, 0.006, 0.048), inkSlit * 0.88);

  var pulseWave: f32 = exp(-square(fract(v - pt * 0.55) - 0.5) * 18.0) * params.uPulse;
  var evapFront: f32 = smoothstep(maxReach - 0.22, maxReach, v) * params.uCollapse;
  col += whiteHot * (pulseWave * 0.58 + evapFront * 0.95 + params.uCollapse * 0.35);

  var doppler: f32 = 0.86 + 0.30 * sin(inData.vUv.x * 6.2831853 + 0.9);
  var bridgeBoost: f32 = mix(0.86, 1.32, smoothstep(-0.15, 0.55, inData.vFrontness));

  var ribNorm: f32 = params.uRibbonIntensity / 1.1;
  var alpha: f32 = innerFade * outerFade * max(cutout * (0.50 + 0.50 * arms), innerCoreBand * 0.96)
              * params.uIgniteDisk * (1.0 - smoothstep(0.88, 1.0, params.uCollapse))
              * clamp(ribNorm * 0.99, 0.0, 1.15);
  alpha *= (1.0 - inkSlit * 0.26);
  if (alpha < 0.02) { discard; }

  var ribLum: f32 = mix(0.45, 1.55, clamp(ribNorm * 0.5, 0.0, 1.0));
  var lum: f32 = doppler * bridgeBoost * (1.10 + 0.38 * params.uOverdrive + 0.32 * params.uPulse + 0.45 * params.uCollapse) * ribLum * (1.0 - inkSlit * 0.55);
  return  vec4f(col * lum, clamp(alpha, 0.0, 0.97));
}
`,
  },
  RelativisticEinsteinArches: {
    attributes: ["position", "uv", "aSign"],
    uniforms: [
      "uCollapse",
      "uTime",
      "uPhaseTime",
      "uIgniteHalo",
      "uOverdrive",
      "uPulse",
      "uPoleFade",
      "uColGold",
      "uColOrange",
      "uColMagenta",
      "uColCyan",
      "uColViolet",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uCollapse: f32,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteHalo: f32,
  @align(16) uOverdrive: f32,
  @align(16) uPulse: f32,
  @align(16) uPoleFade: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColOrange: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColViolet: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aSign: f32,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vSign: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vSign = a.aSign;
  var p: vec3f = a.position * (1.0 - 0.72 * params.uCollapse);
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(p, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteHalo < 0.01 || params.uPoleFade < 0.02) { discard; }
  var endFade: f32 = smoothstep(0.0, 0.18, inData.vUv.x) * (1.0 - smoothstep(0.82, 1.0, inData.vUv.x));
  var innerCore: f32 = exp(-inData.vUv.y * 8.5);
  var radFade: f32 = smoothstep(0.0, 0.08, inData.vUv.y) * (1.0 - smoothstep(0.32, 1.0, inData.vUv.y));

  var flow1: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 2.5 - params.uPhaseTime * 1.25 * inData.vSign), inData.vUv.y * 1.4)).r;
  var flow2: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 5.0 - params.uPhaseTime * 1.85 * inData.vSign), inData.vUv.y * 2.2)).a;

  var col: vec3f = mix(vec3f(1.0, 0.97, 0.85), params.uColGold * 1.15, smoothstep(0.04, 0.24, inData.vUv.y));
  col = mix(col, params.uColOrange * 1.15, smoothstep(0.20, 0.48, inData.vUv.y));
  col = mix(col, params.uColMagenta * 1.18, smoothstep(0.42, 0.72, inData.vUv.y));
  col = mix(col, mix(params.uColViolet, params.uColCyan, flow2), smoothstep(0.68, 0.98, inData.vUv.y));

  var archWeight: f32 = select(0.88, 1.08, inData.vSign > 0.0);
  var body: f32 = (innerCore * 1.15 + radFade * (0.34 + 0.72 * flow1) * (0.50 + 0.55 * flow2));
  var alpha: f32 = endFade * body * archWeight * (0.86 + 0.38 * params.uOverdrive + 0.42 * params.uPulse)
              * params.uIgniteHalo * params.uPoleFade * (1.0 - smoothstep(0.84, 1.0, params.uCollapse));
  if (alpha < 0.012) { discard; }
  return  vec4f(col * (1.24 + 0.35 * params.uOverdrive + 0.38 * params.uPulse + 0.35 * params.uCollapse), clamp(alpha, 0.0, 0.96));
}
`,
  },
  PolarJetCores: {
    attributes: ["position", "uv", "aSign"],
    uniforms: [
      "uIgniteJet",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uTime",
      "uPhaseTime",
      "uJetIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
      "uColViolet",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uIgniteJet: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uJetIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColViolet: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aSign: f32,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vSign: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vSign = a.aSign;
  var p: vec3f = a.position;
  // Rapid lance-like extension on Act 1B rupture & accelerating inward retraction in Act 3
  var extend: f32 = smoothstep(0.0, 1.0, params.uIgniteJet) * (1.0 - 0.88 * params.uCollapse);
  var nozzle: f32 = 1.32 * a.aSign * (1.0 - 0.65 * params.uCollapse);
  p.y = nozzle + (p.y - 1.32 * a.aSign) * extend;
  var radialScale: f32 = (0.85 + 0.35 * params.uOverdrive + 0.28 * params.uPulse) * (1.0 - 0.55 * params.uCollapse);
  { let pair = p.xz * (radialScale); p.x = pair.x; p.z = pair.y; }
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(p, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteJet < 0.01 || params.uCollapse > 0.995 || params.uJetIntensity < 0.005) { discard; }
  var across: f32 = abs(inData.vUv.x - 0.5) * 2.0;
  var along: f32 = inData.vUv.y;

  // High-speed outward-shooting relativistic plasma knots
  var flow1: f32 = textureSample(image, bilinear, vec2f(inData.vUv.x * 1.4, fract(along * 1.85 - params.uPhaseTime * 2.95))).r;
  var flow2: f32 = textureSample(image, bilinear, vec2f(inData.vUv.x * 2.2 + 0.3, fract(along * 3.4 - params.uPhaseTime * 4.4))).a;

  var spine: f32 = exp(-across * across * 28.0);
  var sheath: f32 = exp(-across * across * 3.8) * (0.42 + 0.58 * flow1);
  var baseHot: f32 = exp(-along * 8.0);
  var lengthEnv: f32 = smoothstep(0.0, 0.045, along) * (1.0 - smoothstep(0.45, 1.0, along));

  var whiteHot: vec3f = vec3f(1.0, 0.98, 0.92);
  var edgePrism: vec3f = mix(params.uColCyan, params.uColMagenta, smoothstep(0.12, 0.74, along + (flow2 - 0.5) * 0.28));
  edgePrism = mix(edgePrism, params.uColViolet, smoothstep(0.60, 1.0, along));
  var nozzleCol: vec3f = mix(whiteHot, params.uColGold, 0.45);

  var col: vec3f = whiteHot * spine * (1.25 + 0.50 * flow2)
           + mix(nozzleCol, edgePrism * 1.15, smoothstep(0.04, 0.28, along)) * sheath * 1.05
           + nozzleCol * baseHot * exp(-across * across * 5.5) * 1.35;

  var jetLum: f32 = mix(0.65, 1.35, clamp(params.uJetIntensity * 0.5, 0.0, 1.0));
  var alpha: f32 = (spine * 0.96 + sheath * 0.68 + baseHot * 0.65) * lengthEnv
              * params.uIgniteJet * (1.0 - smoothstep(0.84, 1.0, params.uCollapse))
              * clamp(params.uJetIntensity * 1.02, 0.0, 1.85);
  if (alpha < 0.012) { discard; }
  return  vec4f(col * (0.78 + 0.35 * params.uOverdrive + 0.32 * params.uPulse + 0.35 * params.uCollapse) * jetLum, clamp(alpha, 0.0, 0.96));
}
`,
  },
  PolarJetHelices: {
    attributes: ["position", "uv", "aTangent", "aWidthOff", "aMeta"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uIgniteJet",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uJetIntensity",
      "uRibbonIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
      "uColLime",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteJet: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uJetIntensity: f32,
  @align(16) uRibbonIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColLime: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aTangent: vec3f,
  @location(3) aWidthOff: f32,
  @location(4) aMeta: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vMeta: vec3f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vMeta = a.aMeta;
  var spin: f32 = params.uPhaseTime * 2.6 * a.aMeta.z;
  var cs: f32 = cos(spin); let sn = sin(spin);
  var p: vec3f = a.position;
  { let pair = mat2x2f(cs, -sn, sn, cs) * p.xz; p.x = pair.x; p.z = pair.y; }
  var tLocal: vec3f = a.aTangent;
  { let pair = mat2x2f(cs, -sn, sn, cs) * tLocal.xz; tLocal.x = pair.x; tLocal.z = pair.y; }

  var extend: f32 = smoothstep(0.0, 1.0, params.uIgniteJet) * (1.0 - 0.88 * params.uCollapse);
  var nozzle: f32 = 1.24 * a.aMeta.y;
  p.y = nozzle + (p.y - nozzle) * extend;
  { let pair = p.xz * ((1.0 - 0.55 * params.uCollapse)); p.x = pair.x; p.z = pair.y; }

  var modelScale: f32 = max(length(params.modelMatrix[0].xyz), 0.0001);
  var worldCenter: vec3f = (params.modelMatrix * vec4f(p, 1.0)).xyz;
  var worldTan: vec3f = normalize((params.modelMatrix * vec4f(tLocal, 0.0)).xyz);
  var viewDir: vec3f = normalize(params.cameraPosition - worldCenter);
  var sideDir: vec3f = cross(worldTan, viewDir);
  var sl: f32 = length(sideDir);
  sideDir = select(normalize(cross(worldTan, vec3f(1.0, 0.0, 0.0))), (sideDir / sl), sl > 0.002);

  var worldPos: vec3f = worldCenter + sideDir * (a.aWidthOff * modelScale);
  out.clip = params.projectionMatrix * params.viewMatrix * vec4f(worldPos, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteJet < 0.01 || params.uCollapse > 0.995 || params.uJetIntensity < 0.005) { discard; }
  var edge: f32 = 1.0 - abs(inData.vUv.y - 0.5) * 2.0;
  var core: f32 = smoothstep(0.0, 0.65, edge);
  var tipFade: f32 = smoothstep(0.0, 0.10, inData.vUv.x) * (1.0 - smoothstep(0.75, 1.0, inData.vUv.x));
  var n: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 3.0 - params.uPhaseTime * 2.8), inData.vUv.y)).r;
  var surge: f32 = exp(-square(fract(inData.vUv.x - params.uPhaseTime * 1.45 + inData.vMeta.x * 0.33) - 0.5) * 18.0);

  var col: vec3f = params.uColCyan * 1.15;
  if (inData.vMeta.x > 1.5) { col = params.uColMagenta * 1.18; }
  else if (inData.vMeta.x > 0.5) { col = mix(params.uColGold, params.uColLime, smoothstep(0.25, 0.85, inData.vUv.x)) * 1.12; }
  col = mix(col, vec3f(1.0, 0.97, 0.88), clamp(surge * 0.52 + pow(edge, 3.2) * 0.32, 0.0, 0.78));

  var jetLum: f32 = mix(0.70, 1.30, clamp(params.uJetIntensity * 0.5, 0.0, 1.0));
  var alpha: f32 = core * tipFade * (0.36 + 0.62 * n + 0.38 * surge) * 0.72
              * params.uIgniteJet * (1.0 - smoothstep(0.82, 1.0, params.uCollapse))
              * clamp(params.uRibbonIntensity * 0.80, 0.25, 1.20) * clamp(params.uJetIntensity, 0.0, 1.65);
  if (alpha < 0.015) { discard; }
  return  vec4f(col * (0.85 + 0.30 * params.uOverdrive + 0.30 * params.uPulse + 0.30 * params.uCollapse) * jetLum, clamp(alpha, 0.0, 0.92));
}
`,
  },
  PolarJetMachRings: {
    attributes: ["position", "aRing"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uIgniteJet",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uJetIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteJet: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uJetIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) aRing: vec4f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
  @location(1) vLife: f32,
  @location(2) vPal: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xz;
  out.vPal = a.aRing.w;
  var life: f32 = fract(a.aRing.y + params.uPhaseTime * 0.68);
  out.vLife = life;
  var yDist: f32 = mix(1.68, 6.60, pow(life, 0.85)) * params.uIgniteJet * (1.0 - 0.82 * params.uCollapse);
  var radScale: f32 = a.aRing.z * mix(0.46, 1.25, pow(life, 0.65)) * (1.0 + 0.22 * params.uOverdrive);
  var p: vec3f = a.position * radScale;
  p.y += yDist * a.aRing.x;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(p, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteJet < 0.02 || params.uCollapse > 0.99 || params.uJetIntensity < 0.005) { discard; }
  var r: f32 = length(inData.vLocal);
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x);
  var u: f32 = fract(ang / 6.2831853 + 0.5);
  var n: f32 = textureSample(image, bilinear, vec2f(fract(u * 3.0 + inData.vLife * 0.8), inData.vLife)).g;
  var ringLine: f32 = exp(-square((r - 0.86) / 0.085));
  var crispEdge: f32 = exp(-square((r - 0.84) / 0.028));
  var env: f32 = smoothstep(0.0, 0.12, inData.vLife) * (1.0 - smoothstep(0.50, 1.0, inData.vLife));

  var base: vec3f = select(select(params.uColGold, params.uColMagenta, inData.vPal < 1.5), params.uColCyan, inData.vPal < 0.5);
  var col: vec3f = mix(base, vec3f(1.0, 0.98, 0.90), crispEdge * 0.82);
  var jetLum: f32 = mix(0.70, 1.30, clamp(params.uJetIntensity * 0.5, 0.0, 1.0));
  var alpha: f32 = (ringLine * (0.38 + 0.55 * n) + crispEdge * 0.78) * env * 0.82
              * params.uIgniteJet * (1.0 - smoothstep(0.78, 0.99, params.uCollapse)) * clamp(params.uJetIntensity, 0.0, 1.65);
  if (alpha < 0.015) { discard; }
  return  vec4f(col * (1.0 + 0.35 * params.uOverdrive + 0.35 * params.uPulse) * jetLum, clamp(alpha, 0.0, 0.95));
}
`,
  },
  InwardTidalRibbons: {
    attributes: ["position", "uv", "aPalette", "aTangent", "aWidthOff"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uIgniteArc",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uRibbonIntensity",
      "uColGold",
      "uColMagenta",
      "uColCyan",
      "uColLime",
      "uColViolet",
      "uColOrange",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIgniteArc: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uRibbonIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColViolet: vec3f,
  @align(16) uColOrange: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aPalette: vec3f,
  @location(3) aTangent: vec3f,
  @location(4) aWidthOff: f32,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vPal: vec3f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vPal = a.aPalette;

  // Strictly monotonic orbital spin + whipping tidal turbulence (zero phase reversal!)
  var spin: f32 = -params.uPhaseTime * (0.48 + 0.36 * a.aPalette.z);
  var c: f32 = cos(spin); let s = sin(spin);
  var rotY: mat2x2f = mat2x2f(c, -s, s, c);

  var p: vec3f = a.position;
  var waveEnv: f32 = sin(a.uv.x * 3.1415926);
  var whip: f32 = sin(a.uv.x * 6.5 - params.uPhaseTime * 4.5 + a.aPalette.y * 6.283) * 0.22 * waveEnv;
  p.y += whip;
  { let pair = rotY * p.xz; p.x = pair.x; p.z = pair.y; }

  var tLocal: vec3f = a.aTangent;
  { let pair = rotY * tLocal.xz; tLocal.x = pair.x; tLocal.z = pair.y; }

  // Pull violently inward into the collapsing singularity in Act 3
  var introScale: f32 = mix(1.22, 1.0, smoothstep(0.0, 1.0, params.uIgniteArc));
  var collapsePull: f32 = mix(1.0, 0.10, params.uCollapse);
  var scaleAll: f32 = introScale * collapsePull;
  p *= scaleAll;

  var modelScale: f32 = max(length(params.modelMatrix[0].xyz), 0.0001);
  var worldCenter: vec3f = (params.modelMatrix * vec4f(p, 1.0)).xyz;
  var worldTan: vec3f = normalize((params.modelMatrix * vec4f(tLocal, 0.0)).xyz);
  var viewDir: vec3f = normalize(params.cameraPosition - worldCenter);
  var sideDir: vec3f = cross(worldTan, viewDir);
  var sl: f32 = length(sideDir);
  sideDir = select(normalize(cross(worldTan, vec3f(0.0, 1.0, 0.0))), (sideDir / sl), sl > 0.002);

  var worldPos: vec3f = worldCenter + sideDir * (a.aWidthOff * scaleAll * modelScale);
  out.clip = params.projectionMatrix * params.viewMatrix * vec4f(worldPos, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteArc < 0.01 || params.uCollapse > 0.995) { discard; }

  // Act 1B whips ribbons INWARD (0 -> 1); Act 3 swallows them from outer tail (0 -> 1) into the core!
  var wipeCut: f32 = clamp(params.uIgniteArc * 1.25 - inData.vPal.y * 0.22, 0.0, 1.0);
  var wipeMask: f32 = 1.0 - smoothstep(max(wipeCut - 0.16, 0.0), max(wipeCut, 0.01), inData.vUv.x);
  if (wipeMask < 0.02) { discard; }

  var swallowCut: f32 = clamp(params.uCollapse * 1.12 - inData.vPal.y * 0.16, 0.0, 1.0);
  var swallowMask: f32 = smoothstep(swallowCut - 0.14, swallowCut + 0.04, inData.vUv.x);
  if (swallowMask < 0.02) { discard; }
  var swallowFlash: f32 = exp(-square((inData.vUv.x - swallowCut) / 0.07)) * smoothstep(0.04, 0.24, params.uCollapse);

  // INWARD plasma flow strictly from outer space (u=0) -> horizon plunge (u=1)
  var flow: f32 = params.uPhaseTime * (1.45 + 0.85 * inData.vPal.z);
  var n1: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 2.2 - flow + inData.vPal.y), inData.vUv.y)).r;
  var n2: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 4.5 - flow * 1.55 + inData.vPal.y * 1.9), inData.vUv.y * 1.7)).g;
  var ridge: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 3.0 - flow * 1.2 + inData.vPal.y), inData.vUv.y)).a;

  var edgeDist: f32 = abs(inData.vUv.y - 0.5) * 2.0;
  var bristle: f32 = smoothstep(0.94 - n2 * 0.52, 0.28, edgeDist);
  var tipFade: f32 = smoothstep(0.0, 0.12, inData.vUv.x) * (1.0 - smoothstep(0.84, 1.0, inData.vUv.x));
  var dryBrush: f32 = smoothstep(0.22, 0.66, n1 * 0.52 + n2 * 0.48 + ridge * 0.22);

  // Cool outer rainbow spectrum heating into molten magenta/gold/white-hot as it plunges inward!
  var pIdx: i32 = i32(floor(inData.vPal.x + 0.5));
  var outerCol: vec3f = params.uColCyan;
  var midCol: vec3f = params.uColViolet;
  if (pIdx == 1) { outerCol = vec3f(0.08, 0.34, 1.0); midCol = params.uColMagenta; }
  else if (pIdx == 2) { outerCol = params.uColLime; midCol = params.uColCyan; }
  else if (pIdx == 3) { outerCol = params.uColViolet; midCol = params.uColMagenta; }
  else if (pIdx == 4) { outerCol = params.uColCyan; midCol = params.uColOrange; }
  else if (pIdx == 5) { outerCol = params.uColMagenta; midCol = params.uColGold; }

  var col: vec3f = mix(outerCol, midCol, smoothstep(0.18, 0.64, inData.vUv.x + (n1 - 0.5) * 0.18));
  // Gravitational tidal heating right before entering the event horizon!
  col = mix(col, mix(params.uColOrange, params.uColGold, smoothstep(0.68, 0.92, inData.vUv.x)), smoothstep(0.55, 0.88, inData.vUv.x));
  col = mix(col, vec3f(1.0, 0.97, 0.85), smoothstep(0.80, 0.98, inData.vUv.x) * 0.72);

  // Crisp anime ink-crevice borders along ribbon margins
  var inkCrevice: f32 = smoothstep(0.72, 0.90, 1.0 - n2) * smoothstep(0.36, 0.90, edgeDist) * (1.0 - smoothstep(0.72, 0.94, inData.vUv.x));
  col = mix(col, vec3f(0.018, 0.008, 0.045), inkCrevice * 0.85);

  // Inward-racing energy pulses
  var surge: f32 = exp(-square(fract(inData.vUv.x - params.uPhaseTime * 0.95 + inData.vPal.y) - 0.5) * 26.0);
  col = mix(col, vec3f(1.0, 0.97, 0.86), clamp(surge * (0.36 + 0.45 * params.uPulse + 0.45 * params.uOverdrive) + swallowFlash * 0.85, 0.0, 0.92));

  var ribNorm: f32 = params.uRibbonIntensity / 1.1;
  var ribLum: f32 = mix(0.45, 1.55, clamp(ribNorm * 0.5, 0.0, 1.0));
  var lum: f32 = (0.98 + 0.28 * params.uOverdrive + 0.32 * params.uPulse + 0.48 * swallowFlash + 0.30 * params.uCollapse) * ribLum * (1.0 - inkCrevice * 0.55);
  var alpha: f32 = bristle * tipFade * (0.30 + 0.82 * dryBrush) * wipeMask * swallowMask
              * clamp(ribNorm * 0.946, 0.0, 1.15);
  if (alpha < 0.025) { discard; }
  return  vec4f(col * lum, clamp(alpha, 0.0, 0.95));
}
`,
  },
  SpacetimeCracks: {
    attributes: ["position", "uv", "aTangent", "aWidthOff", "aMeta"],
    uniforms: [
      "uTime",
      "uOverdrive",
      "uCollapse",
      "uIntroRift",
      "uIgnite",
      "uPulse",
      "uColCyan",
      "uColMagenta",
      "uColGold",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uIntroRift: f32,
  @align(16) uIgnite: f32,
  @align(16) uPulse: f32,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColGold: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aTangent: vec3f,
  @location(3) aWidthOff: f32,
  @location(4) aMeta: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vMeta: vec3f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vMeta = a.aMeta;
  // Subtle dimensional tremor during overdrive & collapse
  var jitter: f32 = (params.uOverdrive * 0.08 + params.uCollapse * 0.14) * sin(params.uTime * 38.0 + a.aMeta.x * 45.0 + a.uv.x * 12.0);
  var p: vec3f = a.position * (1.0 - 0.52 * params.uCollapse);
  { let pair = p.xy + (vec2f(jitter, -jitter * 0.7)); p.x = pair.x; p.y = pair.y; }

  var modelScale: f32 = max(length(params.modelMatrix[0].xyz), 0.0001);
  var worldCenter: vec3f = (params.modelMatrix * vec4f(p, 1.0)).xyz;
  var worldTan: vec3f = normalize((params.modelMatrix * vec4f(a.aTangent, 0.0)).xyz);
  var viewDir: vec3f = normalize(params.cameraPosition - worldCenter);
  var sideDir: vec3f = cross(worldTan, viewDir);
  var sl: f32 = length(sideDir);
  sideDir = select(vec3f(0.0, 1.0, 0.0), (sideDir / sl), sl > 0.002);

  var worldPos: vec3f = worldCenter + sideDir * (a.aWidthOff * (1.0 + 0.55 * params.uOverdrive) * modelScale);
  out.clip = params.projectionMatrix * params.viewMatrix * vec4f(worldPos, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var crackVis: f32 = max(params.uIntroRift * inData.vMeta.z, params.uIgnite * (0.58 + 0.42 * params.uPulse + 0.65 * params.uOverdrive + 0.55 * params.uCollapse));
  if (crackVis < 0.02) { discard; }

  var grow: f32 = clamp(crackVis * 1.45 - inData.vMeta.x * 0.35, 0.0, 1.0);
  if (inData.vUv.x > grow) { discard; }

  var across: f32 = abs(inData.vUv.y - 0.5) * 2.0;
  var razorCore: f32 = exp(-across * across * 24.0);
  var glowEdge: f32 = exp(-across * across * 3.5);
  var flicker: f32 = 0.68 + 0.32 * sin(params.uTime * 19.0 + inData.vMeta.x * 40.0 + inData.vUv.x * 14.0);

  var edgeCol: vec3f = select(select(params.uColGold, params.uColMagenta, inData.vMeta.y < 1.5), params.uColCyan, inData.vMeta.y < 0.5);
  var col: vec3f = vec3f(1.0, 0.99, 0.95) * razorCore * 1.35 + edgeCol * glowEdge * 1.10;
  var tip: f32 = (1.0 - smoothstep(max(grow - 0.14, 0.0), grow, inData.vUv.x)) * smoothstep(0.0, 0.06, inData.vUv.x);
  var alpha: f32 = (razorCore + glowEdge * 0.65) * tip * flicker * crackVis * (1.0 - smoothstep(0.88, 1.0, params.uCollapse));
  if (alpha < 0.015) { discard; }
  return  vec4f(col, clamp(alpha, 0.0, 0.96));
}
`,
  },
  PrismaticCrystalShards: {
    attributes: ["position", "normal", "aOrbit", "aMeta"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uOverdrive",
      "uCollapse",
      "uIgniteArc",
      "uColCyan",
      "uColMagenta",
      "uColGold",
      "uColLime",
      "uColViolet",
      "uColOrange",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uIgniteArc: f32,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColGold: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColViolet: vec3f,
  @align(16) uColOrange: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) aOrbit: vec4f,
  @location(3) aMeta: vec4f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vNormalView: vec3f,
  @location(1) vViewDir: vec3f,
  @location(2) vHeat: f32,
  @location(3) vFade: f32,
  @location(4) vPal: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vPal = a.aMeta.y;
  var cycle: f32 = fract(a.aMeta.z + params.uPhaseTime * a.aOrbit.z);
  var r: f32 = mix(a.aOrbit.x, 1.25, pow(cycle, 1.28)) * (1.0 - 0.62 * params.uCollapse);
  var ang: f32 = a.aOrbit.y - cycle * 3.85 - params.uPhaseTime * 0.42;
  var yPos: f32 = a.aOrbit.w * pow(1.0 - cycle, 1.25);

  var center: vec3f = vec3f(cos(ang) * r, yPos, sin(ang) * r);
  // Tangent velocity vector pointing inward along the spiral plunge
  var vel: vec3f = normalize(vec3f(sin(ang) * 0.88 - cos(ang) * 0.48, -a.aOrbit.w * 0.25, -cos(ang) * 0.88 - sin(ang) * 0.48));
  var upRef: vec3f = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(vel.y) < 0.9);
  var right: vec3f = normalize(cross(upRef, vel));
  var fwd: vec3f = cross(vel, right);

  // 3D tumbling spin around velocity axis + tidal spaghettification stretch near horizon!
  var spin: f32 = params.uPhaseTime * a.aMeta.w + a.aMeta.z * 6.283;
  var cs: f32 = cos(spin); let sn = sin(spin);
  var stretch: f32 = 1.0 + 1.85 * pow(cycle, 2.2) + 0.55 * params.uOverdrive + 0.45 * params.uCollapse;
  var pinch: f32 = mix(1.0, 0.45, square(cycle));

  var p: vec3f = a.position * a.aMeta.x;
  { let pair = mat2x2f(cs, -sn, sn, cs) * p.xz * pinch; p.x = pair.x; p.z = pair.y; }
  p.y *= stretch;

  var nLocal: vec3f = a.normal;
  { let pair = mat2x2f(cs, -sn, sn, cs) * nLocal.xz; nLocal.x = pair.x; nLocal.z = pair.y; }

  var worldOff: vec3f = right * p.x + vel * p.y + fwd * p.z;
  var nRot: vec3f = normalize(right * nLocal.x + vel * nLocal.y + fwd * nLocal.z);

  out.vHeat = smoothstep(0.58, 0.96, cycle);
  out.vFade = smoothstep(0.0, 0.14, cycle) * (1.0 - smoothstep(0.86, 1.0, cycle));

  var mvPos: vec4f = params.modelViewMatrix * vec4f(center + worldOff, 1.0);
  out.vNormalView = normalize(params.normalMatrix * nRot);
  out.vViewDir = normalize(-mvPos.xyz);
  out.clip = params.projectionMatrix * mvPos;
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteArc < 0.02 || inData.vFade < 0.02) { discard; }
  var N: vec3f = normalize(inData.vNormalView);
  var V: vec3f = normalize(inData.vViewDir);
  var ndv: f32 = abs(dot(N, V));
  var fresnel: f32 = pow(1.0 - ndv, 2.2);
  var facetLight: f32 = 0.45 + 0.55 * max(dot(N, normalize(vec3f(0.4, 0.7, 0.6))), 0.0);

  var idx: i32 = i32(floor(inData.vPal + 0.5));
  var base: vec3f = params.uColCyan;
  if (idx == 1) { base = params.uColMagenta; }
  else if (idx == 2) { base = params.uColViolet; }
  else if (idx == 3) { base = params.uColLime; }
  else if (idx == 4) { base = params.uColGold; }
  else if (idx == 5) { base = params.uColOrange; }

  // Deep space-obsidian glass interior with razor blazing prismatic fresnel edges
  var col: vec3f = mix(vec3f(0.025, 0.012, 0.065), base * 1.35, pow(fresnel, 1.35) * 0.92 + facetLight * 0.28);
  col += vec3f(1.0, 0.98, 0.92) * pow(fresnel, 2.8) * 1.15;
  col = mix(col, vec3f(1.0, 0.95, 0.78) * 1.55, inData.vHeat * 0.88);

  var alpha: f32 = inData.vFade * params.uIgniteArc * (1.0 - smoothstep(0.84, 1.0, params.uCollapse));
  if (alpha < 0.02) { discard; }
  return  vec4f(col * (1.0 + 0.35 * params.uOverdrive + 0.30 * params.uCollapse), clamp(alpha, 0.0, 0.96));
}
`,
  },
  InfallingFilaments: {
    attributes: ["position", "uv", "aStreak", "aMeta"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uIntroRift",
      "uOverdrive",
      "uCollapse",
      "uIgniteArc",
      "uColCyan",
      "uColMagenta",
      "uColLime",
      "uColGold",
      "uColOrange",
      "uColViolet",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uIntroRift: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uIgniteArc: f32,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColGold: vec3f,
  @align(16) uColOrange: vec3f,
  @align(16) uColViolet: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aStreak: vec4f,
  @location(3) aMeta: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vColIdx: f32,
  @location(2) vFade: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vColIdx = a.aMeta.y;
  var cycle: f32 = fract(a.aMeta.z + params.uPhaseTime * (0.52 + 0.48 * a.aStreak.z));
  var targetR: f32 = mix(1.38, 0.16, max(params.uIntroRift, params.uCollapse));
  var r: f32 = mix(a.aStreak.x * (1.0 - 0.35 * params.uCollapse), targetR, pow(cycle, 1.32));
  var ang: f32 = a.aStreak.y - cycle * 2.8 - params.uPhaseTime * 0.58;
  out.vFade = smoothstep(0.0, 0.16, cycle) * (1.0 - smoothstep(0.80, 1.0, cycle));

  var center: vec3f = vec3f(cos(ang) * r, a.aStreak.w * pow(1.0 - cycle, 1.15) * (1.0 - 0.40 * params.uCollapse), sin(ang) * r);
  var vel: vec3f = normalize(vec3f(sin(ang) * 0.78 - cos(ang) * 0.62, -a.aStreak.w * 0.22, -cos(ang) * 0.78 - sin(ang) * 0.62));
  var up: vec3f = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(vel.y) < 0.9);
  var right: vec3f = normalize(cross(up, vel));
  var fwd: vec3f = cross(vel, right);

  var lenStretch: f32 = a.aMeta.x * (0.85 + 1.15 * cycle + 0.45 * params.uOverdrive + 0.65 * params.uCollapse + 0.60 * params.uIntroRift);
  var local: vec3f = right * a.position.x + vel * (a.position.y * lenStretch) + fwd * a.position.z;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(center + local, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var vis: f32 = max(params.uIgniteArc, max(params.uIntroRift * 0.95, params.uCollapse * 0.85));
  if (vis < 0.01) { discard; }
  // Bright head at inData.vUv.y -> 1 (inward), smoothing tapering tail at inData.vUv.y -> 0
  var head: f32 = smoothstep(0.55, 0.96, inData.vUv.y) * (1.0 - smoothstep(0.95, 1.0, inData.vUv.y));
  var tail: f32 = smoothstep(0.0, 0.82, inData.vUv.y) * (1.0 - smoothstep(0.88, 1.0, inData.vUv.y));
  var idx: i32 = i32(floor(inData.vColIdx + 0.5));
  var c: vec3f = params.uColCyan;
  if (idx == 1) { c = params.uColMagenta; }
  else if (idx == 2) { c = params.uColLime; }
  else if (idx == 3) { c = params.uColGold; }
  else if (idx == 4) { c = params.uColOrange; }
  else if (idx == 5) { c = params.uColViolet; }
  var col: vec3f = mix(c, vec3f(1.0, 0.98, 0.90), head * 0.78);
  var alpha: f32 = (tail * 0.78 + head * 0.65) * inData.vFade * (0.72 + 0.42 * params.uOverdrive + 0.35 * params.uCollapse) * vis * (1.0 - smoothstep(0.86, 1.0, params.uCollapse));
  if (alpha < 0.012) { discard; }
  return  vec4f(col * 1.08, clamp(alpha, 0.0, 0.95));
}
`,
  },
  InstantWhiteHotFlash: {
    attributes: ["position"],
    uniforms: [
      "uFlashT",
      "uFlashStrength",
      "uTiltRad",
      "uFlareIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uFlashT: f32,
  @align(16) uFlashStrength: f32,
  @align(16) uTiltRad: f32,
  @align(16) uFlareIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uFlashT < 0.0 || params.uFlashT >= 1.0 || params.uFlashStrength < 0.005) { discard; }
  var t: f32 = clamp(params.uFlashT, 0.0, 1.0);
  var r: f32 = length(inData.vLocal);
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x);

  // Rotate aligned to black hole's diagonal tilt axis
  var ca: f32 = cos(params.uTiltRad); let sa = sin(params.uTiltRad);
  var rp: vec2f = vec2f(inData.vLocal.x * ca + inData.vLocal.y * sa, -inData.vLocal.x * sa + inData.vLocal.y * ca);

  // Soft radial boundary so quad edges are 100% invisible at any aspect ratio
  var quadEnv: f32 = 1.0 - smoothstep(5.4, 9.8, r);
  if (quadEnv < 0.004) { discard; }

  // Instant peak at t=0 (zero ramp!), smoothing cubic ease-out growth & punchy decay
  var easeOut: f32 = 1.0 - pow(1.0 - t, 2.3);
  var coreEnv: f32 = exp(-t * 8.8);
  var rayEnv: f32 = exp(-t * 4.9) * (1.0 - smoothstep(0.66, 1.0, t));
  var bloomEnv: f32 = exp(-t * 4.1) * (1.0 - smoothstep(0.74, 1.0, t));

  // Expanding white-hot core + soft Level-2 prismatic outer bloom
  var coreR: f32 = mix(1.72, 0.30, easeOut);
  var hotCore: f32 = exp(-(r * r) / max(coreR * coreR, 0.04)) * 2.15 * coreEnv;
  var outerBloom: f32 = exp(-r * mix(0.42, 0.68, t)) * 0.76 * bloomEnv * quadEnv;

  // Razor-sharp asymmetric starlight needle spikes with prismatic rainbow shoulders!
  var rayGrowth: f32 = mix(0.72, 1.50, easeOut);
  var aRel: f32 = ang - params.uTiltRad;
  var s1: f32 = pow(abs(cos(aRel * 4.0)), 38.0);
  var s2: f32 = pow(abs(cos(aRel * 7.0 + 0.65)), 48.0) * 0.88;
  var s3: f32 = pow(abs(cos(aRel * 11.0 - 0.90)), 58.0) * 0.72;
  var s4: f32 = pow(abs(cos(aRel * 15.0 + 0.32)), 64.0) * 0.52;
  var rayMask: f32 = s1 * exp(-r / (6.8 * rayGrowth))
                + s2 * exp(-r / (5.2 * rayGrowth))
                + s3 * exp(-r / (3.9 * rayGrowth))
                + s4 * exp(-r / (3.1 * rayGrowth));
  var rays: f32 = rayMask * smoothstep(0.16, 0.72, r) * 2.05 * rayEnv * quadEnv;

  // Crisp anamorphic cosmic cross-spears (diagonal disk slash + polar flare)
  var spearH: f32 = exp(-abs(rp.y) * mix(10.5, 38.0, t)) * exp(-abs(rp.x) / (7.8 * rayGrowth)) * 1.95 * rayEnv * quadEnv;
  var spearV: f32 = exp(-abs(rp.x) * mix(12.0, 42.0, t)) * exp(-abs(rp.y) / (6.5 * rayGrowth)) * 1.50 * rayEnv * quadEnv;

  var whiteHot: vec3f = vec3f(1.0, 0.99, 0.96);
  var rayPrism: vec3f = mix(params.uColCyan, params.uColMagenta, 0.5 + 0.5 * sin(aRel * 3.0 + 0.8));
  rayPrism = mix(rayPrism, params.uColGold, 0.35 * (0.5 + 0.5 * cos(aRel * 5.0)));
  var col: vec3f = whiteHot * (hotCore + (spearH + spearV) * 0.92 + rays * 0.82);
  col += mix(params.uColGold, mix(params.uColMagenta, params.uColCyan, 0.5 + 0.5 * sin(aRel * 2.0)), smoothstep(1.0, 4.8, r)) * outerBloom * 1.05;
  col += rayPrism * rays * smoothstep(0.8, 4.2, r) * 0.95;
  col += params.uColCyan * exp(-abs(rp.y) * mix(6.5, 24.0, t)) * exp(-abs(rp.x - 1.8 * rayGrowth) * 0.45) * 1.45 * rayEnv * quadEnv;
  col += params.uColMagenta * exp(-abs(rp.y) * mix(6.5, 24.0, t)) * exp(-abs(rp.x + 1.8 * rayGrowth) * 0.45) * 1.45 * rayEnv * quadEnv;

  var alpha: f32 = clamp((hotCore + outerBloom + rays + spearH + spearV) * params.uFlashStrength * clamp(params.uFlareIntensity * 0.92, 0.0, 2.0), 0.0, 1.0);
  if (alpha < 0.01) { discard; }
  return  vec4f(col * params.uFlashStrength * mix(0.55, 1.45, clamp((params.uFlareIntensity / 1.2) * 0.5, 0.0, 1.0)), alpha);
}
`,
  },
  RotatingBrokenArcs: {
    attributes: ["position", "uv", "aMeta"],
    uniforms: [
      "uArcT",
      "uArcExpand",
      "uArcIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
      "uColLime",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uArcT: f32,
  @align(16) uArcExpand: f32,
  @align(16) uArcIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColLime: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aMeta: vec4f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vLocalT: f32,
  @location(2) vPal: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vPal = a.aMeta.w;
  var lt: f32 = clamp((params.uArcT - a.aMeta.z) / max(1.0 - a.aMeta.z, 0.1), 0.0, 1.0);
  out.vLocalT = lt;
  // Smooth cubic ease-out burst: explosive launch velocity + silky continuous deceleration!
  var easeOut: f32 = 1.0 - pow(1.0 - lt, 2.6);
  var spin: f32 = easeOut * a.aMeta.x * (1.0 + 0.38 * max(params.uArcExpand - 1.0, 0.0));
  var cs: f32 = cos(spin); let sn = sin(spin);
  var expand: f32 = mix(0.46, a.aMeta.y * params.uArcExpand, easeOut);
  var p: vec3f = a.position * expand;
  { let pair = mat2x2f(cs, -sn, sn, cs) * p.xy; p.x = pair.x; p.y = pair.y; }
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(p, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uArcT < 0.0 || params.uArcT >= 1.0 || params.uArcIntensity < 0.01 || inData.vLocalT <= 0.001 || inData.vLocalT >= 0.99) { discard; }
  // Trailing tail visibly shortens & erodes forward toward the leading edge (u -> 1)
  var tailCut: f32 = smoothstep(0.14, 0.95, inData.vLocalT) * 0.92;
  if (inData.vUv.x < tailCut) { discard; }
  var tailMask: f32 = smoothstep(tailCut, min(tailCut + 0.20, 0.99), inData.vUv.x);
  var headMask: f32 = 1.0 - smoothstep(0.88, 1.0, inData.vUv.x);
  var n: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 3.0 - inData.vLocalT * 2.2), inData.vUv.y * 1.4)).g;
  var ridge: f32 = textureSample(image, bilinear, vec2f(fract(inData.vUv.x * 4.0 - inData.vLocalT * 2.8), inData.vUv.y)).a;

  // Asymmetric razor-sharp anime slash profile (blazing leading edge + fibrous trailing plasma)
  var bladeCore: f32 = exp(-square((inData.vUv.y - 0.32) / 0.14));
  var bladeTrail: f32 = smoothstep(0.05, 0.32, inData.vUv.y) * (1.0 - smoothstep(0.32, 0.98, inData.vUv.y)) * (0.28 + 0.85 * ridge);
  var erode: f32 = smoothstep(0.15 + inData.vLocalT * 0.55, 0.68 + inData.vLocalT * 0.25, n * 0.55 + ridge * 0.65);

  var base: vec3f = params.uColCyan;
  if (inData.vPal > 2.5) { base = params.uColLime; }
  else if (inData.vPal > 1.5) { base = params.uColGold; }
  else if (inData.vPal > 0.5) { base = params.uColMagenta; }

  var headHot: f32 = smoothstep(0.58, 0.96, inData.vUv.x);
  var col: vec3f = mix(base * 1.25, vec3f(1.0, 0.99, 0.92), clamp(bladeCore * 0.82 + headHot * 0.55, 0.0, 0.95));

  var env: f32 = smoothstep(0.0, 0.025, inData.vLocalT) * (1.0 - smoothstep(0.55, 1.0, inData.vLocalT));
  var alpha: f32 = (bladeCore * 0.95 + bladeTrail * erode * 0.85) * tailMask * headMask * env * params.uArcIntensity;
  if (alpha < 0.015) { discard; }
  return  vec4f(col * 1.42, clamp(alpha, 0.0, 0.98));
}
`,
  },
  RainbowPrismFan: {
    attributes: ["position"],
    uniforms: [
      "uTime",
      "uIgniteArc",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uTiltRad",
      "uFlareIntensity",
      "uColGold",
      "uColCyan",
      "uColMagenta",
      "uColLime",
      "uColViolet",
      "uColOrange",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uIgniteArc: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uTiltRad: f32,
  @align(16) uFlareIntensity: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColViolet: vec3f,
  @align(16) uColOrange: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIgniteArc < 0.02) { discard; }
  var r: f32 = length(inData.vLocal);
  var ang: f32 = atan2(inData.vLocal.y, inData.vLocal.x) - params.uTiltRad;

  // Silky organic prismatic optical diffraction rays (zero cogwheel sawtooth!)
  var fan1: f32 = exp(-pow(sin((ang - 0.12) * 0.5), 2.0) * 6.5);
  var fan2: f32 = exp(-pow(sin((ang - 3.26) * 0.5), 2.0) * 6.5);
  var fans: f32 = fan1 + fan2 * 0.92;
  var rayA: f32 = pow(0.5 + 0.5 * sin(ang * 13.0 + params.uTime * 1.1), 2.2);
  var rayB: f32 = pow(0.5 + 0.5 * sin(ang * 23.0 - params.uTime * 1.7 + 1.4), 2.6);
  var rayC: f32 = pow(0.5 + 0.5 * cos(ang * 7.0 + params.uTime * 0.6), 1.6);
  var fineRays: f32 = 0.18 + 0.52 * rayA + 0.42 * rayB;
  var rMax: f32 = 3.45 + 1.65 * rayC + 0.75 * rayA;
  var radialEnv: f32 = smoothstep(1.60, 2.35, r) * (1.0 - smoothstep(2.45, rMax, r));

  var spec: f32 = fract(ang * 0.65 + (r - 1.55) * 0.10 + params.uTime * 0.18);
  var rainbow: vec3f = mix(params.uColOrange, params.uColGold, smoothstep(0.0, 0.18, spec));
  rainbow = mix(rainbow, params.uColLime, smoothstep(0.18, 0.36, spec));
  rainbow = mix(rainbow, params.uColCyan, smoothstep(0.36, 0.58, spec));
  rainbow = mix(rainbow, params.uColViolet, smoothstep(0.58, 0.78, spec));
  rainbow = mix(rainbow, params.uColMagenta, smoothstep(0.78, 1.0, spec));

  var alpha: f32 = fans * fineRays * radialEnv * 0.36 * clamp(params.uFlareIntensity * 0.85, 0.0, 2.0)
              * (1.0 + 0.65 * params.uOverdrive + 0.50 * params.uPulse) * params.uIgniteArc * (1.0 - smoothstep(0.72, 0.99, params.uCollapse));
  if (alpha < 0.008) { discard; }
  return  vec4f(rainbow * 1.15, clamp(alpha, 0.0, 0.88));
}
`,
  },
  JewelStarFlares: {
    attributes: ["position", "uv", "aFlare", "aMeta"],
    uniforms: [
      "uTime",
      "uPhaseTime",
      "uOverdrive",
      "uCollapse",
      "uPulse",
      "uIgniteDisk",
      "uFlareIntensity",
      "uColCyan",
      "uColMagenta",
      "uColGold",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uPhaseTime: f32,
  @align(16) uOverdrive: f32,
  @align(16) uCollapse: f32,
  @align(16) uPulse: f32,
  @align(16) uIgniteDisk: f32,
  @align(16) uFlareIntensity: f32,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColGold: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aFlare: vec4f,
  @location(3) aMeta: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vTwinkle: f32,
  @location(2) vRot: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  var fAng: f32 = -params.uPhaseTime * (0.14 + 0.20 * fract(a.aMeta.x * 1.7));
  var fc: f32 = cos(fAng); let fs = sin(fAng);
  var fPos: vec3f = a.aFlare.xyz * (1.0 - 0.52 * params.uCollapse);
  { let pair = mat2x2f(fc, -fs, fs, fc) * fPos.xy; fPos.x = pair.x; fPos.y = pair.y; }
  fPos.z += sin(params.uTime * 2.4 + a.aMeta.x) * 0.28;

  out.vRot = a.aMeta.y + sin(params.uTime * 2.6 + a.aMeta.x) * 0.18;
  out.vTwinkle = 0.64 + 0.46 * sin(params.uTime * 6.5 + a.aMeta.x);
  var mvCenter: vec4f = params.modelViewMatrix * vec4f(fPos, 1.0);
  var modelScale: f32 = max(length(params.modelMatrix[0].xyz), 0.0001);
  var sc: f32 = a.aFlare.w * (1.0 + 0.55 * params.uOverdrive + 0.35 * params.uPulse) * (0.86 + 0.22 * sin(params.uTime * 4.8 + a.aMeta.x)) * modelScale;
  var mvFO: vec3f = (params.modelViewMatrix * vec4f(0.0, 0.0, 0.0, 1.0)).xyz;
  out.vTwinkle *= smoothstep(1.18, 1.52, length(mvCenter.xy - mvFO.xy) / modelScale);
  { let pair = mvCenter.xy + (a.position.xy * sc); mvCenter.x = pair.x; mvCenter.y = pair.y; }
  out.clip = params.projectionMatrix * mvCenter;
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  var p: vec2f = (inData.vUv - vec2f(0.5)) * 2.0;
  var c: f32 = cos(inData.vRot); let s = sin(inData.vRot);
  var rp: vec2f = mat2x2f(c, -s, s, c) * p;
  var d: f32 = length(p);
  if (d > 1.0) { discard; }

  var edgeEnv: f32 = 1.0 - smoothstep(0.62, 0.96, d);
  var spikeH: f32 = exp(-abs(rp.y) * 40.0) * exp(-abs(rp.x) * 1.45) * edgeEnv;
  var spikeV: f32 = exp(-abs(rp.x) * 38.0) * exp(-abs(rp.y) * 2.85) * edgeEnv;
  var diag1: f32 = exp(-abs(rp.x + rp.y) * 34.0) * exp(-abs(rp.x - rp.y) * 5.2) * 0.48 * edgeEnv;
  var diag2: f32 = exp(-abs(rp.x - rp.y) * 34.0) * exp(-abs(rp.x + rp.y) * 5.2) * 0.48 * edgeEnv;
  var core: f32 = exp(-d * d * 38.0) * 1.05;

  var col: vec3f = vec3f(1.0, 0.99, 0.95) * (core + (spikeH + spikeV) * 0.78);
  col += params.uColCyan * exp(-abs(rp.y) * 24.0) * exp(-abs(rp.x - 0.28) * 3.0) * 1.08 * edgeEnv;
  col += params.uColMagenta * exp(-abs(rp.y) * 24.0) * exp(-abs(rp.x + 0.28) * 3.0) * 1.08 * edgeEnv;
  col += params.uColGold * (diag1 + diag2) * 0.95;

  var mask: f32 = clamp(core + spikeH + spikeV + diag1 + diag2, 0.0, 1.0);
  var alpha: f32 = mask * inData.vTwinkle * clamp(params.uFlareIntensity * 0.90, 0.0, 2.0)
              * (0.95 + 0.50 * params.uOverdrive) * params.uIgniteDisk * (1.0 - smoothstep(0.80, 1.0, params.uCollapse));
  if (alpha < 0.012) { discard; }
  return  vec4f(col * min(alpha, 1.3), clamp(alpha, 0.0, 0.98));
}
`,
  },
  SingularityRiftAndNova: {
    attributes: ["position"],
    uniforms: [
      "uTime",
      "uIntroRift",
      "uPinch",
      "uIntroBurst",
      "uCollapse",
      "uFinale",
      "uFinaleIntensity",
      "uTiltRad",
      "uColGold",
      "uColCyan",
      "uColMagenta",
      "uColLime",
      "uColViolet",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uIntroRift: f32,
  @align(16) uPinch: f32,
  @align(16) uIntroBurst: f32,
  @align(16) uCollapse: f32,
  @align(16) uFinale: f32,
  @align(16) uFinaleIntensity: f32,
  @align(16) uTiltRad: f32,
  @align(16) uColGold: vec3f,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColViolet: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vLocal: vec2f,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vLocal = a.position.xy;
  out.clip = params.projectionMatrix * params.modelViewMatrix * vec4f(a.position, 1.0);
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (params.uIntroRift < 0.005 && params.uIntroBurst < 0.005 && params.uCollapse < 0.15 && params.uFinale < 0.005) { discard; }

  var p: vec2f = inData.vLocal;
  var r: f32 = length(p);
  var ang: f32 = atan2(p.y, p.x);
  var u: f32 = fract(ang / 6.2831853 + 0.5);

  var ca: f32 = cos(params.uTiltRad); let sa = sin(params.uTiltRad);
  var rp: vec2f = vec2f(p.x * ca + p.y * sa, -p.x * sa + p.y * ca);

  var logR: f32 = log(max(r, 0.06));
  var spiralU: f32 = fract(u * 2.0 + logR * 0.48 - params.uTime * 0.65);
  var b1: f32 = textureSample(image, bilinear, vec2f(fract(u * 3.0 - params.uTime * 0.65), fract(r * 0.22))).r;
  var b2: f32 = textureSample(image, bilinear, vec2f(spiralU, fract(r * 0.34))).g;
  var ridge: f32 = textureSample(image, bilinear, vec2f(fract(u * 4.0 + logR * 0.58 - params.uTime * 0.85), fract(r * 0.26))).a;
  var dryArc: f32 = smoothstep(0.20, 0.72, b1 * 0.48 + b2 * 0.56);

  var col: vec3f = vec3f(0.0);
  var totalA: f32 = 0.0;

  // Act 1A: Dimensional Rift Tear + Violent Inward Suction + 0.12s Vacuum Compression Pinch!
  if (params.uIntroRift > 0.005) {
    var env: f32 = smoothstep(0.0, 0.10, params.uIntroRift) * (1.0 - smoothstep(0.96, 1.0, params.uIntroRift));
    var compress: f32 = mix(1.0, 0.22, params.uPinch);
    var riftLen: f32 = mix(0.65, 6.2, smoothstep(0.04, 0.72, params.uIntroRift)) * compress;
    var riftMain: f32 = exp(-abs(rp.y) * mix(22.0, 42.0, params.uPinch)) * exp(-abs(rp.x) / max(riftLen, 0.15));
    var riftCross: f32 = exp(-abs(rp.x) * mix(24.0, 42.0, params.uPinch)) * exp(-abs(rp.y) / (riftLen * 0.42)) * 0.65;
    // Blinding compressed singularity speck during vacuum hit-stop!
    var pinpoint: f32 = exp(-r * r * mix(14.0, 1.8, params.uIntroRift)) * (1.25 + 1.15 * params.uPinch);

    var inR: f32 = mix(7.2, 0.18, pow(params.uIntroRift, 1.35));
    var inRing: f32 = exp(-square((r - inR) / 0.22)) * (0.28 + 0.95 * dryArc);
    var spiralStreams: f32 = smoothstep(0.45, 0.85, ridge) * pow(0.5 + 0.5 * sin((ang + logR * 2.8) * 6.0 - params.uTime * 8.5), 2.2);
    var streamEnv: f32 = smoothstep(inR + 3.0, inR * 0.55, r) * smoothstep(0.14, 0.85, r) * (1.0 - 0.65 * params.uPinch);

    var riftCol: vec3f = mix(params.uColGold, vec3f(1.0, 0.99, 0.92), smoothstep(0.0, 0.45, riftMain + pinpoint));
    riftCol += params.uColCyan * exp(-abs(rp.y) * 16.0) * exp(-abs(rp.x - 1.4 * compress) * 0.55) * 0.95;
    riftCol += params.uColMagenta * exp(-abs(rp.y) * 16.0) * exp(-abs(rp.x + 1.4 * compress) * 0.55) * 0.95;

    var swirlCol: vec3f = mix(params.uColCyan, params.uColMagenta, 0.5 + 0.5 * sin(ang * 2.0 + logR * 3.0 - params.uTime * 5.5));
    swirlCol = mix(swirlCol, params.uColGold, 0.35 * smoothstep(0.55, 0.90, b2));

    col += riftCol * (riftMain + riftCross + pinpoint) * env * 1.25;
    col += swirlCol * (inRing * 1.05 + spiralStreams * streamEnv * 0.95) * env;
    totalA += (riftMain + riftCross + pinpoint + inRing + spiralStreams * streamEnv * 0.78) * env;
  }

  // Act 1B: Sweeping Relativistic Rupture Shockwave
  if (params.uIntroBurst > 0.005) {
    var tB: f32 = clamp(params.uIntroBurst, 0.0, 1.0);
    var fadeB: f32 = (1.0 - smoothstep(0.48, 1.0, tB));
    var burstR: f32 = mix(1.20, 8.6, pow(tB, 0.62)) + (b1 - 0.5) * 0.48;
    var dB: f32 = r - burstR;
    var sweepArc: f32 = smoothstep(0.16, 0.68, b1 * 0.48 + ridge * 0.62);
    var shock: f32 = exp(-square(dB / select(0.56, 0.10, dB > 0.0))) * sweepArc * smoothstep(1.18, 1.40, r);

    var specB: f32 = fract(u * 2.0 + tB * 0.6);
    var burstCol: vec3f = mix(params.uColGold * 1.18, params.uColCyan * 1.20, smoothstep(0.0, 0.42, specB));
    burstCol = mix(burstCol, params.uColMagenta * 1.22, smoothstep(0.42, 0.80, specB));
    burstCol = mix(burstCol, params.uColLime * 1.10, smoothstep(0.80, 1.0, specB));

    col += burstCol * shock * fadeB * 1.45;
    totalA += shock * fadeB;
  }

  // Act 3: Accelerating Implosion Ring + Razor Diamond Singularity Pinch right into detonation
  if (params.uCollapse > 0.14 && params.uFinale < 0.015) {
    var cEnv: f32 = smoothstep(0.14, 0.82, params.uCollapse) * (1.0 - smoothstep(0.0, 0.015, params.uFinale));
    var inR: f32 = mix(3.9, 0.14, params.uCollapse);
    var inRing: f32 = exp(-square((r - inR) / mix(0.46, 0.18, params.uCollapse))) * (0.52 + 0.58 * dryArc);
    // Razor-tight blinding diamond pinpoint (never a flat marshmallow circle!)
    var pinchCore: f32 = exp(-r * r * mix(6.5, 16.0, params.uPinch)) * (smoothstep(0.50, 1.0, params.uCollapse) * 1.45 + params.uPinch * 1.85);
    var pinchHalo: f32 = exp(-r * 1.85) * (smoothstep(0.55, 1.0, params.uCollapse) * 0.65 + params.uPinch * 0.85);
    var pinchBladeH: f32 = exp(-abs(rp.y) * 26.0) * exp(-abs(rp.x) / (1.8 + 3.4 * params.uPinch)) * params.uPinch;
    var pinchBladeV: f32 = exp(-abs(rp.x) * 28.0) * exp(-abs(rp.y) / (1.2 + 2.4 * params.uPinch)) * params.uPinch;
    var hawkingCol: vec3f = mix(params.uColGold, mix(params.uColCyan, params.uColMagenta, 0.5 + 0.5 * sin(ang * 3.0 + params.uTime * 8.0)), 0.55);
    col += hawkingCol * (inRing * cEnv * 1.40 + pinchHalo * 1.35)
         + vec3f(1.0, 0.99, 0.94) * (pinchCore + (pinchBladeH + pinchBladeV) * 1.45)
         + params.uColCyan * exp(-abs(rp.y) * 14.0) * exp(-abs(rp.x - 1.2) * 0.6) * params.uPinch * 1.10
         + params.uColMagenta * exp(-abs(rp.y) * 14.0) * exp(-abs(rp.x + 1.2) * 0.6) * params.uPinch * 1.10;
    totalA += inRing * cEnv * 0.92 + pinchCore + pinchHalo * 0.72 + (pinchBladeH + pinchBladeV) * 0.90;
  }

  // Act 4: Dual Staggered Supernova Shockwaves + Radial Blast Speedlines (smoothing cubic ease-out, spotless by 9.95s)
  if (params.uFinale > 0.002 && params.uFinale < 0.96 && params.uFinaleIntensity > 0.005) {
    var finScale: f32 = clamp(params.uFinaleIntensity, 0.0, 2.0);
    var quadEnv: f32 = 1.0 - smoothstep(8.4, 11.2, r);
    var organicWobble1: f32 = sin(ang * 5.0 + params.uFinale * 4.0) * 0.14 + cos(ang * 9.0 - params.uFinale * 3.0) * 0.07;
    var organicWobble2: f32 = cos(ang * 6.0 - params.uFinale * 5.0) * 0.12 + sin(ang * 10.0 + params.uFinale * 2.5) * 0.06;

    // Primary blazing white-gold -> rainbow supernova shockwave (alias-free smoothing crest!)
    var t1: f32 = clamp(params.uFinale / 0.72, 0.0, 1.0);
    var e1: f32 = 1.0 - pow(1.0 - t1, 2.6);
    var fade1: f32 = (1.0 - smoothstep(0.46, 0.98, t1)) * quadEnv * finScale;
    var r1: f32 = mix(0.35, 10.2, e1) + organicWobble1;
    var d1: f32 = r - r1;
    var wave1: f32 = exp(-square(d1 / select(0.84, 0.20, d1 > 0.0))) * (0.48 + 0.78 * dryArc);
    var crest1: f32 = exp(-square(d1 / 0.14)) * 1.15;

    var spec1: f32 = fract(u * 2.0 + r * 0.12 - t1 * 0.85);
    var col1: vec3f = mix(params.uColGold * 1.25, params.uColCyan * 1.28, smoothstep(0.0, 0.34, spec1));
    col1 = mix(col1, params.uColMagenta * 1.28, smoothstep(0.34, 0.68, spec1));
    col1 = mix(col1, params.uColLime * 1.18, smoothstep(0.68, 1.0, spec1));
    col1 = mix(col1, vec3f(1.0, 0.99, 0.94), clamp(crest1 * 0.78, 0.0, 0.92));

    col += col1 * (wave1 * 1.55 + crest1 * 0.85) * fade1;
    totalA += (wave1 + crest1 * 0.65) * fade1;

    // Secondary harmonic aftershock ring (0.085s behind primary for double-punch anime weight!)
    if (params.uFinale > 0.065) {
      var t2: f32 = clamp((params.uFinale - 0.065) / 0.78, 0.0, 1.0);
      var e2: f32 = 1.0 - pow(1.0 - t2, 2.4);
      var fade2: f32 = smoothstep(0.0, 0.05, t2) * (1.0 - smoothstep(0.44, 0.96, t2)) * quadEnv * finScale;
      var r2: f32 = mix(0.24, 8.6, e2) + organicWobble2;
      var d2: f32 = r - r2;
      var wave2: f32 = exp(-square(d2 / select(0.66, 0.17, d2 > 0.0))) * (0.44 + 0.72 * ridge);
      var col2: vec3f = mix(params.uColViolet * 1.25, params.uColCyan * 1.25, 0.5 + 0.5 * sin(ang * 3.0 - t2 * 5.0));
      col2 = mix(col2, params.uColGold * 1.22, smoothstep(0.55, 0.92, ridge));
      col += col2 * wave2 * fade2 * 1.38;
      totalA += wave2 * fade2 * 0.85;
    }

    // Blazing 360-degree radial impact burst rays at initial detonation (0..0.44s)
    if (params.uFinale < 0.38) {
      var tR: f32 = clamp(params.uFinale / 0.38, 0.0, 1.0);
      var eR: f32 = 1.0 - pow(1.0 - tR, 2.4);
      var raySpan: f32 = mix(1.4, 9.6, eR);
      var rayInner: f32 = mix(0.15, 3.8, tR);
      var rayRadEnv: f32 = smoothstep(rayInner, rayInner + 1.4, r) * (1.0 - smoothstep(raySpan * 0.55, raySpan, r)) * quadEnv;
      var burstPattern: f32 = pow(0.5 + 0.5 * sin(ang * 24.0 + 0.7), 6.0) * 0.75
                         + pow(0.5 + 0.5 * sin(ang * 37.0 - 1.3), 8.0) * 0.65;
      var rayFade: f32 = (1.0 - smoothstep(0.18, 1.0, tR)) * finScale;
      var rayCol: vec3f = mix(vec3f(1.0, 0.99, 0.92), mix(params.uColCyan, params.uColMagenta, 0.5 + 0.5 * sin(ang * 4.0)), smoothstep(1.5, 6.5, r));
      var rayVal: f32 = burstPattern * rayRadEnv * rayFade * 1.45;
      col += rayCol * rayVal;
      totalA += rayVal * 0.78;
    }

    // Smooth central white-hot afterglow dissolving cleanly
    var tailStar: f32 = exp(-r * r * mix(1.4, 12.0, clamp(params.uFinale / 0.45, 0.0, 1.0)))
                   * (1.0 - smoothstep(0.04, 0.42, params.uFinale)) * 1.15 * finScale;
    col += vec3f(1.0, 0.98, 0.92) * tailStar;
    totalA += tailStar;
  }

  if (totalA < 0.01) { discard; }
  return  vec4f(min(col, vec3f(2.2)), clamp(totalA, 0.0, 0.98));
}
`,
  },
  SupernovaStardust: {
    attributes: ["position", "uv", "aDir", "aMeta", "aKind"],
    uniforms: [
      "uTime",
      "uFinale",
      "uFinaleIntensity",
      "uColCyan",
      "uColMagenta",
      "uColGold",
      "uColLime",
      "uColViolet",
      "uColOrange",
    ],
    code: `
struct Params {
  projectionMatrix: mat4x4f, viewMatrix: mat4x4f, modelMatrix: mat4x4f,
  modelViewMatrix: mat4x4f, normalMatrix: mat3x3f, cameraPosition: vec3f,
  @align(16) uTime: f32,
  @align(16) uFinale: f32,
  @align(16) uFinaleIntensity: f32,
  @align(16) uColCyan: vec3f,
  @align(16) uColMagenta: vec3f,
  @align(16) uColGold: vec3f,
  @align(16) uColLime: vec3f,
  @align(16) uColViolet: vec3f,
  @align(16) uColOrange: vec3f,
}
struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) aDir: vec4f,
  @location(3) aMeta: vec4f,
  @location(4) aKind: f32,
}
struct Interpolants {
  @builtin(position) clip: vec4f,
  @location(0) vUv: vec2f,
  @location(1) vAlpha: f32,
  @location(2) vPal: f32,
  @location(3) vKind: f32,
}
@vertex fn vertex(a:Vertex) -> Interpolants {
  var out: Interpolants;
  out.vUv = a.uv;
  out.vPal = a.aMeta.y;
  out.vKind = a.aKind;
  var lt: f32 = clamp(params.uFinale / max(a.aMeta.w, 0.2), 0.0, 1.0);
  var modelScale: f32 = max(length(params.modelMatrix[0].xyz), 0.0001);

  if (a.aKind > 0.5) {
    // High-velocity radial blast lances with smoothing exponential cosmic drag (zero stall!)
    var dragCurve: f32 = (1.0 - exp(-4.2 * lt)) / 0.985004;
    var dist: f32 = a.aDir.w * dragCurve;
    var center: vec3f = a.aDir.xyz * dist;
    var speedFactor: f32 = exp(-3.2 * lt);
    out.vAlpha = smoothstep(0.0, 0.03, lt) * (1.0 - smoothstep(0.42, 0.96, lt));

    var mvCenter: vec4f = params.modelViewMatrix * vec4f(center, 1.0);
    var mvDir: vec3f = (params.modelViewMatrix * vec4f(a.aDir.xyz, 0.0)).xyz;
    var xyLen: f32 = length(mvDir.xy);
    var rad2D: vec2f = select(vec2f(1.0, 0.0), (mvDir.xy / xyLen), xyLen > 0.001);
    var perp2D: vec2f = vec2f(-rad2D.y, rad2D.x);
    var foreshorten: f32 = clamp(xyLen, 0.25, 1.0);

    var lenSc: f32 = a.aMeta.x * (1.2 + 5.2 * speedFactor * foreshorten) * mix(1.0, 0.32, lt) * modelScale;
    var widSc: f32 = a.aMeta.x * (0.28 + 0.16 * speedFactor) * mix(1.0, 0.45, lt) * modelScale;
    { let pair = mvCenter.xy + (rad2D * (a.position.x * lenSc) + perp2D * (a.position.y * widSc)); mvCenter.x = pair.x; mvCenter.y = pair.y; }
    out.clip = params.projectionMatrix * mvCenter;
  } else {
    // Twinkling 3D diamond stardust embers with silky cubic ease-out deceleration
    var easeOut: f32 = 1.0 - pow(1.0 - lt, 2.4);
    var dist: f32 = a.aDir.w * easeOut;
    var center: vec3f = a.aDir.xyz * dist;
    var drift: f32 = 0.48 * (1.0 - pow(1.0 - lt, 1.8));
    { let pair = center.xy + (vec2f(-a.aDir.y, a.aDir.x) * drift); center.x = pair.x; center.y = pair.y; }

    var twinkle: f32 = 0.58 + 0.42 * sin(params.uTime * 12.0 + a.aMeta.z);
    out.vAlpha = smoothstep(0.0, 0.05, lt) * (1.0 - smoothstep(0.48, 0.96, lt)) * twinkle;

    var mvCenter: vec4f = params.modelViewMatrix * vec4f(center, 1.0);
    var sc: f32 = a.aMeta.x * mix(1.25, 0.34, lt) * modelScale;
    { let pair = mvCenter.xy + (a.position.xy * sc); mvCenter.x = pair.x; mvCenter.y = pair.y; }
    out.clip = params.projectionMatrix * mvCenter;
  }
  out.clip.z = 0.5 * (out.clip.z + out.clip.w);
  return out;
}
@fragment fn fragment(inData: Interpolants) -> @location(0) vec4f {
  if (inData.vAlpha < 0.015 || params.uFinaleIntensity < 0.005) { discard; }
  var finScale: f32 = clamp(params.uFinaleIntensity, 0.0, 2.0);
  var finLum: f32 = mix(0.65, 1.35, clamp(finScale * 0.5, 0.0, 1.0));
  var idx: i32 = i32(floor(inData.vPal + 0.5));
  var c: vec3f = params.uColCyan;
  if (idx == 1) { c = params.uColMagenta; }
  else if (idx == 2) { c = params.uColGold; }
  else if (idx == 3) { c = params.uColLime; }
  else if (idx == 4) { c = params.uColViolet; }
  else if (idx == 5) { c = params.uColOrange; }

  if (inData.vKind > 0.5) {
    var across: f32 = abs(inData.vUv.y - 0.5) * 2.0;
    var spine: f32 = exp(-across * across * 16.0);
    var glow: f32 = exp(-across * across * 3.8) * 0.65;
    var along: f32 = smoothstep(0.0, 0.72, inData.vUv.x) * (1.0 - smoothstep(0.84, 1.0, inData.vUv.x));
    var headHot: f32 = smoothstep(0.58, 0.92, inData.vUv.x) * exp(-across * across * 10.0);
    var col: vec3f = mix(c * 1.35, vec3f(1.0, 0.99, 0.93) * 1.65, clamp(headHot * 0.92 + spine * 0.45, 0.0, 1.0));
    var alpha: f32 = clamp((spine + glow) * along * inData.vAlpha * finScale, 0.0, 0.98);
    if (alpha < 0.012) { discard; }
    return  vec4f(col * finLum, alpha);

  }

  var p: vec2f = (inData.vUv - vec2f(0.5)) * 2.0;
  var d: f32 = length(p);
  if (d > 1.0) { discard; }

  var core: f32 = exp(-d * d * 18.0);
  var crossSpark: f32 = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 2.4) + exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 2.4);
  var softBokeh: f32 = exp(-d * d * 3.8) * 0.45;

  var col: vec3f = vec3f(1.0, 0.99, 0.95) * (core + crossSpark * 0.55) + c * (softBokeh + crossSpark * 0.55);
  var alpha: f32 = clamp((core + crossSpark * 0.55 + softBokeh) * inData.vAlpha * finScale, 0.0, 0.96);
  if (alpha < 0.012) { discard; }
  return  vec4f(col * 1.28 * finLum, alpha);
}
`,
  },
};
