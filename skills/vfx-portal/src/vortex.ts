/** Linear-light portal shared by the interactive preview and the small gallery renderer. */
export const vortexField = /* glsl */ `
float vortexHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x+q.y)*q.z);
}
float vortexNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(vortexHash(i),vortexHash(i+vec2(1,0)),f.x),
             mix(vortexHash(i+vec2(0,1)),vortexHash(i+1.),f.x),f.y);
}
float vortexCloud(vec2 p) {
  return .55*vortexNoise(p)+.28*vortexNoise(p*2.07)+.17*vortexNoise(p*4.09);
}
// Warp along a tangent, then sample in Cartesian space to keep the polar seam continuous.
vec3 vortex(vec2 p, float t, float twist, vec3 ice, vec3 violet) {
  float r=max(.001,length(p));
  vec2 v=p/r;
  float a=atan(p.y,p.x+.000001);
  float u=a-.33*t+twist*log(r);
  vec2 q=vec2(cos(u),sin(u))*r;
  float n=vortexCloud(3.1*q+vec2(t*.07,0.));
  float band=r+.085*(n-.5)+.018*sin(5.*u+t*.52);
  float side=.5+.5*sin(a+.75+.53*sin(3.*u+.12*t));
  vec3 hue=mix(violet*vec3(1.8,.65,1.),ice,smoothstep(.04,.98,side));
  float fall=exp(-3.5*abs(band-1.));
  float grain=vortexNoise(q*23.+t*.07);
  float wisps=vortexCloud(vec2(5.*n+4.*q.x,band*18.-t*.22));
  float flux=pow(max(.0,.3*n+.7*wisps),3.)*(.4+1.25*grain);
  vec3 light=hue*(.10+flux*2.4)*fall*fall;
  light+=violet*flux*exp(-4.*abs(band-.75))*.54;
  // Nested wave fronts. Use a screen derivative to conserve energy on thin, distant arcs.
  float px=clamp(fwidth(r),.0006,.06);
  float thread=0.;
  for(int i=0;i<7;i++){
    float k=float(i);
    float arc=(k+2.)*a+k*5.73-t*(.36+.08*k)+.9*n;
    float d=r-1.+(.026+.015*k)*sin(arc)+.027*(n-.5)*k;
    float width=.003+px*.64;
    float focus=.5+.5*sin(a*3.+k*1.79-t*.59);
    thread+=(.14+focus*focus)*(.004/width)/(1.+(d*d)/(width*width));
    thread+=.18*exp(-abs(d)*40.)*focus;
  }
  float core=abs(band-1.);
  light+=hue*thread*(.48+1.5*flux);
  light+=(hue+.18)*(.03/(.006+core))*fall*(.18+flux*3.);
  // Faint fine lines on the outer spiral, broken into moving streaks.
  float wave=sin(68.*band+6.*sin(u*3.+t*.17)+n*13.);
  light+=hue*pow(.5+.5*wave,8.)*flux*fall*1.35;
  light*=smoothstep(.32,.83,r);
  float inner=abs(r-.56-.05*sin(2.*u+t*.4));
  light+=violet*exp(-inner*80.)*(.06+flux*.8);
  return light;
}
`;

// The point sprites and the tunnel must agree on where the vanishing point is.
export const portalProjection = /* glsl */ `
uniform float uDepth,uRadius,uTime;
vec2 portalShift() {
  vec3 eye=-modelViewMatrix[3].xyz*mat3(modelViewMatrix);
  vec2 offset=eye.xy*uDepth/(abs(eye.z)+uDepth*uRadius+.001);
  return offset*inversesqrt(1.+1.9*dot(offset,offset))
    +.027*vec2(sin(uTime*.84),cos(uTime*1.13));
}
`;

/** The 3D preview looks down a tapered tunnel. The gallery banner has its own sky. */
export const tunnelField = /* glsl */ `
// The projected cross sections have center shift*d and radius 1-d.
// Solve |p-shift*d| = 1-d for the first hit, with no marching or polar seam.
vec3 tunnel(vec2 p, vec2 shift, float t, float distanceIn, float twist, vec3 ice, vec3 violet, float px) {
  float b=1.-dot(p,shift);
  float c=max(0.,1.-dot(p,p));
  float depth=c/(b+sqrt(max(0.,b*b-(1.-dot(shift,shift))*c)));
  vec2 hit=p-shift*depth;
  float r=max(.0001,length(hit));
  float z=-log(r);
  float angle=atan(hit.y,hit.x+.000001);
  float phase=angle-z*twist*.46-t*.56;
  vec2 flow=vec2(cos(phase),sin(phase));
  float travel=z-distanceIn;
  float gas=vortexCloud(flow*1.9+vec2(1.4,.6)*travel);
  float curl=phase+.68*(gas-.5)+.13*sin(2.*phase+travel*3.);
  float arm=.5+.5*cos(3.*curl+.42*sin(curl+travel));
  float fiber=vortexCloud(vec2(7.*cos(curl)+travel*1.6,5.*sin(curl)+travel*3.));
  float ridge=arm*arm*(.15+fiber*1.5);
  float streak=sin(18.*curl+7.*gas+4.*fiber+travel*4.);
  float shimmer=pow(.5+.5*streak,5.)*fiber;
  vec3 hue=mix(violet*vec3(1.38,.65,1.),ice,.5+.46*sin(curl+z*1.3));
  float current=travel*19.+4.*sin(curl)+3.*gas;
  float filament=pow(.5+.5*sin(2.*current+7.*fiber),6.);
  // Keep dark channels between the arms. A bright moving crest traces each fold.
  float detail=1.-smoothstep(.23,.85,px*(19.+8.*twist)/r);
  float crest=.5+.5*cos(9.*travel+2.*gas+.7*sin(3.*curl));
  float veil=.006+.10*gas*gas+.38*ridge*ridge;
  veil+=(.07+.27*crest+detail*(.52*filament+.55*shimmer))*ridge;
  vec3 light=hue*veil*(.42+.58*r);
  float fold=1.-arm+(.5-fiber)*.28;
  float thread=1./(1.+680.*fold*fold);
  light+=(hue+.12)*thread*(.08+fiber*fiber*2.2)*(.2+crest);
  // Thin strands on the leading edges share the same spiral as the point sprites.
  float strand=sin(3.*curl+.7*gas+.36*fiber);
  float sharpness=38.*detail;
  float glint=detail/(1.+strand*strand*sharpness*sharpness);
  light+=(hue+.28)*glint*crest*crest*(.38+1.9*fiber);
  // The logarithmic path carries specks into the eye at the speed of the gas.
  vec2 stars=vec2(phase*(24./6.2831853),travel*9.);
  vec2 cell=floor(stars);
  cell.x=mod(cell.x,24.);
  vec2 dust=fract(stars)-.24-.52*vec2(vortexHash(cell),vortexHash(cell+1.));
  float spark=exp(-dot(dust,dust)*116.)*pow(vortexHash(cell+4.),5.);
  light+=(hue+.45)*spark*1.55*detail;
  float eye=.135+.009*sin(2.*angle-1.12*t);
  float lip=abs(r-eye);
  light*=smoothstep(eye-.012,eye+.065,r);
  light+=(hue+.18)*(.32+1.5*arm)*(.95*exp(-lip*105.)+.18*exp(-lip*23.));
  return light*smoothstep(.085,.12,r)*(1.-smoothstep(.76,1.,r));
}
`;
