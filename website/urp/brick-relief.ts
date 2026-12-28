// March the analytic height profile only. Material variation and pore detail
// are evaluated once at the refined intersection rather than in every layer.
export const brickFunctions = /* glsl */ `
vec2 brickUV(vec2 st) {
  vec2 p = st*vec2(4.,8.);
  p.x += .5*mod(floor(p.y),2.);
  return p;
}
float relief(vec2 st) {
  vec2 d = abs(fract(brickUV(st))-.5)*vec2(2.,1.);
  vec2 edge = vec2(.91,.41)-d;
  float bevel = min(edge.x,edge.y)-.26*max(0.,.094-abs(edge.x-edge.y));
  return smoothstep(-.063,.078,bevel);
}
`;

export const brickSurface = /* glsl */ `
  vec3 across = cross(vec3(0,1,0),n);
  vec3 t = dot(across,across)>.00001 ? normalize(across) : vec3(1,0,0);
  vec3 b = cross(n,t);
  float facing = abs(dot(v,n));
  vec2 offset = vec2(dot(v,t),dot(v,b))*(.052*amount/max(.24,facing));
  vec2 startUV = uv / patternScale;
  vec2 st = startUV;
  if (VARIANT==1) st -= offset*(1.-relief(st));
  else {
    float dz = 1./(VARIANT==2 ? 10. : mix(24.,9.,facing));
    float z = 0., gap = 1.-relief(st), lastGap = gap;
    for (int i=0; i<24; ++i) {
      if (gap<=0.) break;
      lastGap = gap;
      z += dz;
      st = startUV - z*offset;
      gap = 1.-relief(st)-z;
    }
    st += offset*dz*clamp(-gap/max(.0001,lastGap-gap),0.,1.);
  }
  vec2 cell = brickUV(st);
  float slab = hash(floor(cell));
  float broad = noise(st*19.);
  float scale = max(length(dFdx(uv)),length(dFdy(uv)));
  float fine = (noise(st*248.)-.5)*(1.-smoothstep(.002,.009,scale));
  float height = relief(st);
  vec2 bevel = vec2(relief(st+vec2(.001,0.)),relief(st+vec2(0.,.001)))-height;
  vec3 surfaceN = normalize(n-(t*bevel.x+b*bevel.y)*amount*28.);
  vec3 brick = mix(vec3(.115,.035,.023),vec3(.62,.206,.085),slab*.58+broad*.42);
  float edge = smoothstep(.08,.64,height+fine*.15);
  vec3 clay = mix(vec3(.14,.123,.107),brick,edge)*(.7+.43*noise(st*67.)+fine*.55);
  vec2 lightDir=vec2(dot(l,t),dot(l,b));
  float occlusion=0.;
  for(int k=1;k<=5;k++){
    float t=float(k)/5.;
    float blocker=relief(st+lightDir*.081*t*amount);
    occlusion=max(occlusion,blocker-height-t*.83);
  }
  float cavity = mix(1.,.43+.57*height,amount);
  cavity*=1.-.81*reliefShadow*clamp(occlusion,0.,1.);
  float worn=1.-smoothstep(.04,.18,abs(height-.77));
  clay+=vec3(.112,.055,.034)*worn*(.34+.66*broad);
  col = clay*cavity*(.24+1.3*max(0.,dot(surfaceN,l))) +
    vec3(.15,.105,.074)*pow(max(dot(h,surfaceN),0.),32.)*height;
`;
