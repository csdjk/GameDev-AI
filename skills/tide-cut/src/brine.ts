// Pigment values are specified in display space. Convert to linear once
// when writing the foreground. Work in advected coordinates throughout so a
// held frame, a seek and playback sample the same facets and foam islands.
export const brine = `
  float hash(vec2 v) {
    vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec2 p) {
    vec2 q=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(q),hash(q+vec2(1.,0.)),f.x),mix(hash(q+vec2(0.,1.)),hash(q+1.),f.x),f.y);
  }
  float ridge(vec2 p,float t) {
    p+=vec2(noise(p+t),noise(p*.95-t*.64))*.87;
    return noise(p)*.55+.3*noise(p*2.63)+.15*noise(p*6.1);
  }
  float cut(float v, float k) {
    float aa=clamp(fwidth(v)*.6,.0003,.06);
    return smoothstep(k-aa,k+aa,v);
  }
  float line(float d,float w) {
    float aa=clamp(fwidth(d)*.59,.0001,.056);
    return 1.-smoothstep(w-aa,w+aa,abs(d));
  }
  float sq(float x){return x*x;}
  const vec3 ink=vec3(.011,.032,.077);
  const vec3 navy=vec3(.023,.109,.242);
  const vec3 blue=vec3(.023,.277,.566);
  const vec3 lake=vec3(.044,.542,.833);
  const vec3 glass=vec3(.179,.783,.961);
  const vec3 rim=vec3(.576,.973,1.);
  const vec3 pearl=vec3(.931,.997,1.);
  // The rounded leading surface is viewed across its circumference. The
  // reflected sky only appears on the steep facets of travelling swells.
  vec3 waterColour(float u,float v,float t,float incidence,float swash) {
    float surge=sin(4.47*u-1.71*t+v*4.39);
    float roll=.5+.5*sin(6.43*u+v*2.+1.29*t);
    float swirl=cos(2.16*u-2.14*t+v*5.71);
    vec2 cell=vec2(u*3.79, v*3.411+.37*swirl);
    float wash=noise(cell+vec2(t*.7,.23*surge));
    float rip=noise(cell*vec2(1.97,2.438)+1.84*wash);
    float beat=.54*wash+.27*rip+.19*roll;
    float crest=v+.089*surge+.118*swirl+.191*(beat-.48);
    float wall=.427+.093*surge+.138*roll;
    vec3 c=mix(navy,blue,cut(crest,.115));
    c=mix(c,lake,cut(crest,wall));
    c=mix(c,blue,cut(crest,.749+.126*swirl)*.61);
    c=mix(c,glass,cut(beat+.301*crest,.8));
    c*=.851+.176*incidence+.155*wash;
    c+=vec3(.064,.231,.21)*swash*pow(max(0.,1.-incidence),3.);
    c=mix(c,ink,line(crest-wall,.012+.016*roll));
    c=mix(c,ink,line(crest-.163,.009+.006*roll));
    float glint=abs(wash-rip+.18*swirl)-.036;
    c=mix(c,glass,line(glint,.096)*.58*roll);
    c=mix(c,rim,line(glint,.022)*.82*roll);
    c=mix(c,glass,line(crest-wall-.052,.035+.037*surge));
    c=mix(c,pearl,line(crest-wall-.053,.013)*smoothstep(.18,.62,roll));
    c=mix(c,rim,cut(crest+.418*rip,1.105));
    c=mix(c,pearl,cut(crest+.297*rip,1.136));
    return c;
  }
`;
