// Static pass. Coordinates are in widths of the active glass, origin at top left.
uniform sampler2D clockFace;
uniform int palette;
uniform vec2 extent;
varying vec2 phone;

float rounded(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}

float grain(vec2 p) {
  return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715)))) - .5;
}

float lobe(float v, float w) {
  return exp(-abs(v) * w);
}

// Pigmented glass ribbons under a strip light. Sharply lit lips sit above
// soft, internally reflected bands and a low-contrast satin grain.
vec3 ribbon(vec3 under, float d, float u, vec3 color, vec3 rim, float side) {
  float t = max(d, 0.);
  vec3 body = mix(color*.13, color, .18 + .75 * smoothstep(.03, .31, t));
  body = mix(body, rim*.84, lobe(t, 10.));
  body += rim*(.22*lobe(t, 27.) + .33*lobe(t-.012, 220.) + .36*lobe(t,.8e3));
  body += .17*rim*lobe(t-.076, 35.) + color*.18*lobe(t-.24, 13.);
  float brush = sin((pow(t+.005,.67)*1.32+.004*sin(t*50.))*354.);
  body += .04*brush*lobe(t-.09, 12.)*rim;
  body *= (.75+.25*cos(u*4.+side))*(1.-.79*smoothstep(.23,.6,t));
  under *= 1.-.63*lobe(d,9.);
  return mix(under, body, smoothstep(-.002,.002,d));
}

vec3 artwork(vec2 p) {
  if (palette == 2) {
    return vec3(.031,.04,.057) + vec3(.058,.065,.098)*exp(-1.8*length(p-vec2(.8,.7)));
  }
  bool dawn = palette == 1;
  vec3 ice = dawn ? vec3(1.,.88,.64) : vec3(.66,1.,1.);
  vec3 lake = dawn ? vec3(1.,.32,.16) : vec3(.02,.79,.86);
  vec3 cobalt = dawn ? vec3(.65,.07,.3) : vec3(.14,.18,.94);
  vec3 iris = dawn ? vec3(.98,.23,.03) : vec3(.56,.3,.94);
  vec3 pearl = dawn ? vec3(1.,.84,.81) : vec3(1.,.81,.96);
  vec3 base = dawn ? vec3(.14,.034,.12) : vec3(.028,.042,.14);
  float x = p.x, y = p.y;
  float u = x + .145*sin(y*4.);
  float v = y-.33*x;
  vec3 c = base + .3*cobalt*lobe(v-.3,2.) + .25*lake*lobe(v+.14,4.);
  float a = y-.61+.54*x-.22*cos(u*3.2+.7);
  c = ribbon(c,a,x,cobalt,iris*1.4,.5);
  float b = y-.87+.32*x-.31*sin(u*3.3+1.1);
  c = ribbon(c,b,u,iris,pearl,1.);
  float e = y-1.14+.35*x-.39*sin(u*3.5+1.15);
  c = ribbon(c,e,u,cobalt,mix(ice,pearl,x),.4);
  float f = y-1.5+.62*x-.24*sin(x*4.1+1.1);
  c = ribbon(c,f,x,lake,ice,-2.8);
  float g = y-1.72+.38*x-.4*cos(x*3.);
  c = ribbon(c,g,x,cobalt,lake*1.2,1.5);
  c += .14*iris*lobe(p.x+.17,1.7);
  return c*(.55+.45*smoothstep(.28,.8,y));
}

void main(){
  vec2 p = phone, q = p-vec2(.5,1.05);
  float d = rounded(q,vec2(.5,1.05),.128);
  float aa = max(.0006,fwidth(d)*.67);
  float shadow = rounded(q-vec2(.014,.057),vec2(.5,1.05),.128);
  vec3 col = vec3(.008,.012,.023);
  vec2 margin = .5*extent-abs(q);
  float alpha = .38*exp(-max(0.,shadow-.015)*9.)+.43*exp(-max(0.,shadow)*27.);
  alpha *= smoothstep(.004,.125,min(margin.x,margin.y));
  float metal = .5+.25*cos(p.y*7.)+.14*sin(31.*p.y)+.11*cos(p.x*16.);
  float btn = min(rounded(p-vec2(1.027,.797),vec2(.0078,.135),.006),
    min(rounded(p-vec2(-.027,.593),vec2(.008,.092),.005),
    min(rounded(p-vec2(-.027,.83),vec2(.008,.092),.005),rounded(p-vec2(-.027,.333),vec2(.008,.049),.005))));
  if (btn < aa) {
    col = vec3(.46,.52,.61)*(.3+metal) * (.4+.6*lobe(btn+.004,360.));
    alpha = 1.;
  }
  if (d < .023+aa) {
    vec2 n = normalize(max(abs(q)-vec2(.372,.922),0.) * sign(q) + .00001);
    float spec = pow(abs(dot(n,vec2(.58,.815))),10.) + .55*pow(abs(dot(n,vec2(-.9,.436))),16.);
    vec3 rim = vec3(.57,.62,.71) * (.36+metal*.68+spec);
    // Polished outer chamfer, milled titanium, dark inset and bevel.
    rim *= .38+.64*lobe(d-.016,144.);
    rim += vec3(.47,.46,.43)*lobe(d-.019,790.) + .36*lobe(d-.009,820.);
    rim *= 1.-.67*smoothstep(.020,.024,d);
    if (abs(abs(q.y)-.897)<.004 && abs(q.x)>.47) rim *= .31;
    vec3 panel = mix(vec3(.018,.021,.032),rim,smoothstep(.005-aa,.006+aa,d));
    panel += .26*lobe(d-.003,690.)*(spec+.28);
    if (d < .001) {
      vec3 screen = artwork(p);
      vec4 glyph = texture2D(clockFace,p/vec2(1.,2.1));
      screen = mix(screen,vec3(1.),glyph.a*.94);
      vec2 lens = p-vec2(.5,.09);
      float island = rounded(lens,vec2(.146,.042),.042);
      float radius = length(lens-vec2(.099,0.));
      vec3 camera = vec3(.006,.006,.012) + .1*lobe(island,960.);
      camera += vec3(.07,.09,.15)*lobe(radius-.022,430.);
      camera += vec3(.08,.13,.37)*lobe(radius-.012,370.);
      camera += vec3(.43,.56,.87)*lobe(length(lens-vec2(.092,-.009)),310.);
      screen = mix(camera,screen,smoothstep(-aa,aa,island));
      // Fine black border between active pixels and the curved edge.
      panel = mix(screen,panel,smoothstep(-.012-aa,-.012+aa,d));
    }
    float slot = rounded(p-vec2(.5,.0005),vec2(.093,.003),.003);
    panel += (1.-smoothstep(-aa,aa,slot))*(.08+.05*cos(p.x*1300.));
    float coverage = 1.-smoothstep(.022-aa,.022+aa,d);
    col = mix(col,panel,coverage);
    alpha = mix(alpha,1.,coverage);
  }
  gl_FragColor = vec4(col+grain(gl_FragCoord.xy)*.009,clamp(alpha,0.,1.));
}
