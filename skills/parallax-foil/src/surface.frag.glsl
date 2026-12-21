uniform sampler2D plate;
uniform bool exporting;
varying vec2 st;

void main() {
  vec2 x = dFdx(st), y = dFdy(st);
  vec4 c = texture2D(plate, st, -.55);
  if (c.a < .002) discard;
  vec4 l = texture2D(plate, st - x);
  vec4 r = texture2D(plate, st + x);
  vec4 u = texture2D(plate, st - y);
  vec4 d = texture2D(plate, st + y);
  float solid = smoothstep(.94, 1., min(c.a, min(min(l.a, r.a), min(u.a, d.a))));
  vec3 detail = c.rgb - .25 * (l.rgb + r.rgb + u.rgb + d.rgb);
  vec3 ink = clamp((c.rgb + solid * clamp(.55 * detail, -.068, .068)) / c.a, 0., 1.);
  // Map the authored display values to a bounded scene radiance before the
  // common studio grading, keeping deep blacks and a little highlight headroom.
  vec3 linearInk = ink * (.068 + .30 * ink) / (1.15 - ink);
  gl_FragColor = vec4(exporting ? ink : linearInk, c.a);
}
