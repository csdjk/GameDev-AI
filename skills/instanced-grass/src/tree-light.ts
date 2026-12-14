// Both the live mesh and the baked normal field use the same light model.
// The impostor works in capture space, with the sun transformed into it.
export const treeLighting = /* glsl */ `
uniform vec3 greenLow, greenHigh;
vec3 treeLight(float h, float sky, float side, float rim, float seed, float tint, float bark){
  vec3 ambient=vec3(.21,.33,.49)*daylight.y*(.54+.72*sky);
  vec3 direct=solarTint*vec3(1.21,1.04,.72)*daylight.x;
  if(bark>0.){
    vec3 wood=bark>1.5 ? vec3(.36,.29,.225) : vec3(.17,.082,.044);
    return wood*(ambient+direct*(.12+.56*side))*(1.-.31*h);
  }
  float hue=clamp(seed*.72+.21*tint+.27*sky-.17,0.,1.);
  float wrap=sky*sky*(.16+.5*rim)*(.36+.64*side);
  float opening=.36+.68*smoothstep(.18,1.,h);
  vec3 color=mix(greenLow,greenHigh,hue)*(ambient+direct*side)*(.68+.57*tint);
  color+=direct*mix(vec3(.65,.64,.085),vec3(.98,.37,.062),seasonMix)*wrap;
  return color*opening;
}`;

// Complementary tests in the two passes: keep writing opaque depth, without
// sorting foliage or accumulating two semi-transparent trees.
export const treeFade = /* glsl */ `
float coveragePattern(){
  return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
}`;
