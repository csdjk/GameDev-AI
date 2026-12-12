import { Matrix3, Vector3 } from "three";

const rgbToXYZ = new Matrix3().set(
  .4124564, .3575761, .1804375,
  .2126729, .7151522, .0721750,
  .0193339, .1191920, .9503041,
);
const bradford = new Matrix3().set(
   .8951,  .2664, -.1614,
  -.7502, 1.7135,  .0367,
   .0389, -.0685, 1.0296,
);
const rgbToLMS = new Matrix3().multiplyMatrices(bradford, rgbToXYZ);
const lmsToRGB = rgbToLMS.clone().invert();

function daylightUV(kelvin: number) {
  // CIE daylight locus in xy, followed by the 1960 UCS transform.
  const r = 1000 / kelvin;
  const x = kelvin < 7000
    ? .244063 + .09911*r + 2.9678*r*r - 4.607*r*r*r
    : .237040 + .24748*r + 1.9018*r*r - 2.0064*r*r*r;
  const y = -3*x*x + 2.87*x - .275;
  const d = -2*x + 12*y + 3;
  return {u: 4*x/d, v: 6*y/d};
}

function coneResponse(u: number, v: number) {
  const d = 2*u - 8*v + 4;
  const x = 3*u/d, y = 2*v/d;
  return new Vector3(x/y, 1, (1-x-y)/y).applyMatrix3(bradford);
}
const reference = daylightUV(6504);
const sourceLMS = coneResponse(reference.u, reference.v);

export const studioWhiteBalanceGLSL = /* glsl */ `
  uniform bool useWhiteBalance;
  uniform mat3 whiteBalanceMatrix;
  vec3 studioWhiteBalance(vec3 linearRGB) {
    return useWhiteBalance ? max(whiteBalanceMatrix * linearRGB, vec3(0.)) : linearRGB;
  }
`;

export function createStudioWhiteBalance() {
  const uniforms = {useWhiteBalance: {value: false}, whiteBalanceMatrix: {value: new Matrix3()}};
  let warmth = 0, tint = 0;
  function sync() {
    const active = warmth !== 0 || tint !== 0;
    uniforms.useWhiteBalance.value = active;
    const matrix = uniforms.whiteBalanceMatrix.value;
    if (!active) { matrix.identity(); return; }
    const inverseD65 = 1/6504;
    const endpoint = warmth >= 0 ? 4000 : 11000;
    const kelvin = 1 / (inverseD65 + Math.abs(warmth) * (1/endpoint - inverseD65));
    const uv = daylightUV(kelvin);
    // A positive tint moves across the locus toward magenta, independently of warmth.
    const before = daylightUV(kelvin-1), after = daylightUV(kelvin+1);
    const du = after.u-before.u, dv = after.v-before.v;
    const delta = .024*tint/Math.hypot(du,dv);
    const ratio = coneResponse(uv.u-dv*delta, uv.v+du*delta).divide(sourceLMS);
    matrix.set(ratio.x,0,0, 0,ratio.y,0, 0,0,ratio.z);
    matrix.premultiply(lmsToRGB).multiply(rgbToLMS);
  }
  return {
    uniforms,
    controls: {
      temperature: {initial: 0, apply(value: number) { warmth = value; sync(); }},
      tint: {initial: 0, apply(value: number) { tint = value; sync(); }},
    },
    active: () => uniforms.useWhiteBalance.value,
  };
}
