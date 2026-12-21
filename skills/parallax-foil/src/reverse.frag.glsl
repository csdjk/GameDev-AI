varying vec2 st, view;
uniform sampler2D art, finishMap;
uniform bool exporting;
uniform float depth, foil, sparkle, outline, bloom, pulse;
uniform vec2 wave;

// The lacquer, bone and metal remain registered. Only the vermilion print
// slides behind them. Clip both ends at the rail without bending the stroke.
vec3 slash(vec3 ink, vec2 layers) {
  vec2 uv = st - view * vec2(.092, .06133) * depth;
  vec2 margin = min(st, 1. - st) * vec2(1., 1.5);
  vec2 sourceMargin = min(uv, 1. - uv) * vec2(1., 1.5);
  float pigment = texture2D(finishMap, uv, -.35).r * smoothstep(.005, .015, min(sourceMargin.x, sourceMargin.y));
  float exposed = smoothstep(.014, .022, min(margin.x, margin.y)) * (1. - min(1., layers.g * (255. / 128.)));
  // Preserve the ink shadow where the left temple dissolves into the ground.
  vec2 temple = (st - vec2(.386, .427)) * vec2(9., 11.);
  exposed *= 1. - .88 * exp2(-dot(temple, temple));
  ink += vec3(1., .046, .028) * ((pigment - layers.r) * exposed);

  // Fine directional rulings and two orders of reflection track the brush.
  vec2 p = (uv - .5) * vec2(1., 1.5);
  float along = dot(p, vec2(.64, .77));
  float across = dot(p, vec2(-.77, .64));
  float angle = dot(view, vec2(1.36, -.91));
  float sweep = along + .23 * across + angle;
  float groove = 198. * across + 6. * along * along;
  float etch = cos(6.283185 * groove) * (1. - smoothstep(.27, .55, fwidth(groove)));
  float band = sin(3.9 * sweep - .4);
  float flash = exp2(-19. * band * band);
  vec3 spectrum = .5 + .5 * cos(6.283185 * (1.63 * sweep + .37 * across + .39 * angle
                                        + vec3(0., .68, .34)));
  float tilt = smoothstep(.025, .43, length(view));
  float energy = foil * exposed * min(1., 2.65 * pigment) * (.075 + .925 * tilt);
  vec3 foilColor = mix(vec3(1., .105, .02), spectrum, .58 + .32 * flash);
  return ink + (1. - ink) * foilColor * energy * (.15 + .075 * etch + .52 * flash);
}

void main() {
  vec3 ink = texture2D(art, st, -.35).rgb;
  vec4 layers = texture2D(finishMap, st, -.35);
  float gilt = smoothstep(.04, .19, ink.g - ink.b) * smoothstep(.14, .54, ink.r)
             * smoothstep(.025, .14, ink.r - ink.g);
  ink = clamp(slash(ink, layers.rg), 0., 1.);

  vec2 path = (layers.ba * 255. - 128.) / 127.;
  float weight = length(path);
  vec2 direction = path / max(.001, weight);
  float head = max(0., dot(direction, wave));
  float tail = max(0., dot(direction, mat2(.94, -.342, .342, .94) * wave));
  float runner = 2.35 * pow(head, 42.) + .67 * pow(tail, 6.);
  float bone = min(1., layers.g * (255. / 128.));
  float goldCore = smoothstep(.24, .9, weight) * bone * smoothstep(.015, .22, ink.r);
  // Warm the ivory underneath the travelling highlight so the filament
  // remains gold even where the horn is already nearly white.
  float leaf = 1. - exp2(-outline * goldCore * (.28 + .84 * runner));
  ink = mix(ink, vec3(1., .60, .13), .69 * leaf);
  float glint = pow(.5 + .5 * cos(dot(st, vec2(7., -10.)) + dot(view, vec2(11., 8.))), 13.);
  vec3 emission = vec3(1., .59, .12) * foil * sparkle * (.045 + .51 * glint) * gilt;
  emission += outline * runner * (vec3(1., .58, .10) * goldCore * (.67 + .57 * gilt)
            + vec3(1., .36, .035) * bloom * .42 * weight * (.20 + .8 * bone));

  // Only the orange slits breathe. The wider mip supplies a soft amber halo.
  float eye = max(0., (layers.g * 255. - 128.) / 127.);
  float haze = max(0., (texture2D(finishMap, st, 2.6).g * 255. - 128.) / 127.);
  emission += pulse * (vec3(1.65, .53, .042) * eye + vec3(.93, .18, .007) * haze * bloom);

  vec3 linearInk = ink * (.068 + .30 * ink) / (1.15 - ink);
  // The blind emboss is only a few code values above the lacquer. Keep it
  // above the toe of the studio tone curve without whitening the shadows.
  vec3 grain = max(vec3(0.), ink - .006);
  linearInk += .003 + .30 * grain / (1. + 118. * grain * grain);
  vec3 proof = ink + (1. - ink) * (1. - exp2(-1.45 * emission));
  gl_FragColor = vec4(exporting ? proof : linearInk + emission, 1.);
}
