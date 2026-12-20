uniform sampler2D art, background, repair, masks, lightMask, phaseMap;
uniform float foil, sparkle, outline, depth, distanceToPrint, seconds;
uniform bool composite;
varying vec3 point;
layout(location=1) out vec4 emission;

const vec3 weights = vec3(.25,.62,.13);
const vec2 aspect = vec2(1., 1.5);

// Seeds live on the print. Changing the view can never rearrange the flakes.
vec3 random3(vec2 id) {
  vec3 p = fract(id.xyx * vec3(.1031, .11369, .13787));
  p += dot(p, p.yzx + 19.19);
  return fract((p.xxy + p.yzz) * p.zyx);
}

vec3 spectrum(float x) {
  return .53 + .47 * cos(6.283185 * (x + vec3(0., .67, .34)));
}

float spot(float d) {
  return exp2(-d*d);
}

// Irregular mirror chips etched in the sky. Give each facet a fixed normal
// and a different dispersion, without outlining the cells.
vec3 facet(vec2 p) {
  vec2 q = mat2(.84, -.54, .54, .84) * p * vec2(38., 76.);
  vec2 f = fract(q);
  vec3 chosen = vec3(0.);
  float nearest = 3.;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 offset = vec2(i, j);
      vec3 seed = random3(floor(q) + offset);
      vec2 delta = offset + .08 + .84 * seed.xy - f;
      float d = dot(delta, delta);
      if (d < nearest) {
        chosen = seed;
        nearest = d;
      }
    }
  }
  return chosen - .5;
}

float glitter(vec2 p, vec2 eye) {
  vec2 grid = mat2(.93969, -.34202, .34202, .93969) * p * 53.;
  vec3 flake = random3(floor(grid));
  vec2 d = abs(fract(grid) - .5 - (flake.xy - .5) * .57);
  float width = max(.056, .61 * fwidth(grid.x));
  float core = spot(length(d) / width);
  float ray = spot(min(d.x,d.y) / (.62 * width)) * spot(max(d.x,d.y) * 4.);
  float angle = fract(16. * flake.x + flake.y);
  float glint = spot((angle - .5 + dot(eye, vec2(.55, -.61))) * 8.);
  float coverage = (.02 + .75 * sparkle) * (seconds >= 0. ? .48 : 1.);
  float visible = smoothstep(1. - coverage, 1., flake.z);
  return sparkle * visible * glint * (5.4 * core + 2.1 * ray * smoothstep(.82, 1., flake.z));
}

// A second, sparse set of diamond-cut flakes. The outer rays stay warm as
// the small, mirror-like core catches the light.
float star(vec2 p, vec2 eye) {
  vec2 grid = p * 17.;
  vec3 seed = random3(floor(grid) + vec2(17., 32.));
  vec2 d = abs(fract(grid) - .5 - (seed.xy - .5) * .41);
  float px = max(fwidth(grid.x), fwidth(grid.y));
  float radius = max(.047, px * .74);
  float a = fract(seed.x * 11. + seed.y * 7.) - .5;
  float mirror = spot((a + dot(eye, vec2(.81, -.66))) * 6.8);
  #ifndef FIGURE_PLATE
    // Only modulate the fixed star's radiance. Vary the onset, decay and
    // peak per flash, and keep both ends of each cycle dark.
    if (seconds >= 0.) {
      float cycle = seconds * (.23 + .31 * seed.x) + seed.y * 7.;
      vec3 event = random3(vec2(floor(cycle), seed.z * 93. + seed.x));
      float t = (fract(cycle) - .43 * event.x) / (.21 + .29 * event.y);
      float flash = smoothstep(0., .21, t) * (1. - smoothstep(.23, 1., t));
      mirror = .035 * mirror + (.72 + .94 * mirror) * (.36 + 1.36 * event.z) * flash;
      radius *= 1.08;
    }
  #endif
  float diamond = spot((d.x + .72 * d.y) / (1.64 * radius));
  float rays = spot(d.x / (.49 * radius)) * spot(d.y * 4.4)
             + spot(d.y / (.44 * radius)) * spot(d.x * 6.5);
  // Thin the fixed star field without dimming the brightest flashes or
  // changing their positions. The static print retains its original finish.
  float coverage = (.25 + .46 * sparkle) * (seconds >= 0. ? .28 : 1.);
  return sparkle * smoothstep(1. - coverage, 1., seed.z) * mirror * (diamond + .86 * rays);
}

// The reflector is fixed in card space. Different sections of the cut catch
// it as the viewer changes direction. Never outline the rectangular crop.
float gilding(vec2 tex, vec2 source, vec2 eye, float stroke) {
  if (stroke == 0. || outline == 0. || foil == 0.) return 0.;
  vec2 p = (tex - .5) * aspect;
  float u = dot(p, vec2(.89, -.54)) + dot(eye, vec2(1.42, .96));
  float v = dot(p, vec2(.43, .86)) + dot(eye, vec2(-.86, 1.36));
  float sweep = spot(2.6 * sin(4.7 * u)) + .79 * spot(3.2 * sin(5.2 * (v - .14)));
  float exposure = .10 + 1.48 * sweep;
  #ifdef FIGURE_PLATE
    // Bright along the outer horns, finer where strands overlap one another.
    float crown = smoothstep(.79, .89, tex.y);
    exposure += crown * (1.62 * spot((u - .08) * 8.) + .21);
    exposure *= 1. - .38 * smoothstep(.6, .77, tex.x) * (1. - crown);
  #elif defined(BLADE_PLATE)
    exposure = .23 + 1.7 * spot((tex.x - .6 + dot(eye,vec2(.94,.72))) * 5.);
  #elif defined(CHIPS_PLATE)
    exposure *= .86;
  #endif
  exposure *= smoothstep(.007, .14, length(eye));
  if (seconds >= 0.) {
    vec4 arc = textureLod(phaseMap, source, 0.);
    float phase = arc.r - .215 * seconds - .09;
    float weight = arc.a;
    #ifdef BLADE_PLATE
      phase = arc.g - .287 * seconds - .43;
      weight = .96;
    #elif defined(CHIPS_PLATE)
      phase = arc.b - .32 * seconds;
      weight = .50;
    #endif
    // Short hot leading edge, broader amber tail on the same arc.
    float d = fract(phase + .5) - .5;
    float pulse = 2.7 * spot(76. * d) + 1.18 * spot(22. * (d + .014))
                + .54 * spot(10. * (d + .086));
    exposure = .075 + .68 * exposure / (1. + .78 * exposure) + weight * pulse;
  }
  #ifdef FIGURE_PLATE
    exposure *= smoothstep(.22,.37,tex.y) * smoothstep(.024,.095,min(tex.x, 1.-tex.x));
  #endif
  return stroke * exposure * outline * min(1.25, foil);
}

// Coated paper and polished metal share the lamp, but diverge in roughness,
// diffraction and where they pick up its reflection.
vec3 finish(vec3 ink, vec2 tex, vec2 eye, float enamel, float silver, out vec3 glow) {
  glow = vec3(0.);
  float tilt = smoothstep(.008, .17, length(eye));
  if ((tilt == 0. && seconds < 0.) || foil == 0.) return ink;

  vec2 p = (tex - .5) * aspect;
  float u = dot(p, vec2(.87, -.49)) + dot(eye, vec2(1.28, .91));
  float v = dot(p, vec2(.49, .87)) + dot(eye, vec2(-.78, 1.23));
  float beam = spot((u - .09) * 4.2) + .73 * spot((u + .68) * 6.7) + .64 * spot((u - .81) * 6.4);
  float phase = 1.33 * u + .41 * v + .13;
  float light = .1 + .48 * beam;
  float glint = .0;
  float flecks = glitter(p, eye);
  float stars = star(p, eye);

  #if defined(BACKGROUND_PLATE) || defined(CHIPS_PLATE)
    vec3 cut = facet(p);
    float flash = spot((v + .82 * cut.x) * 7.) + spot((u - .16 + .56 * cut.y) * 9.);
    // Concentric grooves follow the red corona. Filter out frequencies the
    // current preview can't resolve instead of leaving a moire pattern.
    float r = length((tex - vec2(.518,.91)) * aspect);
    float etch = 111. * r;
    float ruling = .5 + .5 * cos(6.283185 * etch) * (1. - smoothstep(.28,.55,fwidth(etch)));
    phase += .31 * cut.z + .36 * r;
    light = .014 + (.28 + .24 * ruling + .32 * cut.z) * beam + .59 * flash;
    glint = .15 * flash * beam + .105 * ruling * beam;
    #ifdef CHIPS_PLATE
      glint += .26 * beam + .78 * spot((v - .38 * cut.z) * 5.);
      light += .16;
    #endif
  #elif defined(BLADE_PLATE)
    float line = tex.x - .61 + dot(eye, vec2(.79, .65));
    float edge = tex.y - .157 * tex.x;
    phase = line * 1.48 + edge * 3.3 + .21;
    light = .045 + .87 * spot(line * 6.6) + .37 * spot((line - .35) * 11.);
    glint = 1.94 * spot(line * 39.) + .33 * spot(line * 9.);
    glint += .42 * spot((edge - .108) * 128.) * beam;
  #elif defined(FRAME_PLATE)
    // Directional bevel on the ink strokes, independent of the sky pattern.
    float value = dot(ink, weights);
    float bevel = clamp(dFdx(value) + dFdy(value), -.65, .65);
    phase = 1.16 * u - .58 * v + .2 * bevel;
    light = .23 + .59 * beam + .31 * bevel;
    glint = .92 * spot((u - .12) * 17.) + .51 * max(0., bevel) + .23 * beam;
    silver *= .14 + .86 * beam;
  #else
    light *= .68 + .47 * silver;
    glint = .29 * silver * spot((u - .1) * 10.);
    flecks *= .3;
    stars *= .18;
  #endif

  float warmth = .5 + .5 * sin(7.2 * v + 3. * u);
  vec3 gold = mix(vec3(1.,.40,.095), vec3(1.,.81,.26), warmth);
  vec3 band = mix(spectrum(phase), gold, .04 + .12 * beam);
  float amount = foil * tilt * enamel;
  // Differentiate the champagne reflection from the rainbow diffraction.
  // Bound their energy before multiplying by hue to avoid bleaching the blue.
  float tint = min(.62, amount * (.084 + .21 * silver + .26 * beam));
  vec3 base = ink * (1. - tint * (1. - band));
  float shine = 1. - exp2(-1.94 * amount * glint);
  float starlight = amount * stars;
  #ifndef FIGURE_PLATE
    if (seconds >= 0.) starlight = foil * max(.86, tilt) * enamel * stars;
  #endif
  float twinkle = 1. - exp2(-(amount * 2.7 * flecks + 8. * starlight));
  vec3 metal = mix(gold, vec3(1.,.87,.43), shine * .62);
  vec3 film = base + (1. - base) * (1. - exp2(-1.68 * amount * band * light));
  vec3 reflected = mix(film, metal, .46 * shine);
  reflected += (1. - reflected) * metal * shine;
  reflected = mix(reflected, vec3(1.,.89,.45), twinkle);
  glow = gold * (.36 * shine * shine + .043 * amount * light * beam)
       + vec3(1.,.59,.095) * min(1., amount * 2.6 * flecks + 5.4 * starlight);
  return reflected;
}

// Project the upper die along the light into the receiving plane. A wider
// penumbra separates the distant sky from the near, sharply cut sword.
float shadow(vec2 eye) {
  if (!composite || depth == 0.) return 1.;
  float oblique = smoothstep(.008, .19, length(eye)) * depth;
  vec2 light = vec2(-.24, .34);
  float occlusion = 0.;
  #ifdef BACKGROUND_PLATE
    float z = .076 * depth;
    vec2 uv = .5 + (point.xy + light * (z - point.z)) / (2. * aspect * (1. - z / distanceToPrint));
    vec4 upper = textureLod(masks, uv, 4.65);
    occlusion = .46 * max(upper.r, upper.g);
  #elif defined(FIGURE_PLATE)
    float z = depth * mix(.076, .182, (point.x + .6) / 1.6);
    vec2 uv = .5 + (point.xy + light * (z - point.z)) / (2. * aspect * (1. - z / distanceToPrint));
    occlusion = .48 * textureLod(masks, uv, 3.2).g;
  #endif
  return 1. - oblique * occlusion;
}

void main() {
  // Clip all five physical planes at the same 2:3 window.
  vec2 aperture = (point.xy * cameraPosition.z - cameraPosition.xy * point.z)
                / (cameraPosition.z - point.z);
  if (abs(aperture.x) > 1. || abs(aperture.y) > 1.5) discard;
  vec2 eye = cameraPosition.xy / cameraPosition.z;
  // Project the surface back onto the original print, after interpolation.
  // This keeps each pixel registered even on the sloping edges of the dies.
  vec2 tex = .5 + point.xy / (2. * aspect * (1. - point.z / distanceToPrint));
  vec2 source = tex;
  #ifdef BLADE_PLATE
    // Reflect along the blade's diagonals to continue the etched metal.
    float extension = 2. * max(0., tex.x - .969);
    source -= vec2(extension, .226 * extension);
  #endif
  vec4 m = texture2D(masks, source);
  vec4 lines = texture2D(lightMask, source);
  float alpha = 1.;
  float rim = 0.;
  float silver = 0.;
  float enamel = 1.;
  vec3 ink = texture2D(art, source).rgb;
  float value = dot(ink, weights);

  #ifdef BACKGROUND_PLATE
    vec2 margin = min(tex, 1. - tex);
    float edge = min(margin.x, margin.y);
    vec4 nearby = textureLod(masks, tex, 3.6);
    float hidden = max(max(nearby.r, nearby.g), max(nearby.b, nearby.a));
    // Both backgrounds have identical registration. Feather into the clean
    // plate near the silhouettes, including the gaps between strands.
    float useSky = max(smoothstep(.01,.4, hidden), 1. - smoothstep(.0,.025,edge));
    vec3 sky = texture2D(background, tex).rgb * smoothstep(-.037,.002,edge);
    ink = mix(ink, sky, useSky);
    float energy = lines.r;
    // Derive reflectance from the repaired sky too. Otherwise the original
    // silhouette becomes visible in the highlights at oblique incidence.
    float crimson = smoothstep(.16, .66, ink.r - max(ink.g, ink.b));
    float corona = spot(length((tex - vec2(.518,.91)) * aspect) * 7.);
    enamel = mix(.58 + .52 * dot(ink, weights), .045, max(energy, .85 * crimson));
    enamel *= 1. - .62 * corona;
    ink += (1. - ink) * vec3(.16,.019,.003) * (energy + .22 * corona)
         * smoothstep(.02,.36,length(eye)) * foil;
  #endif

  #ifdef FIGURE_PLATE
    if (max(m.r, lines.g) < .002) discard;
    rim = gilding(tex, source, eye, lines.g);
    alpha = max(m.r, min(1., rim));
    if (alpha < .002) discard;
    float hem = (1. - smoothstep(.185,.29,tex.y)) * smoothstep(.19,.38,tex.x);
    float seam = smoothstep(.015, .34, textureLod(masks, tex, 3.3).g);
    ink = mix(ink, texture2D(repair, tex).rgb, max(max(m.b,seam),max(m.a,hem)));
    value = dot(ink, weights);
    float orange = max(ink.r - ink.b, 0.);
    float relief = smoothstep(.06, .46, fwidth(value));
    float ivory = smoothstep(.56,.93,value);
    float mask = spot(length((tex - vec2(.495,.75)) * vec2(6.3, 9.)));
    float horn = smoothstep(.79,.86,tex.y);
    enamel = (.016 + .16 * orange + .13 * relief + .065 * ivory + .56 * horn) * (1. - .95 * mask);
    silver = relief;
  #endif

  #ifdef BLADE_PLATE
    if (max(m.g, lines.b) < .002) discard;
    rim = gilding(tex, source, eye, lines.b);
    alpha = max(m.g, min(1., rim));
    if (alpha < .002) discard;
    ink = mix(ink, vec3(.03,.032,.04), max(m.b,m.a));
    enamel = .36 + .66 * smoothstep(.055,.54,dot(ink, weights));
    silver = .76;
  #endif

  #ifdef FRAME_PLATE
    alpha = m.a;
    // Continue the metal rails behind the shards crossing the frame.
    float vertical = step(.97, max(tex.x,1. - tex.x));
    float bottom = 1. - step(.024,tex.y);
    // Cover the entire notch of the original shard, including the hairline
    // between the cut and the metal. Preserve the neutral print exactly.
    float clearance = smoothstep(.005,.15,depth * length(eye));
    float notch = smoothstep(.005,.3,textureLod(masks, tex, 2.85).b);
    float behind = max(m.b, clearance * notch) * max(bottom,vertical);
    vec2 rail = bottom > .5 ? vec2(.62 + .1 * fract(tex.x * 10.),tex.y)
                             : vec2(tex.x,.76 + .14 * fract(tex.y * 7.));
    ink = mix(ink, textureGrad(art,rail,dFdx(tex),dFdy(tex)).rgb, behind);
    alpha = mix(alpha * (1. - m.b), 1., behind);
    if (alpha < .002) discard;
    value = dot(ink, weights);
    silver = 1.;
    enamel = .045 + .98 * smoothstep(.07, .68, value);
  #endif

  #ifdef CHIPS_PLATE
    if (max(m.b, lines.a) < .002) discard;
    rim = gilding(tex, source, eye, lines.a);
    alpha = max(m.b, min(1., rim));
    if (alpha < .002) discard;
    silver = .8;
    enamel = .76 + .48 * value;
  #endif

  // Plates are sRGB print proofs; composite the spectral accents in that space.
  vec3 glow;
  vec3 color = finish(ink, tex, eye, enamel, silver, glow) * shadow(eye);
  vec3 gilt = mix(vec3(1.,.49,.055), vec3(1.,.95,.69), smoothstep(.24, 1.65, rim));
  float crest = seconds >= 0. ? smoothstep(1.5, 4.8, rim) : 0.;
  gilt += vec3(0., .04, .14) * crest;
  color = mix(color, gilt, min(1., rim));
  glow += vec3(1., .58 + .30 * crest, .096 + .16 * crest) * min(1., rim);
  #ifdef BACKGROUND_PLATE
    glow += vec3(.23,.019,.003) * energy * smoothstep(.48,.94,ink.r)
          * smoothstep(.01,.17,length(eye)) * foil;
  #endif
  gl_FragColor = vec4(color, alpha);
  emission = vec4(glow, alpha);
}
