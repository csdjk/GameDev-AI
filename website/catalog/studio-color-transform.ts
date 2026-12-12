import { Matrix3, Vector3, Vector4 } from "three";

export type StudioColorStudy =
  | { type: "channel-mixer"; matrix: readonly number[] }
  | { type: "lift-gamma-gain"; lift: readonly number[]; gamma: readonly number[]; gain: readonly number[] }
  | { type: "color-curves"; channel: "master" | "red" | "green" | "blue"; points: readonly number[] };

// PCHIP slopes in units of one knot interval. These tangents prevent overshoot
// and are also used by the inspector when it draws the curve over the knots.
function curveSlopes(points: readonly number[]) {
  const [a,b,c] = points;
  const d0 = a, d1 = b-a, d2 = c-b, d3 = 1-c;
  function endpoint(first: number, second: number) {
    const slope = (3*first - second) * .5;
    if (slope * first <= 0) return 0;
    return Math.sign(first) === Math.sign(second) ? slope
      : Math.sign(first)*Math.min(Math.abs(slope), 3*Math.abs(first));
  }
  const middle = (l: number,r: number) => l*r <= 0 ? 0 : 2*l*r/(l+r);
  return [endpoint(d0,d1), middle(d0,d1), middle(d1,d2), middle(d2,d3), endpoint(d3,d2)];
}

export function sampleStudioCurve(x: number, points: readonly number[]) {
  if (x <= 0 || x >= 1) return x;
  const knots = [0, ...points, 1], slopes = curveSlopes(points);
  const i = Math.floor(4*x), t = 4*x-i, s = 1-t;
  return s*s*((1+2*t)*knots[i]+t*slopes[i]) + t*t*((3-2*t)*knots[i+1]-s*slopes[i+1]);
}

export const studioStudyGLSL = /* glsl */ `
  #if defined(STUDIO_CHANNEL_MIXER) || defined(STUDIO_LIFT_GAMMA_GAIN) || defined(STUDIO_COLOR_CURVES)
    uniform bool studyColorEnabled;
  #endif
  #ifdef STUDIO_CHANNEL_MIXER
    uniform mat3 studyMixer;
  #elif defined(STUDIO_LIFT_GAMMA_GAIN)
    uniform vec3 studyLift, studyInverseGamma, studyGain;
  #elif defined(STUDIO_COLOR_CURVES)
    uniform int studyCurveChannel;
    uniform vec3 studyCurveKnots;
    uniform vec4 studySlopeA, studySlopeB;
    float applyStudyCurve(float x) {
      if (x <= 0. || x >= 1.) return x;
      vec4 a = vec4(0.,studyCurveKnots), b = vec4(studyCurveKnots,1.);
      int i = int(floor(4.*x));
      float t = 4.*x-float(i), s = 1.-t;
      return s*s*((1.+2.*t)*a[i]+t*studySlopeA[i]) + t*t*((3.-2.*t)*b[i]-s*studySlopeB[i]);
    }
  #endif
  vec3 studioStudyGrade(vec3 c) {
    #ifdef STUDIO_CHANNEL_MIXER
      if (studyColorEnabled) c = max(studyMixer * c, vec3(0.));
    #elif defined(STUDIO_LIFT_GAMMA_GAIN)
      if (studyColorEnabled) {
        vec3 base = max(c*studyGain + studyLift*clamp(1.-c,0.,1.), vec3(0.));
        c = pow(base, studyInverseGamma);
      }
    #elif defined(STUDIO_COLOR_CURVES)
      if (studyColorEnabled) {
        if (studyCurveChannel == 0 || studyCurveChannel == 1) c.r = applyStudyCurve(c.r);
        if (studyCurveChannel == 0 || studyCurveChannel == 2) c.g = applyStudyCurve(c.g);
        if (studyCurveChannel == 0 || studyCurveChannel == 3) c.b = applyStudyCurve(c.b);
      }
    #endif
    return c;
  }
`;

export function createStudioColorStudy(slug: string) {
  const define = {
    "channel-mixer": "STUDIO_CHANNEL_MIXER",
    "lift-gamma-gain": "STUDIO_LIFT_GAMMA_GAIN",
    "color-curves": "STUDIO_COLOR_CURVES",
  }[slug];
  if (!define) return;
  const identity = new Matrix3();
  const uniforms = {
    studyColorEnabled: {value: false}, studyMixer: {value: new Matrix3()},
    studyLift: {value: new Vector3()}, studyInverseGamma: {value: new Vector3(1,1,1)},
    studyGain: {value: new Vector3(1,1,1)}, studyCurveChannel: {value: 0},
    studyCurveKnots: {value: new Vector3(-1,-1,-1)},
    studySlopeA: {value: new Vector4()}, studySlopeB: {value: new Vector4()},
  };
  return {
    define, uniforms,
    sync(state?: StudioColorStudy) {
      uniforms.studyColorEnabled.value = !!state && state.type === slug;
      if (!state || state.type !== slug) return;
      if (state.type === "channel-mixer") {
        const m = state.matrix;
        uniforms.studyMixer.value.set(m[0],m[1],m[2],m[3],m[4],m[5],m[6],m[7],m[8]);
        uniforms.studyColorEnabled.value = !uniforms.studyMixer.value.equals(identity);
      } else if (state.type === "lift-gamma-gain") {
        uniforms.studyLift.value.fromArray(state.lift);
        uniforms.studyGain.value.fromArray(state.gain);
        // Bypass a neutral grade exactly. Even pow(x, 1) can round differently on the GPU.
        uniforms.studyColorEnabled.value = uniforms.studyLift.value.lengthSq() !== 0 ||
          state.gamma.some(v => v !== 1) || state.gain.some(v => v !== 1);
        const [r,g,b] = state.gamma;
        uniforms.studyInverseGamma.value.set(1/Math.max(.001,r), 1/Math.max(.001,g), 1/Math.max(.001,b));
      } else {
        const channels = {master:0,red:1,green:2,blue:3};
        uniforms.studyCurveChannel.value = channels[state.channel];
        const p = state.points, knots = uniforms.studyCurveKnots.value;
        uniforms.studyColorEnabled.value = p[0] !== .25 || p[1] !== .5 || p[2] !== .75;
        if (knots.x === p[0] && knots.y === p[1] && knots.z === p[2]) return;
        knots.fromArray(p);
        const m = curveSlopes(p);
        uniforms.studySlopeA.value.fromArray(m);
        uniforms.studySlopeB.value.fromArray(m,1);
      }
    },
  };
}
