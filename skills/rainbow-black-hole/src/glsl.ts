// Adapted from Rainbow Black Hole, © 2026 00GameDevs (@00vchannel), MIT. See ../LICENSE.
export const programs = {
  Lens: {
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform vec2 uCenter;
uniform float uAspect;
uniform float uHorizonRadius;
uniform float uWarpRadius;
uniform float uTime;
uniform float uWarpStrength;
uniform float uChromaticStrength;
uniform float uOverdrive;
uniform float uIgnite;
uniform float uPinch;
uniform float uShockWave;
uniform float uShockRadius;
uniform vec3 uColorCyan;
uniform vec3 uColorMagenta;
uniform vec3 uColorGold;
varying vec2 vUv;

void main() {
  vec2 delta = vUv - uCenter;
  vec2 aspectDelta = vec2(delta.x * uAspect, delta.y);
  float dist = length(aspectDelta);
  float R = max(uHorizonRadius, 0.022);
  float wellMaxR = R * max(uWarpRadius, 1.25);
  float shockOuterR = max(wellMaxR, R * (uShockRadius + 1.15));

  bool hasWell = ((uIgnite > 0.001 && dist > R * 0.92) || (uPinch > 0.001 && dist > R * 0.16)) && dist < wellMaxR;
  bool hasShock = uShockWave > 0.002 && dist < shockOuterR && dist > R * 0.18;

  if (uWarpStrength <= 0.001 || (!hasWell && !hasShock)) {
    gl_FragColor = texture2D(tDiffuse, vUv);
    return;
  }

  vec2 dir = dist > 1e-5 ? (aspectDelta / dist) : vec2(1.0, 0.0);
  vec2 warpedAspect = aspectDelta;
  float dispMask = 0.0;
  float rimGlint = 0.0;

  // 1. Steady + Collapse Gravitational Well (Einstein radial bend + Kerr frame dragging)
  if (hasWell) {
    float innerEnv = smoothstep(R * 0.96, R * 1.28, dist);
    float outerEnv = 1.0 - smoothstep(R * 1.32, wellMaxR, dist);
    float localMask = innerEnv * outerEnv * outerEnv * uIgnite;
    float normR = clamp((dist - R) / max(wellMaxR - R, 0.01), 0.0, 1.0);

    float pull = uWarpStrength * (1.0 + 0.52 * uOverdrive) * 0.088 * pow(1.0 - normR, 1.55) * localMask;
    float swirlAng = uWarpStrength * (0.14 + 0.12 * uOverdrive) * pow(1.0 - normR, 1.75) * localMask;
    float cs = cos(swirlAng);
    float sn = sin(swirlAng);
    vec2 twisted = vec2(
      aspectDelta.x * cs - aspectDelta.y * sn,
      aspectDelta.x * sn + aspectDelta.y * cs
    );

    // Act 1A inward vacuum compression pinch
    float pinchEnv = smoothstep(R * 0.18, R * 0.95, dist) * (1.0 - smoothstep(R * 0.95, wellMaxR * 0.95, dist));
    float pinchPull = -uPinch * uWarpStrength * 0.075 * pinchEnv;

    warpedAspect = twisted + dir * (pull + pinchPull);
    dispMask = max(dispMask, localMask * (1.0 + 0.65 * uOverdrive) + pinchEnv * uPinch * 0.85);
  }

  // 2. Dynamic Expanding Relativistic Shockwave Ripple (Act 1B rupture, tidal pulses, Act 4 supernova)
  if (hasShock) {
    float sRad = R * uShockRadius;
    float bandW = max(R * 0.78, 0.052);
    float dShock = (dist - sRad) / bandW;
    float ring = exp(-dShock * dShock * 1.45) * uShockWave;
    float wavePush = ring * uWarpStrength * 0.048;
    warpedAspect += dir * wavePush;
    dispMask = max(dispMask, ring * 1.85);
    rimGlint = ring;
  }

  vec2 baseUv = uCenter + vec2(warpedAspect.x / uAspect, warpedAspect.y);
  float caMag = uChromaticStrength * 0.0052 * dispMask;
  vec2 caOff = vec2(dir.x / uAspect, dir.y) * caMag;

  float rCh = texture2D(tDiffuse, clamp(baseUv + caOff, 0.001, 0.999)).r;
  float gCh = texture2D(tDiffuse, clamp(baseUv, 0.001, 0.999)).g;
  float bCh = texture2D(tDiffuse, clamp(baseUv - caOff, 0.001, 0.999)).b;
  vec3 col = vec3(rCh, gCh, bCh);

  if (rimGlint > 0.004) {
    float angle = atan(aspectDelta.y, aspectDelta.x);
    vec3 prism = mix(uColorCyan, uColorMagenta, 0.5 + 0.5 * sin(angle * 3.0 + uTime * 5.2));
    prism = mix(prism, uColorGold, 0.32 * (0.5 + 0.5 * cos(angle * 5.0 - uTime * 3.8)));
    col += prism * rimGlint * 0.24 * uWarpStrength;
  }

  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  EventHorizonCore: {
    vertexShader: `
varying vec3 vViewNormal;
varying vec3 vViewPos;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: `
uniform float uOverdrive;
uniform vec3 uColViolet;
uniform vec3 uColGold;
varying vec3 vViewNormal;
varying vec3 vViewPos;
void main() {
  float ndv = clamp(dot(normalize(vViewNormal), normalize(vViewPos)), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 7.5);
  // Pitch-black center with razor gravitational horizon edge sheen
  vec3 edgeCol = mix(uColViolet * 0.25, uColGold * 0.55, smoothstep(0.55, 0.98, rim));
  gl_FragColor = vec4(edgeCol * rim * (0.35 + 0.55 * uOverdrive), 1.0);
}
`,
  },
  VoidAbsorptionAura: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uIgnite;
uniform float uCollapse;
uniform float uPulse;
uniform sampler2D uBrush;
uniform vec3 uColViolet;
varying vec2 vLocal;
void main() {
  float r = length(vLocal);
  if (r > 6.4 || uIgnite < 0.01) discard;
  float ang = atan(vLocal.y, vLocal.x);
  float u = fract(ang / 6.2831853 + 0.5);
  float logR = log(max(r, 0.4));
  float swirl = texture2D(uBrush, vec2(fract(u * 2.0 + logR * 0.45 - uTime * 0.42), fract(r * 0.14 + uTime * 0.25))).r;
  float outerR = (5.4 + 0.65 * swirl + 0.45 * uPulse) * (1.0 - 0.55 * uCollapse);
  float halo = (1.0 - smoothstep(1.36, outerR, r)) * smoothstep(1.05, 1.42, r);
  float tendril = smoothstep(0.28, 0.85, swirl) * (1.0 - smoothstep(2.2, outerR, r));
  float alpha = clamp((halo * 0.72 + tendril * 0.28) * uIgnite * (1.0 - smoothstep(0.75, 0.99, uCollapse)), 0.0, 0.82);
  if (alpha < 0.01) discard;
  vec3 voidCol = mix(vec3(0.010, 0.003, 0.028), uColViolet * 0.08, smoothstep(1.6, 4.4, r));
  gl_FragColor = vec4(voidCol, alpha);
}
`,
  },
  PhotonRingAndGlow: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uIgnite;
uniform float uOverdrive;
uniform float uPulse;
uniform float uFlareIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColMagenta;
uniform vec3 uColCyan;
varying vec2 vLocal;
void main() {
  float r = length(vLocal);
  if (r < 1.30 || r > 5.75 || uIgnite < 0.01) discard;
  float ang = atan(vLocal.y, vLocal.x);
  float u = fract(ang / 6.2831853 + 0.5);

  // Kerr Doppler relativistic beaming: brighter on approaching lower-left quadrant
  float doppler = 0.86 + 0.34 * cos(ang + 2.35);
  float shimmer = 0.88 + 0.16 * sin(ang * 3.0 + uTime * 7.2) + 0.10 * cos(ang * 7.0 - uTime * 11.4);
  float nSoft = texture2D(uBrush, vec2(fract(u * 2.0 - uTime * 0.45), clamp((r - 1.36) * 0.22, 0.0, 1.0))).b;

  float innerCut = smoothstep(1.315, 1.365, r);
  float outerCut = 1.0 - smoothstep(4.2, 5.72, r);
  float dr = max(r - 1.385, 0.0);

  // Tier 1: Razor incandescent white-hot event-horizon photon hairline
  float hairline = exp(-pow((r - 1.395) / 0.032, 2.0)) * 1.55 * shimmer;
  // Tier 2: Warm-gold inner molten corona
  float tightGlow = exp(-dr * 3.6) * (0.78 + 0.22 * nSoft) * innerCut;
  // Tier 3: Level-2 calibrated wide smooth outer prismatic bloom
  float midGlow = exp(-dr * 1.38) * 0.38 * innerCut;
  float wideGlow = exp(-dr * 0.62) * 0.165 * innerCut * outerCut;

  vec3 whiteHot = vec3(1.0, 0.97, 0.89);
  vec3 warmMid = mix(uColGold, uColOrange, smoothstep(0.08, 0.82, dr));
  vec3 prismOuter = mix(uColMagenta, uColCyan, 0.5 + 0.5 * sin(ang * 2.0 - uTime * 1.4 + dr * 0.65));
  prismOuter = mix(warmMid, prismOuter, smoothstep(0.40, 2.10, dr));

  vec3 col = whiteHot * hairline
           + mix(whiteHot, warmMid, 0.50) * tightGlow
           + prismOuter * (midGlow + wideGlow);

  float energy = doppler * (1.0 + 0.38 * uOverdrive + 0.42 * uPulse) * clamp(uFlareIntensity * 0.90, 0.0, 2.0) * uIgnite;
  float alpha = clamp((hairline + tightGlow + midGlow + wideGlow) * energy, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col * energy, alpha);
}
`,
  },
  HorizonProminences: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteHalo;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColMagenta;
uniform vec3 uColCyan;
varying vec2 vLocal;
void main() {
  if (uIgniteHalo < 0.01) discard;
  float r = length(vLocal);
  float ang = atan(vLocal.y, vLocal.x);
  float u = fract(ang / 6.2831853 + 0.5);
  float dr = r - 1.36;
  if (dr < 0.0) discard;

  float pt = uPhaseTime;
  float swirl = dr * 0.42;
  float n1 = texture2D(uBrush, vec2(fract(u * 3.0 - pt * 0.92 + swirl), clamp(dr * 0.72, 0.0, 1.0))).r;
  float ridge = texture2D(uBrush, vec2(fract(u * 5.0 + pt * 1.25 - swirl * 1.4), clamp(dr * 0.95 - pt * 0.4, 0.0, 1.0))).a;

  float reach = (0.48 + 0.52 * ridge + 0.28 * sin(ang * 4.0 + pt * 5.0) * 0.5)
              * (1.0 + 0.45 * uOverdrive + 0.35 * uPulse) * (1.0 - 0.62 * uCollapse);
  float t = clamp(dr / max(reach, 0.16), 0.0, 1.0);
  float tongue = smoothstep(0.32 + t * 0.48, 0.72 + t * 0.20, ridge * 0.68 + n1 * 0.52);
  float env = smoothstep(0.0, 0.08, dr) * (1.0 - smoothstep(0.55, 1.0, t));

  vec3 col = mix(vec3(1.0, 0.96, 0.78), uColGold * 1.15, smoothstep(0.05, 0.30, t));
  col = mix(col, uColOrange * 1.15, smoothstep(0.28, 0.58, t));
  col = mix(col, mix(uColMagenta, uColCyan, smoothstep(0.45, 0.92, ridge)), smoothstep(0.54, 0.92, t));

  float alpha = tongue * env * 0.88 * uIgniteHalo * (1.0 - smoothstep(0.84, 1.0, uCollapse));
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (1.05 + 0.45 * uOverdrive + 0.35 * uPulse + 0.30 * uCollapse), clamp(alpha, 0.0, 0.95));
}
`,
  },
  Primary3DAccretionDisk: {
    vertexShader: `
uniform float uTime;
uniform float uCollapse;
varying vec2 vUv;
varying float vFrontness;
void main() {
  vUv = uv;
  vec3 p = position;
  float shrink = 1.0 - 0.78 * uCollapse;
  p.xz *= shrink;
  p.y *= (1.0 - 0.55 * uCollapse);
  vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
  vec3 mvOrigin = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vFrontness = clamp((mvPos.z - mvOrigin.z) * 0.42, -1.0, 1.0);
  gl_Position = projectionMatrix * mvPos;
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteDisk;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uRibbonIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColMagenta;
uniform vec3 uColViolet;
uniform vec3 uColCyan;
uniform vec3 uColLime;
varying vec2 vUv;
varying float vFrontness;

void main() {
  if (uIgniteDisk < 0.01 || uCollapse > 0.995) discard;
  float v = vUv.y;
  float maxReach = mix(0.08, 1.0, smoothstep(0.0, 0.95, uIgniteDisk)) * (1.0 - 0.42 * uCollapse);
  if (v > maxReach) discard;

  // Monotonic integrated phase time: accelerates smoothly into collapse with zero jitter or reversal!
  float logV = log(v + 0.14);
  float pt = uPhaseTime;
  float inwardAdv = pt * 0.28;
  float sp1 = fract(vUv.x * 2.0 - logV * 0.62 - pt * 0.78);
  float sp2 = fract(vUv.x * 4.0 - logV * 1.05 - pt * 1.04);
  float sp3 = fract(vUv.x * 3.0 - logV * 0.82 - pt * 0.72);

  float f1 = texture2D(uBrush, vec2(sp1, fract(v * 1.25 + inwardAdv))).r;
  float f2 = texture2D(uBrush, vec2(sp2, fract(v * 1.95 + inwardAdv * 1.35))).g;
  float ridge = texture2D(uBrush, vec2(sp3, fract(v * 1.65 + inwardAdv * 1.1))).a;

  float arms = 0.56 + 0.44 * sin((vUv.x * 3.0 - logV * 0.85) * 6.2831853 - pt * 2.5);
  float plasmaField = f1 * 0.48 + f2 * 0.28 + ridge * 0.46;
  float cutout = smoothstep(0.20 + v * 0.38, 0.56 + v * 0.22, plasmaField);
  float innerCoreBand = smoothstep(0.02, 0.14, v) * (1.0 - smoothstep(0.14, 0.30, v));
  float innerFade = smoothstep(0.0, 0.18, v);
  float outerFade = 1.0 - smoothstep(maxReach * 0.44, maxReach, v);

  // Crisp temperature-ordered rainbow accretion spectrum
  vec3 whiteHot = vec3(1.0, 0.97, 0.85);
  vec3 col = mix(whiteHot, uColGold * 1.22, smoothstep(0.02, 0.16, v));
  col = mix(col, uColOrange * 1.18, smoothstep(0.14, 0.34, v));
  col = mix(col, uColMagenta * 1.18, smoothstep(0.32, 0.54, v));
  col = mix(col, uColViolet * 1.15, smoothstep(0.50, 0.72, v));
  col = mix(col, uColCyan * 1.24, smoothstep(0.66, 0.88, v));
  float limeTip = smoothstep(0.70, 0.96, v) * smoothstep(0.54, 0.84, ridge);
  col = mix(col, uColLime * 1.18, limeTip * 0.75);

  float hotVein = smoothstep(0.64, 0.86, ridge) * (1.0 - smoothstep(0.20, 0.72, v));
  col = mix(col, whiteHot, hotVein * 0.82);

  // Sculpted cosmic ink grooves for crisp anime material layering
  float inkSlit = smoothstep(0.70, 0.90, 1.0 - f2) * smoothstep(0.14, 0.32, v) * (1.0 - smoothstep(0.78, 0.96, v));
  col = mix(col, vec3(0.018, 0.006, 0.048), inkSlit * 0.88);

  float pulseWave = exp(-pow(fract(v - pt * 0.55) - 0.5, 2.0) * 18.0) * uPulse;
  float evapFront = smoothstep(maxReach - 0.22, maxReach, v) * uCollapse;
  col += whiteHot * (pulseWave * 0.58 + evapFront * 0.95 + uCollapse * 0.35);

  float doppler = 0.86 + 0.30 * sin(vUv.x * 6.2831853 + 0.9);
  float bridgeBoost = mix(0.86, 1.32, smoothstep(-0.15, 0.55, vFrontness));

  float ribNorm = uRibbonIntensity / 1.1;
  float alpha = innerFade * outerFade * max(cutout * (0.50 + 0.50 * arms), innerCoreBand * 0.96)
              * uIgniteDisk * (1.0 - smoothstep(0.88, 1.0, uCollapse))
              * clamp(ribNorm * 0.99, 0.0, 1.15);
  alpha *= (1.0 - inkSlit * 0.26);
  if (alpha < 0.02) discard;

  float ribLum = mix(0.45, 1.55, clamp(ribNorm * 0.5, 0.0, 1.0));
  float lum = doppler * bridgeBoost * (1.10 + 0.38 * uOverdrive + 0.32 * uPulse + 0.45 * uCollapse) * ribLum * (1.0 - inkSlit * 0.55);
  gl_FragColor = vec4(col * lum, clamp(alpha, 0.0, 0.97));
}
`,
  },
  RelativisticEinsteinArches: {
    vertexShader: `
attribute float aSign;
uniform float uCollapse;
varying vec2 vUv;
varying float vSign;
void main() {
  vUv = uv;
  vSign = aSign;
  vec3 p = position * (1.0 - 0.72 * uCollapse);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteHalo;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uPoleFade;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColMagenta;
uniform vec3 uColCyan;
uniform vec3 uColViolet;
varying vec2 vUv;
varying float vSign;
void main() {
  if (uIgniteHalo < 0.01 || uPoleFade < 0.02) discard;
  float endFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
  float innerCore = exp(-vUv.y * 8.5);
  float radFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.32, 1.0, vUv.y));

  float flow1 = texture2D(uBrush, vec2(fract(vUv.x * 2.5 - uPhaseTime * 1.25 * vSign), vUv.y * 1.4)).r;
  float flow2 = texture2D(uBrush, vec2(fract(vUv.x * 5.0 - uPhaseTime * 1.85 * vSign), vUv.y * 2.2)).a;

  vec3 col = mix(vec3(1.0, 0.97, 0.85), uColGold * 1.15, smoothstep(0.04, 0.24, vUv.y));
  col = mix(col, uColOrange * 1.15, smoothstep(0.20, 0.48, vUv.y));
  col = mix(col, uColMagenta * 1.18, smoothstep(0.42, 0.72, vUv.y));
  col = mix(col, mix(uColViolet, uColCyan, flow2), smoothstep(0.68, 0.98, vUv.y));

  float archWeight = vSign > 0.0 ? 1.08 : 0.88;
  float body = (innerCore * 1.15 + radFade * (0.34 + 0.72 * flow1) * (0.50 + 0.55 * flow2));
  float alpha = endFade * body * archWeight * (0.86 + 0.38 * uOverdrive + 0.42 * uPulse)
              * uIgniteHalo * uPoleFade * (1.0 - smoothstep(0.84, 1.0, uCollapse));
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col * (1.24 + 0.35 * uOverdrive + 0.38 * uPulse + 0.35 * uCollapse), clamp(alpha, 0.0, 0.96));
}
`,
  },
  PolarJetCores: {
    vertexShader: `
attribute float aSign;
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
varying vec2 vUv;
varying float vSign;
void main() {
  vUv = uv;
  vSign = aSign;
  vec3 p = position;
  // Rapid lance-like extension on Act 1B rupture & accelerating inward retraction in Act 3
  float extend = smoothstep(0.0, 1.0, uIgniteJet) * (1.0 - 0.88 * uCollapse);
  float nozzle = 1.32 * aSign * (1.0 - 0.65 * uCollapse);
  p.y = nozzle + (p.y - 1.32 * aSign) * extend;
  float radialScale = (0.85 + 0.35 * uOverdrive + 0.28 * uPulse) * (1.0 - 0.55 * uCollapse);
  p.xz *= radialScale;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uJetIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColViolet;
varying vec2 vUv;
varying float vSign;
void main() {
  if (uIgniteJet < 0.01 || uCollapse > 0.995 || uJetIntensity < 0.005) discard;
  float across = abs(vUv.x - 0.5) * 2.0;
  float along = vUv.y;

  // High-speed outward-shooting relativistic plasma knots
  float flow1 = texture2D(uBrush, vec2(vUv.x * 1.4, fract(along * 1.85 - uPhaseTime * 2.95))).r;
  float flow2 = texture2D(uBrush, vec2(vUv.x * 2.2 + 0.3, fract(along * 3.4 - uPhaseTime * 4.4))).a;

  float spine = exp(-across * across * 28.0);
  float sheath = exp(-across * across * 3.8) * (0.42 + 0.58 * flow1);
  float baseHot = exp(-along * 8.0);
  float lengthEnv = smoothstep(0.0, 0.045, along) * (1.0 - smoothstep(0.45, 1.0, along));

  vec3 whiteHot = vec3(1.0, 0.98, 0.92);
  vec3 edgePrism = mix(uColCyan, uColMagenta, smoothstep(0.12, 0.74, along + (flow2 - 0.5) * 0.28));
  edgePrism = mix(edgePrism, uColViolet, smoothstep(0.60, 1.0, along));
  vec3 nozzleCol = mix(whiteHot, uColGold, 0.45);

  vec3 col = whiteHot * spine * (1.25 + 0.50 * flow2)
           + mix(nozzleCol, edgePrism * 1.15, smoothstep(0.04, 0.28, along)) * sheath * 1.05
           + nozzleCol * baseHot * exp(-across * across * 5.5) * 1.35;

  float jetLum = mix(0.65, 1.35, clamp(uJetIntensity * 0.5, 0.0, 1.0));
  float alpha = (spine * 0.96 + sheath * 0.68 + baseHot * 0.65) * lengthEnv
              * uIgniteJet * (1.0 - smoothstep(0.84, 1.0, uCollapse))
              * clamp(uJetIntensity * 1.02, 0.0, 1.85);
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col * (0.78 + 0.35 * uOverdrive + 0.32 * uPulse + 0.35 * uCollapse) * jetLum, clamp(alpha, 0.0, 0.96));
}
`,
  },
  PolarJetHelices: {
    vertexShader: `
attribute vec3 aTangent;
attribute float aWidthOff;
attribute vec3 aMeta;
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
varying vec2 vUv;
varying vec3 vMeta;
void main() {
  vUv = uv;
  vMeta = aMeta;
  float spin = uPhaseTime * 2.6 * aMeta.z;
  float cs = cos(spin), sn = sin(spin);
  vec3 p = position;
  p.xz = mat2(cs, -sn, sn, cs) * p.xz;
  vec3 tLocal = aTangent;
  tLocal.xz = mat2(cs, -sn, sn, cs) * tLocal.xz;

  float extend = smoothstep(0.0, 1.0, uIgniteJet) * (1.0 - 0.88 * uCollapse);
  float nozzle = 1.24 * aMeta.y;
  p.y = nozzle + (p.y - nozzle) * extend;
  p.xz *= (1.0 - 0.55 * uCollapse);

  float modelScale = max(length(modelMatrix[0].xyz), 0.0001);
  vec3 worldCenter = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldTan = normalize((modelMatrix * vec4(tLocal, 0.0)).xyz);
  vec3 viewDir = normalize(cameraPosition - worldCenter);
  vec3 sideDir = cross(worldTan, viewDir);
  float sl = length(sideDir);
  sideDir = sl > 0.002 ? (sideDir / sl) : normalize(cross(worldTan, vec3(1.0, 0.0, 0.0)));

  vec3 worldPos = worldCenter + sideDir * (aWidthOff * modelScale);
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uJetIntensity;
uniform float uRibbonIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColLime;
varying vec2 vUv;
varying vec3 vMeta;
void main() {
  if (uIgniteJet < 0.01 || uCollapse > 0.995 || uJetIntensity < 0.005) discard;
  float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float core = smoothstep(0.0, 0.65, edge);
  float tipFade = smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
  float n = texture2D(uBrush, vec2(fract(vUv.x * 3.0 - uPhaseTime * 2.8), vUv.y)).r;
  float surge = exp(-pow(fract(vUv.x - uPhaseTime * 1.45 + vMeta.x * 0.33) - 0.5, 2.0) * 18.0);

  vec3 col = uColCyan * 1.15;
  if (vMeta.x > 1.5) col = uColMagenta * 1.18;
  else if (vMeta.x > 0.5) col = mix(uColGold, uColLime, smoothstep(0.25, 0.85, vUv.x)) * 1.12;
  col = mix(col, vec3(1.0, 0.97, 0.88), clamp(surge * 0.52 + pow(edge, 3.2) * 0.32, 0.0, 0.78));

  float jetLum = mix(0.70, 1.30, clamp(uJetIntensity * 0.5, 0.0, 1.0));
  float alpha = core * tipFade * (0.36 + 0.62 * n + 0.38 * surge) * 0.72
              * uIgniteJet * (1.0 - smoothstep(0.82, 1.0, uCollapse))
              * clamp(uRibbonIntensity * 0.80, 0.25, 1.20) * clamp(uJetIntensity, 0.0, 1.65);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (0.85 + 0.30 * uOverdrive + 0.30 * uPulse + 0.30 * uCollapse) * jetLum, clamp(alpha, 0.0, 0.92));
}
`,
  },
  PolarJetMachRings: {
    vertexShader: `
attribute vec4 aRing;
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
varying vec2 vLocal;
varying float vLife;
varying float vPal;
void main() {
  vLocal = position.xz;
  vPal = aRing.w;
  float life = fract(aRing.y + uPhaseTime * 0.68);
  vLife = life;
  float yDist = mix(1.68, 6.60, pow(life, 0.85)) * uIgniteJet * (1.0 - 0.82 * uCollapse);
  float radScale = aRing.z * mix(0.46, 1.25, pow(life, 0.65)) * (1.0 + 0.22 * uOverdrive);
  vec3 p = position * radScale;
  p.y += yDist * aRing.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`,
    fragmentShader: `
uniform float uIgniteJet;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uJetIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
varying vec2 vLocal;
varying float vLife;
varying float vPal;
void main() {
  if (uIgniteJet < 0.02 || uCollapse > 0.99 || uJetIntensity < 0.005) discard;
  float r = length(vLocal);
  float ang = atan(vLocal.y, vLocal.x);
  float u = fract(ang / 6.2831853 + 0.5);
  float n = texture2D(uBrush, vec2(fract(u * 3.0 + vLife * 0.8), vLife)).g;
  float ringLine = exp(-pow((r - 0.86) / 0.085, 2.0));
  float crispEdge = exp(-pow((r - 0.84) / 0.028, 2.0));
  float env = smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.50, 1.0, vLife));

  vec3 base = vPal < 0.5 ? uColCyan : (vPal < 1.5 ? uColMagenta : uColGold);
  vec3 col = mix(base, vec3(1.0, 0.98, 0.90), crispEdge * 0.82);
  float jetLum = mix(0.70, 1.30, clamp(uJetIntensity * 0.5, 0.0, 1.0));
  float alpha = (ringLine * (0.38 + 0.55 * n) + crispEdge * 0.78) * env * 0.82
              * uIgniteJet * (1.0 - smoothstep(0.78, 0.99, uCollapse)) * clamp(uJetIntensity, 0.0, 1.65);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (1.0 + 0.35 * uOverdrive + 0.35 * uPulse) * jetLum, clamp(alpha, 0.0, 0.95));
}
`,
  },
  InwardTidalRibbons: {
    vertexShader: `
attribute vec3 aPalette;
attribute vec3 aTangent;
attribute float aWidthOff;
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteArc;
uniform float uOverdrive;
uniform float uCollapse;
varying vec2 vUv;
varying vec3 vPal;
void main() {
  vUv = uv;
  vPal = aPalette;

  // Strictly monotonic orbital spin + whipping tidal turbulence (zero phase reversal!)
  float spin = -uPhaseTime * (0.48 + 0.36 * aPalette.z);
  float c = cos(spin), s = sin(spin);
  mat2 rotY = mat2(c, -s, s, c);

  vec3 p = position;
  float waveEnv = sin(uv.x * 3.1415926);
  float whip = sin(uv.x * 6.5 - uPhaseTime * 4.5 + aPalette.y * 6.283) * 0.22 * waveEnv;
  p.y += whip;
  p.xz = rotY * p.xz;

  vec3 tLocal = aTangent;
  tLocal.xz = rotY * tLocal.xz;

  // Pull violently inward into the collapsing singularity in Act 3
  float introScale = mix(1.22, 1.0, smoothstep(0.0, 1.0, uIgniteArc));
  float collapsePull = mix(1.0, 0.10, uCollapse);
  float scaleAll = introScale * collapsePull;
  p *= scaleAll;

  float modelScale = max(length(modelMatrix[0].xyz), 0.0001);
  vec3 worldCenter = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldTan = normalize((modelMatrix * vec4(tLocal, 0.0)).xyz);
  vec3 viewDir = normalize(cameraPosition - worldCenter);
  vec3 sideDir = cross(worldTan, viewDir);
  float sl = length(sideDir);
  sideDir = sl > 0.002 ? (sideDir / sl) : normalize(cross(worldTan, vec3(0.0, 1.0, 0.0)));

  vec3 worldPos = worldCenter + sideDir * (aWidthOff * scaleAll * modelScale);
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uPhaseTime;
uniform float uIgniteArc;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uRibbonIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColMagenta;
uniform vec3 uColCyan;
uniform vec3 uColLime;
uniform vec3 uColViolet;
uniform vec3 uColOrange;
varying vec2 vUv;
varying vec3 vPal;

void main() {
  if (uIgniteArc < 0.01 || uCollapse > 0.995) discard;

  // Act 1B whips ribbons INWARD (0 -> 1); Act 3 swallows them from outer tail (0 -> 1) into the core!
  float wipeCut = clamp(uIgniteArc * 1.25 - vPal.y * 0.22, 0.0, 1.0);
  float wipeMask = 1.0 - smoothstep(max(wipeCut - 0.16, 0.0), max(wipeCut, 0.01), vUv.x);
  if (wipeMask < 0.02) discard;

  float swallowCut = clamp(uCollapse * 1.12 - vPal.y * 0.16, 0.0, 1.0);
  float swallowMask = smoothstep(swallowCut - 0.14, swallowCut + 0.04, vUv.x);
  if (swallowMask < 0.02) discard;
  float swallowFlash = exp(-pow((vUv.x - swallowCut) / 0.07, 2.0)) * smoothstep(0.04, 0.24, uCollapse);

  // INWARD plasma flow strictly from outer space (u=0) -> horizon plunge (u=1)
  float flow = uPhaseTime * (1.45 + 0.85 * vPal.z);
  float n1 = texture2D(uBrush, vec2(fract(vUv.x * 2.2 - flow + vPal.y), vUv.y)).r;
  float n2 = texture2D(uBrush, vec2(fract(vUv.x * 4.5 - flow * 1.55 + vPal.y * 1.9), vUv.y * 1.7)).g;
  float ridge = texture2D(uBrush, vec2(fract(vUv.x * 3.0 - flow * 1.2 + vPal.y), vUv.y)).a;

  float edgeDist = abs(vUv.y - 0.5) * 2.0;
  float bristle = smoothstep(0.94 - n2 * 0.52, 0.28, edgeDist);
  float tipFade = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
  float dryBrush = smoothstep(0.22, 0.66, n1 * 0.52 + n2 * 0.48 + ridge * 0.22);

  // Cool outer rainbow spectrum heating into molten magenta/gold/white-hot as it plunges inward!
  int pIdx = int(floor(vPal.x + 0.5));
  vec3 outerCol = uColCyan;
  vec3 midCol = uColViolet;
  if (pIdx == 1) { outerCol = vec3(0.08, 0.34, 1.0); midCol = uColMagenta; }
  else if (pIdx == 2) { outerCol = uColLime; midCol = uColCyan; }
  else if (pIdx == 3) { outerCol = uColViolet; midCol = uColMagenta; }
  else if (pIdx == 4) { outerCol = uColCyan; midCol = uColOrange; }
  else if (pIdx == 5) { outerCol = uColMagenta; midCol = uColGold; }

  vec3 col = mix(outerCol, midCol, smoothstep(0.18, 0.64, vUv.x + (n1 - 0.5) * 0.18));
  // Gravitational tidal heating right before entering the event horizon!
  col = mix(col, mix(uColOrange, uColGold, smoothstep(0.68, 0.92, vUv.x)), smoothstep(0.55, 0.88, vUv.x));
  col = mix(col, vec3(1.0, 0.97, 0.85), smoothstep(0.80, 0.98, vUv.x) * 0.72);

  // Crisp anime ink-crevice borders along ribbon margins
  float inkCrevice = smoothstep(0.72, 0.90, 1.0 - n2) * smoothstep(0.36, 0.90, edgeDist) * (1.0 - smoothstep(0.72, 0.94, vUv.x));
  col = mix(col, vec3(0.018, 0.008, 0.045), inkCrevice * 0.85);

  // Inward-racing energy pulses
  float surge = exp(-pow(fract(vUv.x - uPhaseTime * 0.95 + vPal.y) - 0.5, 2.0) * 26.0);
  col = mix(col, vec3(1.0, 0.97, 0.86), clamp(surge * (0.36 + 0.45 * uPulse + 0.45 * uOverdrive) + swallowFlash * 0.85, 0.0, 0.92));

  float ribNorm = uRibbonIntensity / 1.1;
  float ribLum = mix(0.45, 1.55, clamp(ribNorm * 0.5, 0.0, 1.0));
  float lum = (0.98 + 0.28 * uOverdrive + 0.32 * uPulse + 0.48 * swallowFlash + 0.30 * uCollapse) * ribLum * (1.0 - inkCrevice * 0.55);
  float alpha = bristle * tipFade * (0.30 + 0.82 * dryBrush) * wipeMask * swallowMask
              * clamp(ribNorm * 0.946, 0.0, 1.15);
  if (alpha < 0.025) discard;
  gl_FragColor = vec4(col * lum, clamp(alpha, 0.0, 0.95));
}
`,
  },
  SpacetimeCracks: {
    vertexShader: `
attribute vec3 aTangent;
attribute float aWidthOff;
attribute vec3 aMeta;
uniform float uTime;
uniform float uOverdrive;
uniform float uCollapse;
varying vec2 vUv;
varying vec3 vMeta;
void main() {
  vUv = uv;
  vMeta = aMeta;
  // Subtle dimensional tremor during overdrive & collapse
  float jitter = (uOverdrive * 0.08 + uCollapse * 0.14) * sin(uTime * 38.0 + aMeta.x * 45.0 + uv.x * 12.0);
  vec3 p = position * (1.0 - 0.52 * uCollapse);
  p.xy += vec2(jitter, -jitter * 0.7);

  float modelScale = max(length(modelMatrix[0].xyz), 0.0001);
  vec3 worldCenter = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 worldTan = normalize((modelMatrix * vec4(aTangent, 0.0)).xyz);
  vec3 viewDir = normalize(cameraPosition - worldCenter);
  vec3 sideDir = cross(worldTan, viewDir);
  float sl = length(sideDir);
  sideDir = sl > 0.002 ? (sideDir / sl) : vec3(0.0, 1.0, 0.0);

  vec3 worldPos = worldCenter + sideDir * (aWidthOff * (1.0 + 0.55 * uOverdrive) * modelScale);
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uIntroRift;
uniform float uIgnite;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColGold;
varying vec2 vUv;
varying vec3 vMeta;
void main() {
  float crackVis = max(uIntroRift * vMeta.z, uIgnite * (0.58 + 0.42 * uPulse + 0.65 * uOverdrive + 0.55 * uCollapse));
  if (crackVis < 0.02) discard;

  float grow = clamp(crackVis * 1.45 - vMeta.x * 0.35, 0.0, 1.0);
  if (vUv.x > grow) discard;

  float across = abs(vUv.y - 0.5) * 2.0;
  float razorCore = exp(-across * across * 24.0);
  float glowEdge = exp(-across * across * 3.5);
  float flicker = 0.68 + 0.32 * sin(uTime * 19.0 + vMeta.x * 40.0 + vUv.x * 14.0);

  vec3 edgeCol = vMeta.y < 0.5 ? uColCyan : (vMeta.y < 1.5 ? uColMagenta : uColGold);
  vec3 col = vec3(1.0, 0.99, 0.95) * razorCore * 1.35 + edgeCol * glowEdge * 1.10;
  float tip = (1.0 - smoothstep(max(grow - 0.14, 0.0), grow, vUv.x)) * smoothstep(0.0, 0.06, vUv.x);
  float alpha = (razorCore + glowEdge * 0.65) * tip * flicker * crackVis * (1.0 - smoothstep(0.88, 1.0, uCollapse));
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
}
`,
  },
  PrismaticCrystalShards: {
    vertexShader: `
attribute vec4 aOrbit;
attribute vec4 aMeta;
uniform float uTime;
uniform float uPhaseTime;
uniform float uOverdrive;
uniform float uCollapse;
varying vec3 vNormalView;
varying vec3 vViewDir;
varying float vHeat;
varying float vFade;
varying float vPal;

void main() {
  vPal = aMeta.y;
  float cycle = fract(aMeta.z + uPhaseTime * aOrbit.z);
  float r = mix(aOrbit.x, 1.25, pow(cycle, 1.28)) * (1.0 - 0.62 * uCollapse);
  float ang = aOrbit.y - cycle * 3.85 - uPhaseTime * 0.42;
  float yPos = aOrbit.w * pow(1.0 - cycle, 1.25);

  vec3 center = vec3(cos(ang) * r, yPos, sin(ang) * r);
  // Tangent velocity vector pointing inward along the spiral plunge
  vec3 vel = normalize(vec3(sin(ang) * 0.88 - cos(ang) * 0.48, -aOrbit.w * 0.25, -cos(ang) * 0.88 - sin(ang) * 0.48));
  vec3 upRef = abs(vel.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 right = normalize(cross(upRef, vel));
  vec3 fwd = cross(vel, right);

  // 3D tumbling spin around velocity axis + tidal spaghettification stretch near horizon!
  float spin = uPhaseTime * aMeta.w + aMeta.z * 6.283;
  float cs = cos(spin), sn = sin(spin);
  float stretch = 1.0 + 1.85 * pow(cycle, 2.2) + 0.55 * uOverdrive + 0.45 * uCollapse;
  float pinch = mix(1.0, 0.45, pow(cycle, 2.0));

  vec3 p = position * aMeta.x;
  p.xz = mat2(cs, -sn, sn, cs) * p.xz * pinch;
  p.y *= stretch;

  vec3 nLocal = normal;
  nLocal.xz = mat2(cs, -sn, sn, cs) * nLocal.xz;

  vec3 worldOff = right * p.x + vel * p.y + fwd * p.z;
  vec3 nRot = normalize(right * nLocal.x + vel * nLocal.y + fwd * nLocal.z);

  vHeat = smoothstep(0.58, 0.96, cycle);
  vFade = smoothstep(0.0, 0.14, cycle) * (1.0 - smoothstep(0.86, 1.0, cycle));

  vec4 mvPos = modelViewMatrix * vec4(center + worldOff, 1.0);
  vNormalView = normalize(normalMatrix * nRot);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`,
    fragmentShader: `
uniform float uIgniteArc;
uniform float uOverdrive;
uniform float uCollapse;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColGold;
uniform vec3 uColLime;
uniform vec3 uColViolet;
uniform vec3 uColOrange;
varying vec3 vNormalView;
varying vec3 vViewDir;
varying float vHeat;
varying float vFade;
varying float vPal;

void main() {
  if (uIgniteArc < 0.02 || vFade < 0.02) discard;
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewDir);
  float ndv = abs(dot(N, V));
  float fresnel = pow(1.0 - ndv, 2.2);
  float facetLight = 0.45 + 0.55 * max(dot(N, normalize(vec3(0.4, 0.7, 0.6))), 0.0);

  int idx = int(floor(vPal + 0.5));
  vec3 base = uColCyan;
  if (idx == 1) base = uColMagenta;
  else if (idx == 2) base = uColViolet;
  else if (idx == 3) base = uColLime;
  else if (idx == 4) base = uColGold;
  else if (idx == 5) base = uColOrange;

  // Deep space-obsidian glass interior with razor blazing prismatic fresnel edges
  vec3 col = mix(vec3(0.025, 0.012, 0.065), base * 1.35, pow(fresnel, 1.35) * 0.92 + facetLight * 0.28);
  col += vec3(1.0, 0.98, 0.92) * pow(fresnel, 2.8) * 1.15;
  col = mix(col, vec3(1.0, 0.95, 0.78) * 1.55, vHeat * 0.88);

  float alpha = vFade * uIgniteArc * (1.0 - smoothstep(0.84, 1.0, uCollapse));
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col * (1.0 + 0.35 * uOverdrive + 0.30 * uCollapse), clamp(alpha, 0.0, 0.96));
}
`,
  },
  InfallingFilaments: {
    vertexShader: `
attribute vec4 aStreak;
attribute vec3 aMeta;
uniform float uTime;
uniform float uPhaseTime;
uniform float uIntroRift;
uniform float uOverdrive;
uniform float uCollapse;
varying vec2 vUv;
varying float vColIdx;
varying float vFade;
void main() {
  vUv = uv;
  vColIdx = aMeta.y;
  float cycle = fract(aMeta.z + uPhaseTime * (0.52 + 0.48 * aStreak.z));
  float targetR = mix(1.38, 0.16, max(uIntroRift, uCollapse));
  float r = mix(aStreak.x * (1.0 - 0.35 * uCollapse), targetR, pow(cycle, 1.32));
  float ang = aStreak.y - cycle * 2.8 - uPhaseTime * 0.58;
  vFade = smoothstep(0.0, 0.16, cycle) * (1.0 - smoothstep(0.80, 1.0, cycle));

  vec3 center = vec3(cos(ang) * r, aStreak.w * pow(1.0 - cycle, 1.15) * (1.0 - 0.40 * uCollapse), sin(ang) * r);
  vec3 vel = normalize(vec3(sin(ang) * 0.78 - cos(ang) * 0.62, -aStreak.w * 0.22, -cos(ang) * 0.78 - sin(ang) * 0.62));
  vec3 up = abs(vel.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 right = normalize(cross(up, vel));
  vec3 fwd = cross(vel, right);

  float lenStretch = aMeta.x * (0.85 + 1.15 * cycle + 0.45 * uOverdrive + 0.65 * uCollapse + 0.60 * uIntroRift);
  vec3 local = right * position.x + vel * (position.y * lenStretch) + fwd * position.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(center + local, 1.0);
}
`,
    fragmentShader: `
uniform float uIntroRift;
uniform float uIgniteArc;
uniform float uOverdrive;
uniform float uCollapse;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColLime;
uniform vec3 uColGold;
uniform vec3 uColOrange;
uniform vec3 uColViolet;
varying vec2 vUv;
varying float vColIdx;
varying float vFade;
void main() {
  float vis = max(uIgniteArc, max(uIntroRift * 0.95, uCollapse * 0.85));
  if (vis < 0.01) discard;
  // Bright head at vUv.y -> 1 (inward), smooth tapering tail at vUv.y -> 0
  float head = smoothstep(0.55, 0.96, vUv.y) * (1.0 - smoothstep(0.95, 1.0, vUv.y));
  float tail = smoothstep(0.0, 0.82, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
  int idx = int(floor(vColIdx + 0.5));
  vec3 c = uColCyan;
  if (idx == 1) c = uColMagenta;
  else if (idx == 2) c = uColLime;
  else if (idx == 3) c = uColGold;
  else if (idx == 4) c = uColOrange;
  else if (idx == 5) c = uColViolet;
  vec3 col = mix(c, vec3(1.0, 0.98, 0.90), head * 0.78);
  float alpha = (tail * 0.78 + head * 0.65) * vFade * (0.72 + 0.42 * uOverdrive + 0.35 * uCollapse) * vis * (1.0 - smoothstep(0.86, 1.0, uCollapse));
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col * 1.08, clamp(alpha, 0.0, 0.95));
}
`,
  },
  InstantWhiteHotFlash: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uFlashT;
uniform float uFlashStrength;
uniform float uTiltRad;
uniform float uFlareIntensity;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
varying vec2 vLocal;

void main() {
  if (uFlashT < 0.0 || uFlashT >= 1.0 || uFlashStrength < 0.005) discard;
  float t = clamp(uFlashT, 0.0, 1.0);
  float r = length(vLocal);
  float ang = atan(vLocal.y, vLocal.x);

  // Rotate aligned to black hole's diagonal tilt axis
  float ca = cos(uTiltRad), sa = sin(uTiltRad);
  vec2 rp = vec2(vLocal.x * ca + vLocal.y * sa, -vLocal.x * sa + vLocal.y * ca);

  // Soft radial boundary so quad edges are 100% invisible at any aspect ratio
  float quadEnv = 1.0 - smoothstep(5.4, 9.8, r);
  if (quadEnv < 0.004) discard;

  // Instant peak at t=0 (zero ramp!), smooth cubic ease-out growth & punchy decay
  float easeOut = 1.0 - pow(1.0 - t, 2.3);
  float coreEnv = exp(-t * 8.8);
  float rayEnv = exp(-t * 4.9) * (1.0 - smoothstep(0.66, 1.0, t));
  float bloomEnv = exp(-t * 4.1) * (1.0 - smoothstep(0.74, 1.0, t));

  // Expanding white-hot core + soft Level-2 prismatic outer bloom
  float coreR = mix(1.72, 0.30, easeOut);
  float hotCore = exp(-(r * r) / max(coreR * coreR, 0.04)) * 2.15 * coreEnv;
  float outerBloom = exp(-r * mix(0.42, 0.68, t)) * 0.76 * bloomEnv * quadEnv;

  // Razor-sharp asymmetric starlight needle spikes with prismatic rainbow shoulders!
  float rayGrowth = mix(0.72, 1.50, easeOut);
  float aRel = ang - uTiltRad;
  float s1 = pow(abs(cos(aRel * 4.0)), 38.0);
  float s2 = pow(abs(cos(aRel * 7.0 + 0.65)), 48.0) * 0.88;
  float s3 = pow(abs(cos(aRel * 11.0 - 0.90)), 58.0) * 0.72;
  float s4 = pow(abs(cos(aRel * 15.0 + 0.32)), 64.0) * 0.52;
  float rayMask = s1 * exp(-r / (6.8 * rayGrowth))
                + s2 * exp(-r / (5.2 * rayGrowth))
                + s3 * exp(-r / (3.9 * rayGrowth))
                + s4 * exp(-r / (3.1 * rayGrowth));
  float rays = rayMask * smoothstep(0.16, 0.72, r) * 2.05 * rayEnv * quadEnv;

  // Crisp anamorphic cosmic cross-spears (diagonal disk slash + polar flare)
  float spearH = exp(-abs(rp.y) * mix(10.5, 38.0, t)) * exp(-abs(rp.x) / (7.8 * rayGrowth)) * 1.95 * rayEnv * quadEnv;
  float spearV = exp(-abs(rp.x) * mix(12.0, 42.0, t)) * exp(-abs(rp.y) / (6.5 * rayGrowth)) * 1.50 * rayEnv * quadEnv;

  vec3 whiteHot = vec3(1.0, 0.99, 0.96);
  vec3 rayPrism = mix(uColCyan, uColMagenta, 0.5 + 0.5 * sin(aRel * 3.0 + 0.8));
  rayPrism = mix(rayPrism, uColGold, 0.35 * (0.5 + 0.5 * cos(aRel * 5.0)));
  vec3 col = whiteHot * (hotCore + (spearH + spearV) * 0.92 + rays * 0.82);
  col += mix(uColGold, mix(uColMagenta, uColCyan, 0.5 + 0.5 * sin(aRel * 2.0)), smoothstep(1.0, 4.8, r)) * outerBloom * 1.05;
  col += rayPrism * rays * smoothstep(0.8, 4.2, r) * 0.95;
  col += uColCyan * exp(-abs(rp.y) * mix(6.5, 24.0, t)) * exp(-abs(rp.x - 1.8 * rayGrowth) * 0.45) * 1.45 * rayEnv * quadEnv;
  col += uColMagenta * exp(-abs(rp.y) * mix(6.5, 24.0, t)) * exp(-abs(rp.x + 1.8 * rayGrowth) * 0.45) * 1.45 * rayEnv * quadEnv;

  float alpha = clamp((hotCore + outerBloom + rays + spearH + spearV) * uFlashStrength * clamp(uFlareIntensity * 0.92, 0.0, 2.0), 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * uFlashStrength * mix(0.55, 1.45, clamp((uFlareIntensity / 1.2) * 0.5, 0.0, 1.0)), alpha);
}
`,
  },
  RotatingBrokenArcs: {
    vertexShader: `
attribute vec4 aMeta;
uniform float uArcT;
uniform float uArcExpand;
varying vec2 vUv;
varying float vLocalT;
varying float vPal;
void main() {
  vUv = uv;
  vPal = aMeta.w;
  float lt = clamp((uArcT - aMeta.z) / max(1.0 - aMeta.z, 0.1), 0.0, 1.0);
  vLocalT = lt;
  // Smooth cubic ease-out burst: explosive launch velocity + silky continuous deceleration!
  float easeOut = 1.0 - pow(1.0 - lt, 2.6);
  float spin = easeOut * aMeta.x * (1.0 + 0.38 * max(uArcExpand - 1.0, 0.0));
  float cs = cos(spin), sn = sin(spin);
  float expand = mix(0.46, aMeta.y * uArcExpand, easeOut);
  vec3 p = position * expand;
  p.xy = mat2(cs, -sn, sn, cs) * p.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`,
    fragmentShader: `
uniform float uArcT;
uniform float uArcIntensity;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColLime;
varying vec2 vUv;
varying float vLocalT;
varying float vPal;
void main() {
  if (uArcT < 0.0 || uArcT >= 1.0 || uArcIntensity < 0.01 || vLocalT <= 0.001 || vLocalT >= 0.99) discard;
  // Trailing tail visibly shortens & erodes forward toward the leading edge (u -> 1)
  float tailCut = smoothstep(0.14, 0.95, vLocalT) * 0.92;
  if (vUv.x < tailCut) discard;
  float tailMask = smoothstep(tailCut, min(tailCut + 0.20, 0.99), vUv.x);
  float headMask = 1.0 - smoothstep(0.88, 1.0, vUv.x);
  float n = texture2D(uBrush, vec2(fract(vUv.x * 3.0 - vLocalT * 2.2), vUv.y * 1.4)).g;
  float ridge = texture2D(uBrush, vec2(fract(vUv.x * 4.0 - vLocalT * 2.8), vUv.y)).a;

  // Asymmetric razor-sharp anime slash profile (blazing leading edge + fibrous trailing plasma)
  float bladeCore = exp(-pow((vUv.y - 0.32) / 0.14, 2.0));
  float bladeTrail = smoothstep(0.05, 0.32, vUv.y) * (1.0 - smoothstep(0.32, 0.98, vUv.y)) * (0.28 + 0.85 * ridge);
  float erode = smoothstep(0.15 + vLocalT * 0.55, 0.68 + vLocalT * 0.25, n * 0.55 + ridge * 0.65);

  vec3 base = uColCyan;
  if (vPal > 2.5) base = uColLime;
  else if (vPal > 1.5) base = uColGold;
  else if (vPal > 0.5) base = uColMagenta;

  float headHot = smoothstep(0.58, 0.96, vUv.x);
  vec3 col = mix(base * 1.25, vec3(1.0, 0.99, 0.92), clamp(bladeCore * 0.82 + headHot * 0.55, 0.0, 0.95));

  float env = smoothstep(0.0, 0.025, vLocalT) * (1.0 - smoothstep(0.55, 1.0, vLocalT));
  float alpha = (bladeCore * 0.95 + bladeTrail * erode * 0.85) * tailMask * headMask * env * uArcIntensity;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * 1.42, clamp(alpha, 0.0, 0.98));
}
`,
  },
  RainbowPrismFan: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uIgniteArc;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
uniform float uTiltRad;
uniform float uFlareIntensity;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColLime;
uniform vec3 uColViolet;
uniform vec3 uColOrange;
varying vec2 vLocal;
void main() {
  if (uIgniteArc < 0.02) discard;
  float r = length(vLocal);
  float ang = atan(vLocal.y, vLocal.x) - uTiltRad;

  // Silky organic prismatic optical diffraction rays (zero cogwheel sawtooth!)
  float fan1 = exp(-pow(sin((ang - 0.12) * 0.5), 2.0) * 6.5);
  float fan2 = exp(-pow(sin((ang - 3.26) * 0.5), 2.0) * 6.5);
  float fans = fan1 + fan2 * 0.92;
  float rayA = pow(0.5 + 0.5 * sin(ang * 13.0 + uTime * 1.1), 2.2);
  float rayB = pow(0.5 + 0.5 * sin(ang * 23.0 - uTime * 1.7 + 1.4), 2.6);
  float rayC = pow(0.5 + 0.5 * cos(ang * 7.0 + uTime * 0.6), 1.6);
  float fineRays = 0.18 + 0.52 * rayA + 0.42 * rayB;
  float rMax = 3.45 + 1.65 * rayC + 0.75 * rayA;
  float radialEnv = smoothstep(1.60, 2.35, r) * (1.0 - smoothstep(2.45, rMax, r));

  float spec = fract(ang * 0.65 + (r - 1.55) * 0.10 + uTime * 0.18);
  vec3 rainbow = mix(uColOrange, uColGold, smoothstep(0.0, 0.18, spec));
  rainbow = mix(rainbow, uColLime, smoothstep(0.18, 0.36, spec));
  rainbow = mix(rainbow, uColCyan, smoothstep(0.36, 0.58, spec));
  rainbow = mix(rainbow, uColViolet, smoothstep(0.58, 0.78, spec));
  rainbow = mix(rainbow, uColMagenta, smoothstep(0.78, 1.0, spec));

  float alpha = fans * fineRays * radialEnv * 0.36 * clamp(uFlareIntensity * 0.85, 0.0, 2.0)
              * (1.0 + 0.65 * uOverdrive + 0.50 * uPulse) * uIgniteArc * (1.0 - smoothstep(0.72, 0.99, uCollapse));
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(rainbow * 1.15, clamp(alpha, 0.0, 0.88));
}
`,
  },
  JewelStarFlares: {
    vertexShader: `
attribute vec4 aFlare;
attribute vec3 aMeta;
uniform float uTime;
uniform float uPhaseTime;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uPulse;
varying vec2 vUv;
varying float vTwinkle;
varying float vRot;
void main() {
  vUv = uv;
  float fAng = -uPhaseTime * (0.14 + 0.20 * fract(aMeta.x * 1.7));
  float fc = cos(fAng), fs = sin(fAng);
  vec3 fPos = aFlare.xyz * (1.0 - 0.52 * uCollapse);
  fPos.xy = mat2(fc, -fs, fs, fc) * fPos.xy;
  fPos.z += sin(uTime * 2.4 + aMeta.x) * 0.28;

  vRot = aMeta.y + sin(uTime * 2.6 + aMeta.x) * 0.18;
  vTwinkle = 0.64 + 0.46 * sin(uTime * 6.5 + aMeta.x);
  vec4 mvCenter = modelViewMatrix * vec4(fPos, 1.0);
  float modelScale = max(length(modelMatrix[0].xyz), 0.0001);
  float sc = aFlare.w * (1.0 + 0.55 * uOverdrive + 0.35 * uPulse) * (0.86 + 0.22 * sin(uTime * 4.8 + aMeta.x)) * modelScale;
  vec3 mvFO = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vTwinkle *= smoothstep(1.18, 1.52, length(mvCenter.xy - mvFO.xy) / modelScale);
  mvCenter.xy += position.xy * sc;
  gl_Position = projectionMatrix * mvCenter;
}
`,
    fragmentShader: `
uniform float uIgniteDisk;
uniform float uOverdrive;
uniform float uCollapse;
uniform float uFlareIntensity;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColGold;
varying vec2 vUv;
varying float vTwinkle;
varying float vRot;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float c = cos(vRot), s = sin(vRot);
  vec2 rp = mat2(c, -s, s, c) * p;
  float d = length(p);
  if (d > 1.0) discard;

  float edgeEnv = 1.0 - smoothstep(0.62, 0.96, d);
  float spikeH = exp(-abs(rp.y) * 40.0) * exp(-abs(rp.x) * 1.45) * edgeEnv;
  float spikeV = exp(-abs(rp.x) * 38.0) * exp(-abs(rp.y) * 2.85) * edgeEnv;
  float diag1 = exp(-abs(rp.x + rp.y) * 34.0) * exp(-abs(rp.x - rp.y) * 5.2) * 0.48 * edgeEnv;
  float diag2 = exp(-abs(rp.x - rp.y) * 34.0) * exp(-abs(rp.x + rp.y) * 5.2) * 0.48 * edgeEnv;
  float core = exp(-d * d * 38.0) * 1.05;

  vec3 col = vec3(1.0, 0.99, 0.95) * (core + (spikeH + spikeV) * 0.78);
  col += uColCyan * exp(-abs(rp.y) * 24.0) * exp(-abs(rp.x - 0.28) * 3.0) * 1.08 * edgeEnv;
  col += uColMagenta * exp(-abs(rp.y) * 24.0) * exp(-abs(rp.x + 0.28) * 3.0) * 1.08 * edgeEnv;
  col += uColGold * (diag1 + diag2) * 0.95;

  float mask = clamp(core + spikeH + spikeV + diag1 + diag2, 0.0, 1.0);
  float alpha = mask * vTwinkle * clamp(uFlareIntensity * 0.90, 0.0, 2.0)
              * (0.95 + 0.50 * uOverdrive) * uIgniteDisk * (1.0 - smoothstep(0.80, 1.0, uCollapse));
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col * min(alpha, 1.3), clamp(alpha, 0.0, 0.98));
}
`,
  },
  SingularityRiftAndNova: {
    vertexShader: `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform float uTime;
uniform float uIntroRift;
uniform float uPinch;
uniform float uIntroBurst;
uniform float uCollapse;
uniform float uFinale;
uniform float uFinaleIntensity;
uniform float uTiltRad;
uniform sampler2D uBrush;
uniform vec3 uColGold;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColLime;
uniform vec3 uColViolet;
varying vec2 vLocal;

void main() {
  if (uIntroRift < 0.005 && uIntroBurst < 0.005 && uCollapse < 0.15 && uFinale < 0.005) discard;

  vec2 p = vLocal;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float u = fract(ang / 6.2831853 + 0.5);

  float ca = cos(uTiltRad), sa = sin(uTiltRad);
  vec2 rp = vec2(p.x * ca + p.y * sa, -p.x * sa + p.y * ca);

  float logR = log(max(r, 0.06));
  float spiralU = fract(u * 2.0 + logR * 0.48 - uTime * 0.65);
  float b1 = texture2D(uBrush, vec2(fract(u * 3.0 - uTime * 0.65), fract(r * 0.22))).r;
  float b2 = texture2D(uBrush, vec2(spiralU, fract(r * 0.34))).g;
  float ridge = texture2D(uBrush, vec2(fract(u * 4.0 + logR * 0.58 - uTime * 0.85), fract(r * 0.26))).a;
  float dryArc = smoothstep(0.20, 0.72, b1 * 0.48 + b2 * 0.56);

  vec3 col = vec3(0.0);
  float totalA = 0.0;

  // Act 1A: Dimensional Rift Tear + Violent Inward Suction + 0.12s Vacuum Compression Pinch!
  if (uIntroRift > 0.005) {
    float env = smoothstep(0.0, 0.10, uIntroRift) * (1.0 - smoothstep(0.96, 1.0, uIntroRift));
    float compress = mix(1.0, 0.22, uPinch);
    float riftLen = mix(0.65, 6.2, smoothstep(0.04, 0.72, uIntroRift)) * compress;
    float riftMain = exp(-abs(rp.y) * mix(22.0, 42.0, uPinch)) * exp(-abs(rp.x) / max(riftLen, 0.15));
    float riftCross = exp(-abs(rp.x) * mix(24.0, 42.0, uPinch)) * exp(-abs(rp.y) / (riftLen * 0.42)) * 0.65;
    // Blinding compressed singularity speck during vacuum hit-stop!
    float pinpoint = exp(-r * r * mix(14.0, 1.8, uIntroRift)) * (1.25 + 1.15 * uPinch);

    float inR = mix(7.2, 0.18, pow(uIntroRift, 1.35));
    float inRing = exp(-pow((r - inR) / 0.22, 2.0)) * (0.28 + 0.95 * dryArc);
    float spiralStreams = smoothstep(0.45, 0.85, ridge) * pow(0.5 + 0.5 * sin((ang + logR * 2.8) * 6.0 - uTime * 8.5), 2.2);
    float streamEnv = smoothstep(inR + 3.0, inR * 0.55, r) * smoothstep(0.14, 0.85, r) * (1.0 - 0.65 * uPinch);

    vec3 riftCol = mix(uColGold, vec3(1.0, 0.99, 0.92), smoothstep(0.0, 0.45, riftMain + pinpoint));
    riftCol += uColCyan * exp(-abs(rp.y) * 16.0) * exp(-abs(rp.x - 1.4 * compress) * 0.55) * 0.95;
    riftCol += uColMagenta * exp(-abs(rp.y) * 16.0) * exp(-abs(rp.x + 1.4 * compress) * 0.55) * 0.95;

    vec3 swirlCol = mix(uColCyan, uColMagenta, 0.5 + 0.5 * sin(ang * 2.0 + logR * 3.0 - uTime * 5.5));
    swirlCol = mix(swirlCol, uColGold, 0.35 * smoothstep(0.55, 0.90, b2));

    col += riftCol * (riftMain + riftCross + pinpoint) * env * 1.25;
    col += swirlCol * (inRing * 1.05 + spiralStreams * streamEnv * 0.95) * env;
    totalA += (riftMain + riftCross + pinpoint + inRing + spiralStreams * streamEnv * 0.78) * env;
  }

  // Act 1B: Sweeping Relativistic Rupture Shockwave
  if (uIntroBurst > 0.005) {
    float tB = clamp(uIntroBurst, 0.0, 1.0);
    float fadeB = (1.0 - smoothstep(0.48, 1.0, tB));
    float burstR = mix(1.20, 8.6, pow(tB, 0.62)) + (b1 - 0.5) * 0.48;
    float dB = r - burstR;
    float sweepArc = smoothstep(0.16, 0.68, b1 * 0.48 + ridge * 0.62);
    float shock = exp(-pow(dB / (dB > 0.0 ? 0.10 : 0.56), 2.0)) * sweepArc * smoothstep(1.18, 1.40, r);

    float specB = fract(u * 2.0 + tB * 0.6);
    vec3 burstCol = mix(uColGold * 1.18, uColCyan * 1.20, smoothstep(0.0, 0.42, specB));
    burstCol = mix(burstCol, uColMagenta * 1.22, smoothstep(0.42, 0.80, specB));
    burstCol = mix(burstCol, uColLime * 1.10, smoothstep(0.80, 1.0, specB));

    col += burstCol * shock * fadeB * 1.45;
    totalA += shock * fadeB;
  }

  // Act 3: Accelerating Implosion Ring + Razor Diamond Singularity Pinch right into detonation
  if (uCollapse > 0.14 && uFinale < 0.015) {
    float cEnv = smoothstep(0.14, 0.82, uCollapse) * (1.0 - smoothstep(0.0, 0.015, uFinale));
    float inR = mix(3.9, 0.14, uCollapse);
    float inRing = exp(-pow((r - inR) / mix(0.46, 0.18, uCollapse), 2.0)) * (0.52 + 0.58 * dryArc);
    // Razor-tight blinding diamond pinpoint (never a flat marshmallow circle!)
    float pinchCore = exp(-r * r * mix(6.5, 16.0, uPinch)) * (smoothstep(0.50, 1.0, uCollapse) * 1.45 + uPinch * 1.85);
    float pinchHalo = exp(-r * 1.85) * (smoothstep(0.55, 1.0, uCollapse) * 0.65 + uPinch * 0.85);
    float pinchBladeH = exp(-abs(rp.y) * 26.0) * exp(-abs(rp.x) / (1.8 + 3.4 * uPinch)) * uPinch;
    float pinchBladeV = exp(-abs(rp.x) * 28.0) * exp(-abs(rp.y) / (1.2 + 2.4 * uPinch)) * uPinch;
    vec3 hawkingCol = mix(uColGold, mix(uColCyan, uColMagenta, 0.5 + 0.5 * sin(ang * 3.0 + uTime * 8.0)), 0.55);
    col += hawkingCol * (inRing * cEnv * 1.40 + pinchHalo * 1.35)
         + vec3(1.0, 0.99, 0.94) * (pinchCore + (pinchBladeH + pinchBladeV) * 1.45)
         + uColCyan * exp(-abs(rp.y) * 14.0) * exp(-abs(rp.x - 1.2) * 0.6) * uPinch * 1.10
         + uColMagenta * exp(-abs(rp.y) * 14.0) * exp(-abs(rp.x + 1.2) * 0.6) * uPinch * 1.10;
    totalA += inRing * cEnv * 0.92 + pinchCore + pinchHalo * 0.72 + (pinchBladeH + pinchBladeV) * 0.90;
  }

  // Act 4: Dual Staggered Supernova Shockwaves + Radial Blast Speedlines (smooth cubic ease-out, spotless by 9.95s)
  if (uFinale > 0.002 && uFinale < 0.96 && uFinaleIntensity > 0.005) {
    float finScale = clamp(uFinaleIntensity, 0.0, 2.0);
    float quadEnv = 1.0 - smoothstep(8.4, 11.2, r);
    float organicWobble1 = sin(ang * 5.0 + uFinale * 4.0) * 0.14 + cos(ang * 9.0 - uFinale * 3.0) * 0.07;
    float organicWobble2 = cos(ang * 6.0 - uFinale * 5.0) * 0.12 + sin(ang * 10.0 + uFinale * 2.5) * 0.06;

    // Primary blazing white-gold -> rainbow supernova shockwave (alias-free smooth crest!)
    float t1 = clamp(uFinale / 0.72, 0.0, 1.0);
    float e1 = 1.0 - pow(1.0 - t1, 2.6);
    float fade1 = (1.0 - smoothstep(0.46, 0.98, t1)) * quadEnv * finScale;
    float r1 = mix(0.35, 10.2, e1) + organicWobble1;
    float d1 = r - r1;
    float wave1 = exp(-pow(d1 / (d1 > 0.0 ? 0.20 : 0.84), 2.0)) * (0.48 + 0.78 * dryArc);
    float crest1 = exp(-pow(d1 / 0.14, 2.0)) * 1.15;

    float spec1 = fract(u * 2.0 + r * 0.12 - t1 * 0.85);
    vec3 col1 = mix(uColGold * 1.25, uColCyan * 1.28, smoothstep(0.0, 0.34, spec1));
    col1 = mix(col1, uColMagenta * 1.28, smoothstep(0.34, 0.68, spec1));
    col1 = mix(col1, uColLime * 1.18, smoothstep(0.68, 1.0, spec1));
    col1 = mix(col1, vec3(1.0, 0.99, 0.94), clamp(crest1 * 0.78, 0.0, 0.92));

    col += col1 * (wave1 * 1.55 + crest1 * 0.85) * fade1;
    totalA += (wave1 + crest1 * 0.65) * fade1;

    // Secondary harmonic aftershock ring (0.085s behind primary for double-punch anime weight!)
    if (uFinale > 0.065) {
      float t2 = clamp((uFinale - 0.065) / 0.78, 0.0, 1.0);
      float e2 = 1.0 - pow(1.0 - t2, 2.4);
      float fade2 = smoothstep(0.0, 0.05, t2) * (1.0 - smoothstep(0.44, 0.96, t2)) * quadEnv * finScale;
      float r2 = mix(0.24, 8.6, e2) + organicWobble2;
      float d2 = r - r2;
      float wave2 = exp(-pow(d2 / (d2 > 0.0 ? 0.17 : 0.66), 2.0)) * (0.44 + 0.72 * ridge);
      vec3 col2 = mix(uColViolet * 1.25, uColCyan * 1.25, 0.5 + 0.5 * sin(ang * 3.0 - t2 * 5.0));
      col2 = mix(col2, uColGold * 1.22, smoothstep(0.55, 0.92, ridge));
      col += col2 * wave2 * fade2 * 1.38;
      totalA += wave2 * fade2 * 0.85;
    }

    // Blazing 360-degree radial impact burst rays at initial detonation (0..0.44s)
    if (uFinale < 0.38) {
      float tR = clamp(uFinale / 0.38, 0.0, 1.0);
      float eR = 1.0 - pow(1.0 - tR, 2.4);
      float raySpan = mix(1.4, 9.6, eR);
      float rayInner = mix(0.15, 3.8, tR);
      float rayRadEnv = smoothstep(rayInner, rayInner + 1.4, r) * (1.0 - smoothstep(raySpan * 0.55, raySpan, r)) * quadEnv;
      float burstPattern = pow(0.5 + 0.5 * sin(ang * 24.0 + 0.7), 6.0) * 0.75
                         + pow(0.5 + 0.5 * sin(ang * 37.0 - 1.3), 8.0) * 0.65;
      float rayFade = (1.0 - smoothstep(0.18, 1.0, tR)) * finScale;
      vec3 rayCol = mix(vec3(1.0, 0.99, 0.92), mix(uColCyan, uColMagenta, 0.5 + 0.5 * sin(ang * 4.0)), smoothstep(1.5, 6.5, r));
      float rayVal = burstPattern * rayRadEnv * rayFade * 1.45;
      col += rayCol * rayVal;
      totalA += rayVal * 0.78;
    }

    // Smooth central white-hot afterglow dissolving cleanly
    float tailStar = exp(-r * r * mix(1.4, 12.0, clamp(uFinale / 0.45, 0.0, 1.0)))
                   * (1.0 - smoothstep(0.04, 0.42, uFinale)) * 1.15 * finScale;
    col += vec3(1.0, 0.98, 0.92) * tailStar;
    totalA += tailStar;
  }

  if (totalA < 0.01) discard;
  gl_FragColor = vec4(min(col, vec3(2.2)), clamp(totalA, 0.0, 0.98));
}
`,
  },
  SupernovaStardust: {
    vertexShader: `
attribute vec4 aDir;
attribute vec4 aMeta;
attribute float aKind;
uniform float uTime;
uniform float uFinale;
varying vec2 vUv;
varying float vAlpha;
varying float vPal;
varying float vKind;
void main() {
  vUv = uv;
  vPal = aMeta.y;
  vKind = aKind;
  float lt = clamp(uFinale / max(aMeta.w, 0.2), 0.0, 1.0);
  float modelScale = max(length(modelMatrix[0].xyz), 0.0001);

  if (aKind > 0.5) {
    // High-velocity radial blast lances with smooth exponential cosmic drag (zero stall!)
    float dragCurve = (1.0 - exp(-4.2 * lt)) / 0.985004;
    float dist = aDir.w * dragCurve;
    vec3 center = aDir.xyz * dist;
    float speedFactor = exp(-3.2 * lt);
    vAlpha = smoothstep(0.0, 0.03, lt) * (1.0 - smoothstep(0.42, 0.96, lt));

    vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
    vec3 mvDir = (modelViewMatrix * vec4(aDir.xyz, 0.0)).xyz;
    float xyLen = length(mvDir.xy);
    vec2 rad2D = xyLen > 0.001 ? (mvDir.xy / xyLen) : vec2(1.0, 0.0);
    vec2 perp2D = vec2(-rad2D.y, rad2D.x);
    float foreshorten = clamp(xyLen, 0.25, 1.0);

    float lenSc = aMeta.x * (1.2 + 5.2 * speedFactor * foreshorten) * mix(1.0, 0.32, lt) * modelScale;
    float widSc = aMeta.x * (0.28 + 0.16 * speedFactor) * mix(1.0, 0.45, lt) * modelScale;
    mvCenter.xy += rad2D * (position.x * lenSc) + perp2D * (position.y * widSc);
    gl_Position = projectionMatrix * mvCenter;
  } else {
    // Twinkling 3D diamond stardust embers with silky cubic ease-out deceleration
    float easeOut = 1.0 - pow(1.0 - lt, 2.4);
    float dist = aDir.w * easeOut;
    vec3 center = aDir.xyz * dist;
    float drift = 0.48 * (1.0 - pow(1.0 - lt, 1.8));
    center.xy += vec2(-aDir.y, aDir.x) * drift;

    float twinkle = 0.58 + 0.42 * sin(uTime * 12.0 + aMeta.z);
    vAlpha = smoothstep(0.0, 0.05, lt) * (1.0 - smoothstep(0.48, 0.96, lt)) * twinkle;

    vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
    float sc = aMeta.x * mix(1.25, 0.34, lt) * modelScale;
    mvCenter.xy += position.xy * sc;
    gl_Position = projectionMatrix * mvCenter;
  }
}
`,
    fragmentShader: `
uniform float uFinaleIntensity;
uniform vec3 uColCyan;
uniform vec3 uColMagenta;
uniform vec3 uColGold;
uniform vec3 uColLime;
uniform vec3 uColViolet;
uniform vec3 uColOrange;
varying vec2 vUv;
varying float vAlpha;
varying float vPal;
varying float vKind;
void main() {
  if (vAlpha < 0.015 || uFinaleIntensity < 0.005) discard;
  float finScale = clamp(uFinaleIntensity, 0.0, 2.0);
  float finLum = mix(0.65, 1.35, clamp(finScale * 0.5, 0.0, 1.0));
  int idx = int(floor(vPal + 0.5));
  vec3 c = uColCyan;
  if (idx == 1) c = uColMagenta;
  else if (idx == 2) c = uColGold;
  else if (idx == 3) c = uColLime;
  else if (idx == 4) c = uColViolet;
  else if (idx == 5) c = uColOrange;

  if (vKind > 0.5) {
    float across = abs(vUv.y - 0.5) * 2.0;
    float spine = exp(-across * across * 16.0);
    float glow = exp(-across * across * 3.8) * 0.65;
    float along = smoothstep(0.0, 0.72, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float headHot = smoothstep(0.58, 0.92, vUv.x) * exp(-across * across * 10.0);
    vec3 col = mix(c * 1.35, vec3(1.0, 0.99, 0.93) * 1.65, clamp(headHot * 0.92 + spine * 0.45, 0.0, 1.0));
    float alpha = clamp((spine + glow) * along * vAlpha * finScale, 0.0, 0.98);
    if (alpha < 0.012) discard;
    gl_FragColor = vec4(col * finLum, alpha);
    return;
  }

  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  if (d > 1.0) discard;

  float core = exp(-d * d * 18.0);
  float crossSpark = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 2.4) + exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 2.4);
  float softBokeh = exp(-d * d * 3.8) * 0.45;

  vec3 col = vec3(1.0, 0.99, 0.95) * (core + crossSpark * 0.55) + c * (softBokeh + crossSpark * 0.55);
  float alpha = clamp((core + crossSpark * 0.55 + softBokeh) * vAlpha * finScale, 0.0, 0.96);
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col * 1.28 * finLum, alpha);
}
`,
  },
};
