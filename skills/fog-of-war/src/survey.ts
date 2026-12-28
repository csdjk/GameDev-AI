// Red and green stay authoritative for visibility and memory. The moving mist,
// relief lighting and scan are only projected onto the surface of the board.
export const surveyFragment = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uVisibility, uLandscape;
  uniform vec2 uSpan;
  uniform float uTexel, uSoftness, uMemory, uDebug, uTime, uRadius;
  uniform vec2 uScout, uHover, uGoal;
  uniform vec4 uWalls[WALL_COUNT];
  uniform bool uOcclusion;

  float hash(vec2 p) {
    vec3 a = fract(vec3(p.xyx) * vec3(.1031,.11369,.13787));
    a += dot(a, a.yzx + 19.19);
    return fract((a.x + a.y) * a.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float line(float d, float width) {
    return 1.-smoothstep(width, width+max(fwidth(d),.0002), abs(d));
  }
  // Fixed tap spacing avoids separated lobes when the feather gets wider.
  vec2 visibility(vec2 p) {
    vec2 d = 1.2*uTexel/uSpan;
    vec2 dx=vec2(d.x,0.), dy=vec2(0.,d.y);
    vec2 sum = texture2D(uVisibility,p).rg * 36.;
    sum += 30.*(texture2D(uVisibility,p+dx).rg + texture2D(uVisibility,p-dx).rg
              +texture2D(uVisibility,p+dy).rg + texture2D(uVisibility,p-dy).rg);
    sum += 25.*(texture2D(uVisibility,p+d).rg + texture2D(uVisibility,p-d).rg
         + texture2D(uVisibility,p+dx-dy).rg + texture2D(uVisibility,p-dx+dy).rg);
    return sum / 256.;
  }
  float side(vec2 corner, vec2 v) {
    vec2 q = corner-uScout;
    return dot(vec2(-q.y,q.x),v)*inversesqrt(max(dot(q,q),1.e-10));
  }
  // The silhouette spans the two extreme rays through the box corners.
  // Clip this wedge to the faces between the viewer and the wall.
  float wallDistance(vec4 box, vec2 p, vec2 v) {
    vec4 s = vec4(side(box.xy,v),side(box.zy,v),side(box.zw,v),side(box.xw,v));
    float wedge = max(min(min(s.x,s.y),min(s.z,s.w)), -max(max(s.x,s.y),max(s.z,s.w)));
    vec2 front = mix(vec2(-2.),box.xy-p,lessThan(uScout,box.xy));
    front = mix(front,p-box.zw,greaterThan(uScout,box.zw));
    return max(wedge,max(front.x,front.y));
  }
  void main() {
    vec2 uv = vec2(vUv.x, 1.-vUv.y);
    vec2 p = uv*uSpan, v = p-uScout;
    float r = length(v), t = uTime;
    vec2 edge = min(p,uSpan-p)/6.4;
    float rim = min(edge.x,edge.y);
    vec2 mask = visibility(uv);
    float clearance = uRadius-r;
    if (uOcclusion && clearance > 0.) {
      for (int i=0;i<WALL_COUNT;++i) {
        vec4 box = uWalls[i];
        vec2 nearest = clamp(uScout,box.xy,box.zw)-uScout;
        if (dot(nearest,nearest) <= uRadius*uRadius)
          clearance = min(clearance,wallDistance(box,p,v));
      }
    }
    float aa = max(.0005,length(fwidth(p)));
    float feather = aa + uTexel*5.3*uSoftness;
    float sight = smoothstep(0.,feather,clearance) * smoothstep(.4,.7,mask.r);
    float memory = smoothstep(.5,.58+.4*min(1.,uSoftness),mask.g)*uMemory;

    // Black ink has no map-dependent detail. Only the air moves in the dark.
    vec2 wind = p*.72+vec2(.048,-.035)*t;
    float vapor = noise(wind+1.25*noise(wind.yx+vec2(.092*t,1.)));
    vapor = .62*vapor+.27*noise(2.4*wind-vapor)+.11*noise(6.*wind);
    vec3 unknown = vec3(.0024,.003,.0044)*(.24+vapor*vapor*2.);

    // Dusty roads, wooded lowlands and rust-coloured mesas share the
    // same continuous relief. The river mask comes from the collision map.
    vec4 map = texture2D(uLandscape,uv);
    float h = .58*noise(p*.84)+.26*noise(p*1.8)+.11*noise(p*4.4)+.05*noise(p*10.);
    float slope = (dFdx(h)+dFdy(h))/aa;
    float grain = noise(p*19.)-.5;
    float level = 7.*h;
    float contour = 1.-smoothstep(0.,max(.012,fwidth(level)),abs(fract(level)-.5));
    vec3 pine = mix(vec3(.018,.075,.066),vec3(.16,.33,.105),smoothstep(.19,.74,h));
    vec3 grass = mix(vec3(.046,.16,.087),vec3(.52,.52,.19),smoothstep(.22,.81,h));
    vec3 rock = mix(vec3(.28,.093,.047),vec3(.67,.41,.15),smoothstep(.15,.86,h));
    vec3 land = mix(mix(pine,grass,smoothstep(.04,.8,noise(p*.48))),rock,map.a);
    land *= .9+.41*clamp(slope*1.28,-1.,1.)+.19*grain;
    land += vec3(.042,.057,.035)*contour;
    float road = smoothstep(.31,.69,map.g+.19*grain);
    land = mix(land,vec3(.41,.26,.116)*(.81+.38*h+.29*grain),road*.82);
    float bank = (map.r-.5)*24.;
    float shore = bank+.36*grain;
    land = mix(vec3(.46,.39,.199),land,smoothstep(.05,2.5,shore));
    vec2 flow = p*vec2(11.,18.) - vec2(0.,.98*t);
    float crest=noise(flow+noise(p*7.+.53*t)*1.2);
    vec3 water=mix(vec3(.006,.085,.163),vec3(.012,.38,.414),smoothstep(-5.,0.,bank));
    water += vec3(.11,.30,.39)*smoothstep(.61,.94,crest);
    water += vec3(.38,.54,.51)*(1.-smoothstep(.05,.95,abs(shore+.25)))*(.35+.7*crest);
    land=mix(water,land,smoothstep(-.32,.35,shore));
    land *= .84-.52*map.b;
    vec3 remembered = land*vec3(.235,.30,.41)+vec3(.002,.007,.017);
    vec3 color = mix(mix(unknown,remembered,memory),land,sight);

    v /= 6.4;
    r /= 6.4;
    vec2 direction = vec2(cos(t*1.55+2.35),sin(t*1.55+2.35));
    vec2 local = vec2(dot(direction,v),dot(vec2(-direction.y,direction.x),v));
    float beam = exp(-9.*abs(local.y)/max(.025,r))*step(0.,local.x);
    float sweep = beam*(.19+.67*step(local.y,0.)) + line(local.y,.0009)*step(0.,local.x);
    float d = r * 6.4 / uRadius;
    float rings = line(d-.33,.002)+line(d-.67,.002);
    float boundary = 4.*sight*(1.-sight);
    color += vec3(.048,.58,.36) * (
      boundary*(.12+.42*vapor)
      + sight*(.135*rings+.63*sweep+.86*exp(-r*26.)));
    color = mix(vec3(.004,.025,.043),color,smoothstep(.038,.052,r));
    float hover = length(p-uHover)/6.4, goal = length(p-uGoal)/6.4;
    float phase = fract(t*1.6);
    color += vec3(.08,.95,.74) * (.44*exp(-hover*51.)+.36*line(hover-.018,.00065)
             + (1.-phase)*line(goal-.019-phase*.063,.0012)+exp(-goal*35.));

    color += vec3(.035,.16,.16)*line(rim-.008,.00055);
    color += vec3(.21,.72,.57)*line(rim-.008,.0015)*step(max(edge.x,edge.y),.064);
    if (uDebug>.5) color = mix(mix(unknown,vec3(.10,.22,.44),mask.g*uMemory),vec3(.06,.70,.44),mask.r);
    gl_FragColor = vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
