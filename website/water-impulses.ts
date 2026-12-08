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
// xy is the radial surface slope, z the signed crest/trough intensity.
vec3 contactField(vec2 surface, float time) {
  vec3 result = vec3(0.);
  for (int i = 0; i < ${count}; ++i) {
    vec4 point = contactPoints[i];
    float age = time - point.z;
    if (point.w == 0. || age < 0. || age >= 2.) continue;
    vec2 delta = surface - point.xy;
    float distanceToSource = length(delta);
    float front = .018 + .24 * age;
    float offset = distanceToSource - front;
    float envelope = exp(-offset * offset / (.00026 + age * .00019))
        * (1. - smoothstep(.3, 2., age)) * point.w;
    float phase = offset * 165.;
    result.xy += delta / max(distanceToSource, .0001) * sin(phase) * envelope;
    result.z += cos(phase) * envelope;
  }
  return result;
}`;
