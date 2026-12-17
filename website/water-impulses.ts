import { Vector4 } from "three";

// The same bounded set drives the pool normals, wet ground and planar ripple lessons.
const defaultCount = 6;
export function waterImpulses(count = defaultCount) {
  const points = Array.from({ length: count }, () => new Vector4(0, 0, 0, 0));
  const starts = Array.from({ length: count }, () => new Vector4(0, 0, 0, 0));
  const bends = Array.from({ length: count }, () => new Vector4(0, 0, 0, 0));
  let next = 0;
  return {
    uniform: { value: points },
    starts: { value: starts },
    bends: { value: bends },
    clear() {
      points.forEach(point => point.set(0, 0, 0, 0));
      starts.forEach(point => point.set(0, 0, 0, 0));
      bends.forEach(point => point.set(0, 0, 0, 0));
      next = 0;
    },
    snapshot() {
      const saved = points.map(point => point.clone()), savedStarts = starts.map(point => point.clone()), savedBends = bends.map(point => point.clone()), cursor = next;
      return () => {
        points.forEach((point, i) => point.copy(saved[i]));
        starts.forEach((point, i) => point.copy(savedStarts[i]));
        bends.forEach((point, i) => point.copy(savedBends[i]));
        next = cursor;
      };
    },
    add(x: number, y: number, time: number, amplitude = 1) {
      const index = next;
      points[index].set(x, y, time, amplitude);
      starts[index].set(x, y, time, 0);
      bends[index].set(0, 0, 0, 0);
      next = (next + 1) % count;
      return index;
    },
  };
}

export function createWaterContactField(count = defaultCount, segments = false) {
  return /* glsl */ `
uniform vec4 contactPoints[${count}];
${segments ? `uniform vec4 contactStarts[${count}];
uniform vec4 contactBends[${count}];` : ""}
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
    if (point.w == 0.${segments ? " || time - point.z >= 2." : ""}) continue;
    ${segments ? `
    vec3 start = contactStarts[i].xyz;
    vec4 bend = contactBends[i];
    vec3 end = point.xyz;
    vec2 segment = end.xy - start.xy;
    float along;
    if (bend.w > .5) {
      vec2 first = bend.xy - start.xy, second = end.xy - bend.xy;
      float a = clamp(dot(surface - start.xy, first) / max(dot(first, first), 1.e-10), 0., 1.);
      float b = clamp(dot(surface - bend.xy, second) / max(dot(second, second), 1.e-10), 0., 1.);
      vec2 da = surface - mix(start.xy, bend.xy, a), db = surface - mix(bend.xy, end.xy, b);
      if (dot(da, da) < dot(db, db)) { end = bend.xyz; along = a; }
      else { start = bend.xyz; along = b; }
    } else {
      along = clamp(dot(surface - start.xy, segment) / max(dot(segment, segment), 1.e-10), 0., 1.);
    }
    float age = time - mix(start.z, end.z, along);
    vec2 delta = surface - mix(start.xy, end.xy, along);`
      : `float age = time - point.z;
    vec2 delta = surface - point.xy;`}
    if (age < 0. || age >= 2.) continue;
    float radius = length(delta);
    // Both Gaussian packets are negligible outside this radius. Preserve the
    // pool's original cutoff and use eight standard deviations for point taps.
    if (radius > .217 * age + ${segments ? "4." : "8."} * (.035 + .013 * age)) continue;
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
}

export const waterContactField = createWaterContactField();
