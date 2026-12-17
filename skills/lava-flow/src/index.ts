import * as T from "three";
import {
  sequence,
  type Host,
  cells,
} from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: Infinity,
    frame: [3.62, 0.58, 2.96],
    view: [0.08, 0.76, 1],
    extent: 0.98,
    fields: ["crust", "scale", "flow", "heat", "relief"],
  });
  const lava =
    cells +
    `
 vec3 crustField(vec2 q){
   vec2 v=q*vec2(1.18,.67)*scale;
   v.y-=flow*t;
   v.x+=.61*sin(v.y*1.29)+.27*sin(2.6*v.y+.72*v.x);
   v+=vec2(.64,-.47)*fbm(v*1.57);
   v.y+=.23*grain2(v*2.1);
   vec2 k=cell(v);float grit=fbm(v*3.7);
   float river=bell(v.x+.34*sin(v.y*2.)-.11,.55+.14*sin(3.*v.y+flow*t*5.));
   float m=k.x+.25*(grit-.5)+.37*(k.y-.45)+.61*pow(length(q)*.57,6.)-.44*river;
   float threshold=.36*(1.-crust);
   return vec3(smoothstep(threshold-.052,threshold+.124,m),grit,m-threshold);
 }`;
  fx.layer(
    new T.CylinderGeometry(1.8, 1.7, 0.32, 108, 1, true),
    `
 pos.y+=.16;pos.xz*=.993;`,
    `
 float v=fbm(point3.xy*vec2(4.,2.)+point3.z);
 col=vec3(.082,.053,.05)*v+tint*.45*bell(v-.6,.065)*st.y;
 `,
    "solid",
  );
  fx.layer(
    new T.PlaneGeometry(2, 2, 170, 170),
    `
 vec2 q=position.xy*1.79;
 vec3 m=crustField(q);
 pos=vec3(q.x,.316+relief*m.x*(.51+.42*m.y)*smoothstep(0.,.24,1.79-length(q)),q.y);
 `,
    `
 vec2 q=point3.xz;if(length(q)>1.79)discard;
 vec3 m=crustField(q);
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float l=max(0.,dot(n,normalize(vec3(-.48,.65,.6))));
 float grit=fbm(q*46.+vec2(0.,-flow*t*8.));
 vec2 drift=q*vec2(9.,2.6)-vec2(0.,flow*t*1.67);
 float eddy=fbm(drift+vec2(sin(drift.y*2.)*1.8+m.y,grit*.42));
 float hot=smoothstep(.24,.82,eddy-.59*m.z+.055*sin(6.*drift.y+t*flow*15.));
 vec3 stone=vec3(.035,.028,.042)*(.18+sq(l)*1.74)*(.16+grit*1.28)
   +tint*heat*(.39*bell(m.z,.106)+.11*bell(m.z-.19,.027)*grit);
 vec3 molten=mix(tint*vec3(.61,.19,.14),tint*2.4,hot)+vec3(1.64,.82,.082)*pow(hot,4.);
 molten+=vec3(.89,.36,.02)*bell(eddy-.64,.039);
 vec3 eye=normalize(cameraPosition-point3);
 float gloss=pow(sat(dot(reflect(-eye,n),normalize(vec3(-.4,.72,-.59)))),26.);
 float ridges=bell(grit-.51,.078)*smoothstep(.063,.23,m.z);
 stone+=vec3(.11,.083,.091)*gloss*(.47+ridges);
 molten+=tint*bell(eddy-.72,.07)*1.72;
 col=mix(molten*heat,stone,m.x);
 `,
    "solid",
    1,
    lava,
  );
  // Short fountains follow the hottest channel and fall back into the melt.
  fx.layer(
    new T.IcosahedronGeometry(1, 1),
    `
 float age=fract(t*(.51+seed.z*.32)+seed.y);
 float u=sat((age-.51)/.49);
 float z=seed.x*2.15-1.08;
 float y=z*.67*scale-t*flow;
 float x=(-.61*sin(y*1.29)-.27*sin(y*2.6)-.34*sin(y*2.)-.15)/(1.18*scale);
 pos*=vec3(.026,.051,.026)*seed.z*sin(u*3.14159)*heat;
 pos+=vec3(x+(seed.y-.5)*u*.6,.34+u*(1.-u)*2.37*seed.z*heat,z+u*.26);
 `,
    `col=tint*2.1+vec3(.82,.47,.04)*max(0.,normalize(faceN).y);`,
    "solid",
    52,
  );
  fx.flare(
    `
 float v=fract(t*(.42+seed.x*.2)+seed.y);
 vec2 q2=polar(seed.z*tau)*sqrt(seed.x)*1.6;
 pos=vec3(q2.x+.08*sin(t*3.+id),.37+.89*v,q2.y);
 radius=vec2(.018,.038)*(1.-v)*heat;
 `,
    `col=tint*4.+vec3(.8,.34,.02);opacity=1.-r;`,
    132,
  );
  fx.flare(
    `
 float age=fract(t*(.31+.19*seed.x)+seed.y);
 float z=seed.z*2.34-1.17;
 float y=z*.67*scale-flow*t;
 float x=(-.61*sin(y*1.29)-.27*sin(y*2.6)-.34*sin(y*2.)-.15)/(1.18*scale);
 pos=vec3(x+.18*age,.38+age*(.48+.21*seed.z),z);
 radius=vec2(.29,.19)*sin(3.14159*age)*heat;
 `,
    `col=tint*(1.-st.y);opacity=bell(r,.65)*.18*fbm(2.*q+vec2(id,t));`,
    31,
  );
  return fx.finish();
}
