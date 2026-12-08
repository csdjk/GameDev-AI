import { Vector4 } from "three";

// The same bounded set drives the pool normals, wet ground and planar ripple lessons.
const count = 6;
export function waterImpulses() {
  const points = Array.from({ length: count }, () => new Vector4(0, 0, 0, 0));
  let next = 0;
  return {
    uniform: { value: points },
    snapshot() {
      const saved = points.map(point => point.clone()), cursor = next;
      return () => {
        points.forEach((point, i) => point.copy(saved[i]));
        next = cursor;
      };
    },
    add(x: number, y: number, time: number, amplitude = 1) {
      points[next].set(x, y, time, amplitude);
      next = (next + 1) % count;
    },
  };
}

export const waterContactField = /* glsl */ `
uniform vec4 contactPoints[${count}];
// A travelling wave packet returns height and radial slope (scaled by wave number).
vec2 waterPacket(float radius, float age, float groupSpeed, float crestSpeed, float k, float width) {
  float offset = radius - groupSpeed * age;
  float spread = width + .013 * age;
  float x = offset / spread;
  float phase = k * (radius - crestSpeed * age);
  float envelope = exp(-.5 * x * x);
  float height = cos(phase);
  return envelope * vec2(height, -sin(phase) - x * height / (k * spread));
}

// xy tilts the surface normal; z is the signed water height.
vec3 contactField(vec2 surface, float time) {
  vec3 result = vec3(0.);
  for (int i = 0; i < ${count}; ++i) {
    vec4 point = contactPoints[i];
    float age = time - point.z;
    if (point.w == 0. || age < 0. || age >= 2.) continue;
    vec2 delta = surface - point.xy;
    float radius = length(delta);
    // A smooth central dip responds even when the preview is paused on the tap.
    float core = radius / .019;
    float dip = exp(-.5 * core * core - 9. * age);
    // The longer swell leads; shorter, weaker ripples trail behind and spread out.
    vec2 wave = waterPacket(radius, age, .217, .249, 105., .035)
              + .34 * waterPacket(radius, age, .155, .182, 165., .026);
    wave *= smoothstep(0., .16, age);
    float damping = point.w * inversesqrt(1. + 10. * radius) * (1. - smoothstep(.6, 2., age));
    vec2 radial = delta / max(radius, .00001);
    result.xy -= radial * (wave.y + core * dip) * damping * smoothstep(0., .006, radius);
    result.z += (wave.x - dip) * damping;
  }
  return result;
}`;
