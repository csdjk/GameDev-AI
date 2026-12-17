import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 1.95,
    frame: [4.14, 2.81, 0.88],
    floor: -1.19,
    view: [0.14, 0.1, 1],
    extent: 2,
    fields: ["spread", "reach", "pauseTime", "ringSize"],
  });
  const clock = `float advance(){return max(0.,p-.42-pauseTime);}
 float impact(){return pulse(.388,.429,.53+pauseTime,1.16+pauseTime);}
 float rebound(){float u=advance();return 1.-exp(-u*6.)+.11*sin(22.*u)*exp(-u*6.);}`;
  fx.strip(
    6,
    68,
    `
 float f=mod(id,2.)*2.-1.,a=uv.x;
 float b=1.-sq(sat(p/.42))+.81*rebound();
 float angle=(a-.5)*2.5;
 vec2 v=vec2(1.-cos(angle),sin(angle));
 v*=1.12+(uv.y-.5)*(.47-id*.078)*sin(a*3.14)+id*.043;
 v.x+=b*1.35;v.x*=f;
 pos=vec3(spin(.4+f*.18*rebound())*v,.03*id);
 `,
    `
 col=mix(vec3(.012,.19,1.5),tint,mod(id,2.))*(.43+1.9*pow(st.y,3.))+pow(st.y,9.);
 opacity=sin(st.x*3.14159)*pulse(0.,.25,.81,1.33)*(.27+.73*st.y);
 `,
    "glow",
    1,
    clock,
  );
  fx.strip(
    172,
    4,
    `
 float age=advance();
 float u=sat((age-.074*seed.x)*(.97+seed.z));
 float a=(seed.x-.5)*spread*2.+mod(id,2.)*3.14159-.35;
 float speed=(.55+seed.y*1.75)*reach;
 float len=(1.-pow(1.-u,3.))*speed;
 float w=(.007+.048*pow(seed.z,4.))*(1.-u);
 vec2 v=vec2(len*(.36+.56*seed.x+uv.x*(.64-.56*seed.x)),(uv.y-.5)*w*sin(uv.x*3.14159));
 pos=vec3(spin(a)*v,(seed.z-.5)*len*.71);
 pos.y-=u*u*.52;
 `,
    `col=mix(tint,vec3(.05,.4,1.65),step(.72,seed.z))*(.82+seed.y*1.3)+vec3(1.5,.84,.29)*st.x*st.x;opacity=impact()*st.x;`,
    "glow",
    1,
    clock,
  );
  fx.disk(
    `pos=vec3(q,0.);pos.yz=spin(.94)*pos.yz;pos.xy=spin(.4)*pos.xy;
 pos*=ringSize*(.19+1.4*(1.-exp(-advance()*5.3)));`,
    `float chip=grain2(12.*q);
 col=mix(tint*1.9,vec3(.16,.73,1.65),smoothstep(.1,.7,q.x));
 opacity=(bell(r-.92,.022)+.28*bell(r-.9,.076)+.7*bell(r-.83-chip*.04,.008))*impact()*smoothstep(.15,.67,chip);`,
    1,
    "glow",
    clock,
  );
  // A broad, tapered cross holds at contact, then pulls apart with the blades.
  fx.strip(
    12,
    24,
    `
 float x=uv.x;
 float angle=.4+mod(id,4.)*1.570796+floor(id/4.)*.135;
 float u=advance();
 float lengthNow=(.65+seed.y*.8)*(.55+.65*impact())*reach;
 float width=(1.-x)*(.23+.12*seed.z)*exp(-u*4.)/(1.+floor(id/4.));
 vec2 v=vec2((x+u*.45)*lengthNow,(uv.y-.5)*width);
 pos=vec3(spin(angle)*v,.17+.004*id);
 `,
    `
 float v=abs(st.y*2.-1.);
 col=mix(vec3(.09,.54,1.9),tint*2.,mod(id,2.))+vec3(1.5)*bell(v,.37);
 opacity=impact()*(1.-st.x*st.x)*exp(-advance()*2.4);
 `,
    "glow",
    1,
    clock,
  );
  fx.flare(
    `radius=vec2(1.88,1.44);pos.z=.28;`,
    `
 vec2 v=spin(.36)*q;
 float star=bell(v.x,.004)*bell(v.y,.37)+bell(v.y,.009)*bell(v.x,.55);
 col=(tint*1.86+.08)*bell(r,.17)+vec3(2.,1.8,1.2)*(star+glint(v*1.66)+bell(r,.056));
 opacity=impact()*exp(-advance()*3.2);`,
    1,
    clock,
  );
  fx.strip(
    48,
    6,
    `
 float u=sat((advance()-.045*seed.z)*1.39);
 float age=mix(u*.83,u,uv.x);
 float a=(seed.x-.5)*spread*1.86+mod(id,2.)*3.14159-.35;
 float distanceNow=(2.-age)*age*reach*(.79+1.43*seed.y);
 pos=vec3(spin(a)*vec2(distanceNow,(uv.y-.5)*.013*uv.x),distanceNow*(seed.z-.5)*.71);
 pos.y=max(-1.17,pos.y-age*age*1.42);
 `,
    `col=mix(tint*2.,vec3(.16,.53,1.67),step(.75,seed.z))+.46;
 opacity=st.x*pulse(.45,.58,.81,1.22);`,
    "glow",
    1,
    clock,
  );
  return fx.finish();
}
