import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: Infinity,
    frame: [2.95, 3.1, 1.92],
    view: [0.28, 0.35, 1],
    extent: 1.4,
    fields: ["waist", "turns", "wind", "leaves"],
  });
  const funnel = `
 vec3 swirl(float f,float a,float extra){
  float gust=sin(t*wind*3.1-f*5.8);
  float r=waist+.79*sq((f-.34)*1.56)+extra;
  r*=1.+.16*gust;
  r*=1.+.1*sin(10.*f+a*.63-t*wind*2.);
  vec2 q=polar(a+tau*f*turns-t*wind*3.4+.36*sin(t*wind*2.4-f*3.))*r;
  q.x+=.39*sin(f*5.+.76*t*wind)*f;
  q.y+=.22*f*gust;
  return vec3(q.x,.035+f*2.88,q.y);
 }`;
  fx.strip(
    14,
    112,
    `
 float f=uv.x*(.79+.21*seed.y);
 float band=(uv.y-.5)*(.16+.83*seed.y)*sin(uv.x*3.14159);
 pos=swirl(f,seed.x*tau+band,seed.z*.39);
 `,
    `
 float feather=sin(3.14159*st.x);
 float k=fbm(vec2(st.x*6.-t*wind*3.,st.y*9.+id));
 float w=pow(st.y,6.);
 col=tint*(.92+w)+vec3(.61,1.,.94)*w;
 opacity=feather*(.085+w*.45)*smoothstep(.14,.66,k);
 `,
    "glow",
    5,
    funnel,
  );
  fx.strip(
    6,
    106,
    `
 float f=uv.x*(.53+seed.z*.28)+seed.z*.17;
 float a=id*2.39996+.5*sin(uv.x*5.+id-t*wind*1.6);
 float band=(uv.y-.5)*(.08+.64*seed.y)*sin(uv.x*3.14159);
 pos=swirl(f,a+band,.37+band*.19);
 `,
    `
 float k=fbm(vec2(st.x*6.-t*wind*2.,st.y*4.+id));
 float edge=pow(st.y,7.);
 col=mix(tint*.52,vec3(.63,1.54,1.18),edge+.32*k);
 opacity=sin(st.x*3.14159)*smoothstep(.25,.53,k)*(.34+.63*edge);
 `,
    "glow",
    6,
    funnel,
  );
  fx.strip(
    140,
    6,
    `
 float u=fract(seed.x+t*wind*(.17+.11*seed.y)+.034*sin(id+t*wind*3.1));
 vec3 leaf=vec3(position.x,position.y,.23*abs(position.x));
 leaf.xy=spin(t*wind*(2.94+seed.z*3.1)+id)*leaf.xy;
 leaf.xz=spin(.89*sin(id+t*wind*3.3))*leaf.xz;
 pos=swirl(u,tau*seed.z,.15+seed.y*.58)+leaf*(.132+.31*pow(seed.z,2.))*sin(3.14159*u)*step(id+.5,leaves);
 `,
    `
 vec2 v=st-.5;float a=atan(v.y,v.x);
 v.y+=.09;float r=length(v);
 float blade=.33+.09*sin(a)-.084*sin(7.*a)+.039*sin(19.*a);if((r>blade||v.y<-.134+.2*abs(v.x))&&!(abs(v.x)<.015&&v.y<0.))discard;
 float vein=bell(sin(a*3.5)*r,.009)*smoothstep(.02,.12,r);
 col=mix(vec3(.92,.042,.003),vec3(1.45,.76,.082),seed.x)*(.39+st.y)+.32*vein+.26*bell(v.x,.014);
 `,
    "solid",
    2,
    funnel,
  );
  fx.disk(
    `pos*=1.55;pos.y=.02+.026*id;`,
    `
 float n=fbm(vec2(cos(angle+t*wind*2.+id)*2.,r*18.));
 col=tint*1.5;opacity=(bell(r-.46-id*.23,.087)*.47+bell(r-.53,.012)) * n;
 `,
    2,
  );
  fx.flare(
    `
 float u=fract(seed.x+t*wind*.33);
 pos=swirl(u,id,.12+.69*seed.z);
 radius=vec2(.011+.064*pow(seed.y,5.))*sin(u*3.14159);
 `,
    `col=tint+.77;opacity=glint(q);`,
    132,
    funnel,
  );
  return fx.finish();
}
