// Horizontal cylindrical perspective with a rectilinear rendering as its input.
export const paniniProjectionGLSL = /* glsl */ `
  uniform vec2 paniniParameters;
  vec2 paniniSourceUV(vec2 uv, vec2 halfFovTangent) {
    float d = paniniParameters.x;
    if (d <= 0.) return uv;
    float edgeCos = inversesqrt(1. + halfFovTangent.x * halfFovTangent.x);
    float fit = (1. + d) * edgeCos / (d + edgeCos);
    vec2 plane = (2. * uv - 1.) * halfFovTangent * mix(1., fit, paniniParameters.y);

    // Invert x = (1 + d) sin(phi) / (d + cos(phi)) on the front hemisphere.
    float x = plane.x / (1. + d);
    float x2 = x * x;
    float cosPhi = (sqrt(max(0., 1. + (1. - d*d) * x2)) - d*x2) / (1. + x2);
    if (cosPhi <= 0.) return vec2(-1.);
    float inverseScale = (d + cosPhi) / ((1. + d) * cosPhi);
    return .5 + .5 * plane * inverseScale / halfFovTangent;
  }
`;
