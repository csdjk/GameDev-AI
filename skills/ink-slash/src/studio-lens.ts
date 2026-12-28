import { Vector2 } from "three";

// Supply studioLensSource(uv) in linear light. Filters sample the actual resolved
// image; grain is applied after display encoding and stays out of temporal history.
export const studioLensGLSL = /* glsl */ `
uniform vec2 lensTexel;
uniform float lensScale;
uniform float lensVignette, lensFringe, lensGrain, lensBarrel, lensSharpness, lensTime;
vec3 studioLensSource(vec2 uv);

vec2 studioLensUV(vec2 uv) {
  if (lensBarrel == 0.) return uv;
  vec2 centered = uv - .5;
  vec2 extent = 1. / lensTexel;
  #ifdef LENS_SQUEEZE
    extent*=exp2(vec2(lensSqueeze,-lensSqueeze));
  #endif
  vec2 radial = 2. * centered * normalize(extent);
  float k = lensBarrel * .48;
  // Fit the image in-frame in both directions without smearing clamped edge texels.
  return .5 + centered / lensScale * (1. + k * dot(radial, radial)) / (1. + max(k, 0.));
}

vec3 studioLensFilter(vec2 uv, vec3 color) {
  vec3 source = color;
  if (lensSharpness > 0.) {
    vec3 neighbours = .25 * (
      studioLensSource(uv + vec2(lensTexel.x*lensScale, 0.)) + studioLensSource(uv - vec2(lensTexel.x*lensScale, 0.)) +
      studioLensSource(uv + vec2(0., lensTexel.y*lensScale)) + studioLensSource(uv - vec2(0., lensTexel.y*lensScale)));
    // Bound undershoot/overshoot at HDR silhouettes and preserve the zero-strength input.
    vec3 limit = .35 * max(color, vec3(.03));
    #ifdef DETAIL_THRESHOLD
      float delta=abs(dot(color-neighbours,vec3(.2126,.7152,.0722)));
      float gate=smoothstep(detailThreshold,detailThreshold*2.+.002,delta);
      color+=gate*lensSharpness*clamp(2.*(color-neighbours),-limit,limit);
    #else
      color += lensSharpness * clamp(2. * (color - neighbours), -limit, limit);
    #endif
  }
  if (lensFringe > 0.) {
    vec2 radial = (uv - .5) / lensTexel;
    float r2 = 4. * dot(radial, radial) / dot(1. / lensTexel, 1. / lensTexel);
    vec2 offset = radial * inversesqrt(max(dot(radial,radial), .00001)) * r2 * lensFringe * lensTexel;
    color.r += studioLensSource(uv + offset).r - source.r;
    color.b += studioLensSource(uv - offset).b - source.b;
  }
  return max(color, vec3(0.));
}

float studioVignette(vec2 uv) {
  return 1. - lensVignette * smoothstep(.13*lensScale, .72*lensScale, length((uv - .5) * vec2(1.08,.94)));
}

vec3 studioFilmGrain(vec3 color, vec2 pixel) {
  if (lensGrain == 0.) return color;
  float frame = mod(floor(lensTime * 24.), 1024.);
  vec2 p = floor(pixel/lensScale) + frame * vec2(17.,37.);
  float n1 = fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715))));
  float n2 = fract(52.9829189 * fract(dot(p.yx + 31.7, vec2(.06711056,.00583715))));
  float y = clamp(dot(color, vec3(.2126,.7152,.0722)), 0., 1.);
  float response = .25 + .75 * sqrt(max(4. * y * (1. - y), 0.));
  #ifdef GRAIN_CHROMA
    // Correlated luminance with independent dye fluctuations. Keep black
    // and white areas still while fine texture lives in the midtones.
    float dye=fract(52.9829189*fract(dot(p+7.49,vec2(.049191,.071324))));
    vec3 rgb=vec3(n1-n2,dye-n1,n2-dye);
    vec3 grain=mix(vec3(n1-n2),rgb,grainChroma*.61);
    return color+grain*lensGrain*.15*response*smoothstep(.0,.16,4.*y*(1.-y));
  #else
    return color + vec3((n1 - n2) * lensGrain * .125 * response);
  #endif
}
`;

export function createStudioLens(vignetteInitial: number) {
  const uniforms = {
    lensScale: { value: 1 },
    lensTexel: { value: new Vector2(1, 1) },
    lensVignette: { value: vignetteInitial },
    lensFringe: { value: 0 },
    lensGrain: { value: 0 },
    lensBarrel: { value: 0 },
    lensSharpness: { value: 0 },
    lensTime: { value: 0 },
  };
  const setting = (uniform: { value: number }) => ({
    initial: uniform.value, apply(value: number) { uniform.value = value; },
  });
  return {
    uniforms,
    controls: {
      vignette: setting(uniforms.lensVignette),
      chromaticAberration: setting(uniforms.lensFringe),
      grain: setting(uniforms.lensGrain),
      lensDistortion: setting(uniforms.lensBarrel),
      sharpen: setting(uniforms.lensSharpness),
    },
    active: () => uniforms.lensVignette.value !== 0 || uniforms.lensFringe.value !== 0 ||
      uniforms.lensGrain.value !== 0 || uniforms.lensBarrel.value !== 0 || uniforms.lensSharpness.value !== 0,
  };
}
