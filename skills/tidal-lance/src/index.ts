import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 3.2,
    frame: [4.5, 2, 0.95],
    view: [0.42, 0.28, 1],
    floor: -1,
    extent: 2,
    fields: ["jet", "twists", "spray", "poolSize"],
  });
  const wave = `float flowJet(){return pulse(.51,.84,2.15,2.71);}
 float head(){return sq(smoothstep(.51,.84,p));}
 float profile(float u){
   float rounded=sqrt(sat((1.-u)*11.));
   return flowJet()*(1.+.3*bell(p-.812,.068)+.16*sin(u*9.-t*12.))*mix(rounded,1.,pulse(.8,.94,2.18,2.46));
 }
 vec3 axis(float x){
   return vec3(-1.36+2.68*x,.16*sin(4.2*x)*sin(3.14159*x),.09*sin(5.*x));
 }
 float strength(){return .72+.28*pulse(.01,.48,1.65,3.1);}`;
  fx.layer(
    new T.SphereGeometry(1, 64, 48),
    `
 pos*=poolSize*strength()*(1.+.06*sin(t*7.+position.y*8.)+.03*sin(position.x*11.+t*9.));
 pos.x-=1.36;
 `,
    `
 float rim=1.-abs(normalize(faceN).z);
 float n=fbm(st*vec2(8.,13.)+vec2(t*3.,sin(t*4.)));
 col=mix(vec3(.001,.018,.12),tint*.71,sq(n)+.59*rim)+vec3(.52,.94,1.3)*(pow(rim,4.)+.72*smoothstep(.66,.75,n));
 col+=tint*bell(n-.61,.023)*.44;
 opacity=1.;
 `,
    "solid",
    1,
    wave,
  );
  fx.strip(
    1,
    112,
    `
 float x=uv.x*head();
 float a=tau*uv.y;
 float w=jet*profile(uv.x)*(1.35-.64*x+.08*sin(x*24.-t*10.+a*3.));
 pos=axis(x)+vec3(0.,polar(a)*w);
 `,
    `
 float a=tau*st.y;
 float crestPhase=st.x*24.-t*10.+a*3.;
 vec2 radial=polar(a-.13*cos(crestPhase));
 float slope=jet*(.64-1.92*cos(crestPhase)-1.44*cos(9.*st.x-t*12.))/2.68;
 vec3 n=normalize(vec3(slope,radial));
 float rim=1.-abs(dot(n,normalize(cameraPosition-point3)));
 vec2 stream=vec2(st.x*3.-t*4.,st.y*19.+1.6*sin(st.x*7.-t*5.));
 float f=fbm(stream);
 float crest=smoothstep(.59,.77,f);
 float gloss=bell(reflect(normalize(point3-cameraPosition),n).y-.62,.078);
 col=mix(vec3(.002,.022,.14),tint,.13+sq(f)*.71+rim*.56);
 col+=vec3(.57,1.2,1.45)*(crest*.66+pow(rim,3.)+gloss*.59);
 `,
    "solid",
    28,
    wave,
  );
  fx.strip(
    5,
    112,
    `
 float x=uv.x*head();
 float a=tau*(id*.2+uv.y*(.044+.13*seed.z)+x*twists*.36-t*.58);
 float w=jet*(1.55-.54*x+.36*sin(x*7.+id-t*4.)+.3*uv.y)*profile(uv.x);
 pos=axis(x)+vec3(0.,polar(a)*w);
 `,
    `
 float f=fbm(vec2(st.x*6.-t*5.,st.y*3.+id));
 float edge=smoothstep(.8,1.,st.y);
 col=mix(tint*.32,vec3(.49,.94,1.24),edge+smoothstep(.53,.71,f)*.63);
 opacity=smoothstep(0.,.14,st.x)*(.24+.57*edge)*smoothstep(.21,.49,f)*smoothstep(.0,.17,st.y);
 `,
    "glow",
    5,
    wave,
  );
  // Curl the impact sheet back towards the source and break up its lip.
  fx.strip(
    1,
    168,
    `
 float a=uv.x*tau;
 float u=uv.y;
 float tip=grain2(vec2(cos(a),sin(a))*4.+t*2.);
 float reach=(.26+.58*tip)*spray*(.9+.33*bell(p-.986,.112)+.11*sin(a*3.-t*8.));
 float r=jet*.59+u*reach;
 vec3 v=vec3(.48*u-.63*u*u*tip,polar(a)*r);
 v.y-=.18*u*u;
 v.y=max(-.974,v.y);
 v.x+=.071*sin(7.*a+t*5.)*u;
 pos=axis(1.)+v*pulse(.82,.98,2.14,2.46);
 `,
    `
 float f=fbm(vec2(st.x*37.,st.y*3.-t*5.));
 float lip=smoothstep(.71,1.,st.y);
 col=mix(tint*.53,vec3(.85,1.46,1.74),lip+smoothstep(.56,.7,f));
 opacity=smoothstep(.18,.51,f)*(.43+.23*lip)*(1.-smoothstep(.7,1.,st.y)*smoothstep(.3,.63,1.-f));
 `,
    "glass",
    10,
    wave,
  );
  fx.strip(
    25,
    36,
    `
 float x=uv.x;
 float a=seed.x*tau+1.65*x+sin(t*5.+id)*.19;
 float r=(seed.y*.7+.16)*x*spray+(uv.y-.5)*.11*(1.-x)+jet*.21;
 pos=vec3(1.3+x*(.27+.51*seed.z)*spray,polar(a)*r);
 pos.y=max(-.97,pos.y-.28*x*x);
 pos=vec3(1.3,0.,0.)+(pos-vec3(1.3,0.,0.))*pulse(.81,.98,2.11,2.47);
 `,
    `col=tint+vec3(.63,.85,1.);opacity=(1.-st.x)*(.19+.45*seed.y);`,
  );
  fx.layer(
    new T.SphereGeometry(1, 8, 6),
    `
 float age=fract(t*(1.31+.53*seed.x)+seed.y);
 float a=seed.z*tau;
 vec3 from=vec3(-1.36,0.,0.)+vec3(sin(id),polar(a+t*2.))*(1.-age);
 vec3 to=vec3(1.32+seed.y*age*.95,polar(a)*(jet+age*(.28+seed.x)) *spray);
 to.y-=.79*age*age;
 
 pos*=vec3(1.2,1.,1.)*(.007+.037*pow(seed.z,3.))*(1.-age*age)*smoothstep(.0,.09,age)*(1.-pulse(.72,.85,.85,.96)-pulse(2.37,2.65,2.65,2.9));
 pos+=p<.85||p>2.65?from:to;pos.y=max(pos.y,-.98);
 `,
    `vec3 n=normalize(faceN);col=mix(tint*.45,vec3(1.4),sq(1.-abs(n.z))+.72*max(0.,n.y));`,
    "solid",
    180,
  );
  fx.flare(
    `pos=axis(id<.5?0.:head());radius=vec2(id<.5?.96:.92*flowJet());`,
    `col=tint;opacity=.19*bell(r,.42);`,
    2,
    wave,
  );
  fx.disk(
    `
 float age=fract(t*.93+id*.33);
 pos*=.24+age*.98*spray;pos+=vec3(1.41,-.996+.003*id,0.);
 `,
    `
 float age=fract(t*.93+id*.33);
 col=tint*1.3;opacity=bell(r-.87,.023)*pulse(.91,1.2,2.32,2.91)*(1.-age)*(.42+.35*sin(angle*7.+id));
 `,
    3,
  );
  fx.flare(
    `
 float age=sat((p-.823-seed.y*.12)*1.94);
 vec2 v=polar(seed.x*tau)*age*(.26+.71*seed.z)*spray;
 pos=vec3(1.32+age*(.24+.55*seed.y),max(-.94,v.x-.44*age*age),v.y);
 radius=vec2(.23,.135)*sin(age*3.14159);
 `,
    `
 float k=fbm(q*1.9+id);
 col=tint+.42;opacity=bell(r,.62)*smoothstep(.23,.74,k)*.24;
 `,
    36,
  );
  return fx.finish();
}
