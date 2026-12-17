import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 4,
    frame: [3.68, 1.34, 2.87],
    view: [0.06, 0.81, 1],
    extent: 1.3,
    fields: ["points", "separation", "spinRate", "column"],
  });
  fx.disk(
    `
 float u=pulse(id*.15,.56+id*.15,3.-id*.14,3.99);
 pos*=(1.8-id*.29)*(.78+.22*u);pos.y=.018+id*separation*u;
 `,
    `
 float a=angle+(mod(id,2.)*2.-1.)*spinRate*(t+2.41*smoothstep(1.55,2.22,p))*(.37+id*.23);
 float aa=max(.0015,fwidth(r)*.69);
 float w=tau/points;
 float sector=mod(a+w*.5,w)-w*.5;
 float star=abs(r*cos(abs(sector)-w)-.47);
 float ray=abs(sin(a*points*.5))*r;
 float ticks=abs(fract(a/tau*96.)-.5);
 float d=min(abs(r-.97),abs(r-.76));
 float outline=min(abs(r-.68),abs(r-.73));
 float ink=0.;
 if(id<.5){
    ink=bell(d,.004+aa)+bell(d,.019)*.23+bell(r-.93,.023)*bell(ticks,.09);
    vec2 glyph=vec2(fract(a*32./tau)-.5,(r-.852)*8.);
    float symbol=min(abs(length(glyph)-.245),abs(abs(glyph.x)+.55*abs(glyph.y)-.26));
    float variant=mod(floor(a*32./tau),4.);
    float rune=mix(symbol,abs(abs(glyph.x)-.52*abs(glyph.y)),step(1.5,variant));
    ink+=bell(rune,.038)*step(.0,glyph.y+.19)*step(glyph.y,.31);
    ink+=bell(glyph.x,.036)*step(abs(glyph.y),.36)+bell(glyph.y+.25,.035)*step(abs(glyph.x),.18)*mod(variant,2.);
 }else if(id<1.5){
    ink=bell(star,.006+aa)+bell(outline,.004+aa)+bell(ray,.009)*bell(r-.81,.17);
    ink+=bell(abs(r-.83)+.82*ray-.089,.009+aa);
 }else{
    ink=bell(abs(r-.46)-.022,.005+aa)+bell(abs(sin(a*points))*.14+abs(r-.64)-.14,.009+aa);
    ink+=bell(r,.32)*.44+bell(r-.29,.004+aa);
 }
 float sweep=bell(sin(a-1.64*t),.24);
 col=mix(tint*1.45+.035,vec3(.22,.16,1.5),id*.41)+.13*ink+sweep*.75;
 opacity=ink*(.16+.84*pulse(.12+id*.14,.78+id*.15,2.25,3.96))*(.84+.16*sin(a*points-t*2.));
 `,
    3,
  );
  fx.strip(
    2,
    60,
    `
 float u=uv.y,a=tau*uv.x;
 float r=column*(1.+id*.5+.23*sin(u*8.+t*3.));
 pos=vec3(cos(a)*r,.02+u*(1.12+separation),sin(a)*r);
 `,
    `col=tint*1.45+.12;opacity=pow(1.-st.y,2.)*(.036+.21*grain2(vec2(28.*st.x,st.y*2.-t*3.)))*pulse(.44,1.16,2.32,3.64);`,
    "glow",
    16,
  );
  fx.flare(
    `float f=fract(seed.x+t*.4);float a=id+t*spinRate*3.;
 pos=vec3(cos(a)*seed.y,1.76*f,sin(a)*seed.y);
 radius=vec2(.023,.046)*sin(f*3.14);`,
    `col=tint*1.7+.47;opacity=bell(r,.5);`,
    88,
  );
  // A floating astrolabe: two tilted, counter-rotating ellipses with orbiting stars.
  const orbit = `
 vec3 orbitAt(float a,float side,float width){
   vec3 v=vec3(polar(a)*width,0.);
   v.xz=spin(.37+side*.61)*v.xz;
   v.xy=spin(.83+side*1.37)*v.xy;
   v*=1.-.79*pulse(1.39,1.946,1.974,2.28);
   v.xz=spin((t+2.*smoothstep(1.43,2.14,p))*spinRate)*v.xz;
   return v+vec3(0.,1.12+separation,0.);
 }`;
  fx.strip(
    4,
    128,
    `
 pos=orbitAt(uv.x*tau,mod(id,2.),.59+column*.57+floor(id*.5)*.063+(uv.y-.5)*.019);
 `,
    `
 col=mix(tint*1.9,vec3(.22,.57,1.7),mod(id,2.))+.18;
 opacity=pulse(.48,1.08,2.54,3.49)*(id<2.?1.:.67);
 `,
    "glow",
    1,
    orbit,
  );
  fx.flare(
    `
 pos=orbitAt(id*2.39996+t*spinRate*3.,mod(id,2.),.59+column*.57);
 radius=vec2(.046+.18*sq(seed.y));
 `,
    `col=tint*1.9+.68;opacity=glint(q)*pulse(.51,1.08,2.57,3.51);`,
    12,
    orbit,
  );
  fx.flare(
    `
 pos=vec3(0.,1.12+separation,0.);radius=vec2(.53+column)*(.92+.85*bell(p-1.988,.084));
 `,
    `col=mix(vec3(.23,.15,1.8),tint*2.,bell(r,.24))+.54;
 opacity=(glint(q)+.57*glint(spin(.785)*q*1.51)+.24*bell(r,.37))*pulse(.48,1.16,2.57,3.48);`,
  );
  // Contract the armillary rings before releasing a packet down the axis.
  fx.strip(
    9,
    58,
    `
 float u=sat((p-1.921)*3.2);
 float h=uv.x;
 float a=id*tau/9.+h*2.4+p*spinRate;
 float radius=(.047+column*.61)*(1.+.83*seed.x)*(uv.y-.5)+.12*h;
 pos=vec3(cos(a)*radius,(1.12+separation)*(1.-u*h)+.021,sin(a)*radius);
 `,
    `col=mix(tint,vec3(.39,.33,1.46),seed.x)*2.+.4;
 opacity=pulse(1.919,1.999,2.26,2.51)*sin(3.14159*st.y);`,
  );
  fx.disk(
    `pos*=1.82;pos.y=.068;`,
    `
 float age=sat((p-2.19)*1.86);
 float d=r-.93*(1.-sq(1.-age));
 col=mix(tint*1.88,vec3(.66,.46,1.91),r)+.17;
 opacity=(bell(d,.018)+.29*bell(d,.107))*pulse(2.18,2.241,2.343,2.71);
 `,
  );
  return fx.finish();
}
