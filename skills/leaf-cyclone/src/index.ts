import type { InstancedBufferGeometry } from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

// All layers share the same travelling gust. Distances are measured from
// a moving spine, preserving an open eye even as the crown leans sideways.
const air = /* glsl */ `
 float lag=0.;
 float clockTime(){return t*wind-lag;}
 float spacing(){return 1.-.42*smoothstep(1.35,3.,turns);}
 float pressure(float h){
   float a=clockTime()*2.42-h*3.8;
   return a+.42*sin(.61*a);
 }
 float gust(float h){
   return .05+.95*sq(.5+.5*cos(pressure(h)));
 }
 float throat(float h){
   float bellMouth=1.-smoothstep(0.,.31,h);
   float lip=smoothstep(.29,1.13,h);
   return waist+.25*bellMouth+.82*lip+(.081+.388*lip)*gust(h);
 }
 vec2 spine(float h){
   float a=clockTime()*1.22-4.1*h;
   return h*vec2(.49*cos(a)+.23,.32*sin(a*.83));
 }
 float twist(float h){
   return tau*turns*(h+.029*sin(h*6.2)) + .276*sin(7.*h-clockTime()*2.8);
 }
 vec3 flow(float h,float a,float offset){
   float wave=sin(3.*a-5.*h-4.1*clockTime());
   float d=throat(h)*(1.+.064*wave)+offset;
   vec2 at=spine(h)+polar(a)*d;
   return vec3(at.x,.014+h*2.91,at.y);
 }
`;

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: Infinity,
    frame: [4.55, 3.18, 1.92],
    view: [0.28, 0.255, 1],
    extent: 2.76,
    fields: ["waist", "turns", "wind"],
  });

  // Two open shells carry streaked, slowly unravelling mist. Sample noise
  // on a circle so that orbiting behind the vortex reveals no texture seam.
  fx.strip(
    2,
    72,
    `
      float h=uv.y;
      pos=flow(h,uv.x*tau,-.056+id*.122);
    `,
    `
      float h=st.y;
      float c=clockTime();
      float a=st.x*tau-twist(h)-c*(1.82+.41*id)+id*3.14;
      float drift=3.4*h-c*.98;
      vec2 v=polar(a);
      float warp=grain2(2.3*v+drift+id*13.);
      vec2 f=polar(a+.48*(warp-.5));
      float mist=fbm(f*2.4+drift);
      float lines=grain2(f*13.+drift*2.1);
      vec3 normal=normalize(cross(dFdx(point3),dFdy(point3)));
      float facing=abs(dot(normal,normalize(cameraPosition-point3)));
      float w=smoothstep(.12,.73,facing)*smoothstep(.0,.19,h)*(1.-smoothstep(.54,.97,h+.28*(mist-.48)));
      float dense=smoothstep(.26,.84,mist*.79+lines*.21);
      vec3 deep=tint*vec3(.16,.29,.93);
      col=mix(deep,tint*1.27+.12,dense*dense);
      opacity=w*(.025+.407*sq(dense))*(.42+.9*gust(h))*(1.-.47*id);
    `,
    "glow",
    68,
    air,
  );

  // A moving section of each helix forms a sweeping blade of air. Each
  // blade catches the gust at a different height and sheds a thin wake.
  fx.strip(
    9,
    94,
    `
      float c=clockTime();
      float x=uv.x;
      float m=fract(seed.z+c*(.255+.053*seed.x));
      float h=m*1.58-.54+x*(.28+.17*seed.y);
      float width=pow(max(0.,sin(x*3.141593)),.68);
      float a=id*2.39996+c*(1.36+.37*seed.y)+twist(h)+.102*sin(6.*x+id+c*2.1);
      float reach=.022+seed.x*.188+.24*smoothstep(.54,.97,h);
      float band=(uv.y-.5)*width;
      pos=flow(h,a,reach+band*(.17+.21*seed.y));
      pos.y+=band*(.27+.21*seed.y)+.035*sin(7.*x+id-c*2.);
      pos.y=max(.008,pos.y);
    `,
    `
      float h=point3.y/2.91;
      float x=st.x;
      float d=1.-st.y;
      float c=clockTime();
      float n=fbm(vec2(x*3.6-c*1.74,st.y*6.1+id*7.));
      float silk=grain2(vec2(x*8.-c*3.2,d*47.+id*24.));
      float flutter=smoothstep(.385,.713,n+.132*silk);
      float lip=bell(d-.056-.046*sq(n),.038+.017*silk);
      float wash=sq(1.-d)*(.6+.6*silk);
      float life=smoothstep(.0,.094,h)*(1.-smoothstep(.73,1.,h));
      float w=life*pow(max(0.,sin(3.141593*x)),.67);
      col=mix(tint*vec3(.1,1.23,1.58),vec3(1.84,2.28,1.95),lip*.85+wash*.21);
      opacity=spacing()*w*(.37+.85*gust(h))*(lip*.4+wash*.38)*flutter;
    `,
    "glow",
    4,
    air,
  );

  // Keep a broad, readable stroke through the narrowest part of the
  // vortex. Split the trailing edge into filaments as the air accelerates.
  fx.strip(
    3,
    164,
    `
      float c=clockTime();
      float x=uv.x;
      float h=x*(.89+.11*seed.y);
      float side=uv.y-.5;
      float w=sin(3.14159*x);
      float a=twist(h)+c*2.1+id*tau/3.+.13*sin(c*2.8-8.*h+id);
      float tip=smoothstep(.67,1.,x);
      float width=.45+.45*gust(h)+.1*sin(24.*h-5.*c+id);
      float radius=.148+.096*sin(7.*h-c*2.4+id)+.58*tip+.26*bell(h,.137);
      radius+=.048*side*sin(54.*x+id-12.*c);
      pos=flow(h,a,radius+side*w*.28*width);
      pos.y+=side*w*.59*width+.15*tip*sin(2.*a+c);
    `,
    `
      float x=st.x,y=st.y,c=clockTime();
      float h=point3.y/2.91;
      float u=x*6.3-c*2.4+id*32.;
      float n=fbm(vec2(u,y*5.3));
      float k=grain2(vec2(u*1.9,y*38.+n*2.1));
      float mask=smoothstep(.373,.69,n*.67+k*.19+y*.21);
      float feather=smoothstep(.0,.43,y)*(1.-smoothstep(.91,1.,y));
      float light=bell(y-.806-.095*n,.033+.031*k)*mask;
      float stroke=pow(max(0.,sin(3.141593*x)),.57);
      vec3 deep=tint*vec3(.035,.48,.83);
      vec3 edge=mix(tint*1.58,vec3(1.3,2.1,1.67),light);
      float farSide=.18+.82*smoothstep(-.5,.22,dot(normalize(cameraPosition-point3),point3-vec3(0.,1.55,0.)));
      col=mix(deep,edge,sq(y))+.29*light;
      col+=vec3(.65,.26,.02)*bell(h-.76,.14)*gust(h)*light;
      opacity=spacing()*farSide*(.43+.998*gust(h))*stroke*mask*(.86*light+.7*feather*sq(y)+.18*k*feather);
    `,
    "glow",
    5,
    air,
  );

  // Curl the outer air horizontally as it enters at the foot and peels
  // away at the rim. The white crest thins to a point at both ends.
  fx.strip(
    12,
    76,
    `
      float c=clockTime();
      float x=uv.x;
      float cap=step(6.,id);
      float u=fract(seed.x+c*(.39+.19*seed.y));
      float h=mix(.035+.136*u*u,.52+.415*u,cap);
      float a=id*2.4+c*(2.56+1.47*seed.y)-(1.-x)*(1.45+seed.z*2.94);
      float w=sin(3.14159*x)*(uv.y-.5);
      float r=mix((1.-u)*(1.13+.31*seed.z),u*(.33+.46*seed.z),cap);
      pos=flow(h,a,r+.116*w);
      pos.y+=(x-.5)*mix(.28,.69,cap)+(.051+.063*cap)*sin(1.8*a-c*3.+id)+w*(.13+.19*seed.z);
      pos.y=max(.012,pos.y);
    `,
    `
      float u=fract(seed.x+clockTime()*(.39+.19*seed.y));
      float blade=sin(3.14159*st.x)*sq(sin(3.14159*u));
      float d=st.y;
      float k=grain2(vec2(st.x*6.-clockTime()*3.,d*13.+id));
      float edge=bell(d-.839-.04*k,.059);
      col=mix(tint*1.38,vec3(1.68,1.94,1.41),edge+.25*k);
      opacity=blade*(edge*.68+.259*d*d+.094*k)*smoothstep(.22,.72,k+.16*st.x);
    `,
    "glow",
    3,
    air,
  );

  fx.disk(
    `pos*=2.48;pos.y=.011;`,
    `
      float c=clockTime();
      float a=angle-c*2.46+3.6*r;
      vec2 v=polar(a);
      float n=fbm(v*2.57+vec2(4.*r+c,3.*r));
      float grain=grain2(8.*v+12.*r+c);
      float f=r-.23*waist+.15*(n-.5);
      float curl=smoothstep(.43,.76,n+.123*grain);
      float wisps=bell(f-.346,.186)*curl*curl;
      float edge=bell(f-.217,.009)+.61*bell(f-.432,.004);
      float light=bell(f-.18,.19);
      col=mix(tint*vec3(.13,.36,.87),tint*1.46+.26,curl);
      opacity=(.38+.61*gust(.0))*(.24*wisps+.38*edge*sq(curl)+.174*light)*(1.-smoothstep(.62,.98,r));
    `,
    1,
    "glow",
    air,
  );

  // Follow a material point from the ground into the updraft and out
  // over the lip. The heavier leaves skim longer before they lift.
  const maple =
    air +
    /* glsl */ `
    varying vec3 flight;
    #ifdef IS_VERTEX
    float azimuth(){return id*2.39996+seed.y*3.2+.32*sin(2.*clockTime()+id);}
    float speedFor(float mass){return .319-.136*mass;}
    vec3 leafPath(float u,float mass,float phase){
      float c=clockTime();
      float rise=sat((u-.112-.052*mass)/.69);
      float lift=rise*rise*(2.-rise);
      float release=smoothstep(.68,1.,u);
      float h=(.74+.18*seed.x)*lift;
      float a=phase+u*(8.6+seed.x*3.)+twist(h)*.63;
      float flutter=sin(a*1.42+c*1.74+id);
      float r=1.08*(1.-smoothstep(.0,.29,u))+.17+.45*seed.y+.088*flutter+.51*release;
      vec3 center=flow(h,a,r);
      center.y+=.03+.036*abs(flutter)+lift*(.113*flutter+.236*gust(h))-1.16*sq(release);
      flight=vec3(a,flutter,lift);
      return center;
    }
    #endif
  `;
  const foliage = fx.strip(
    140,
    8,
    `
      float c=clockTime();
      float mass=hash(vec2(23.,id));
      float u=fract(seed.z+c*speedFor(mass));
      float phase=azimuth();
      vec3 center=leafPath(u,mass,phase);
      float size=(.126+.264*mass*mass+.084*seed.y)*smoothstep(.0,.085,u)*(1.-smoothstep(.835,1.,u));
      vec2 v=uv-.5;
      vec3 leaf=vec3(v,.41*abs(v.x)+.38*v.y*v.y+v.x*v.y*flight.y*.85);
      float updraft=smoothstep(.09+.045*mass,.33,u);
      leaf.xy=spin(phase+u*8.)*leaf.xy;
      leaf.yz=spin(1.57+updraft*((u-.21)*(11.+16.*seed.y)+(seed.x-.5)*3.14))*leaf.yz;
      leaf.xz=spin(flight.x+.64*flight.y)*leaf.xz;
      pos=center+leaf*size;
      pos.y=max(.015,pos.y);
    `,
    `
      // Seven pointed lobes meet at the petiole. Measure the veins in
      // lobe coordinates so they stay registered as the blade folds.
      vec2 v=st-vec2(.5,.34);
      v.x*=1.+.09*flight.y;
      float a=atan(abs(v.x),v.y);
      float lobe=min(3.,floor(a/.715+.5));
      vec2 local=spin(lobe*.715)*vec2(abs(v.x),v.y);
      float u=local.y/(.644-.127*lobe);
      float width=(.145-.014*lobe)*(1.-pow(abs(u),1.34))*(.83+.17*cos(13.*u));
      float teeth=.022*(1.-fract(u*6.+.2));
      vec3 normal=normalize(cross(dFdx(point3),dFdy(point3)));
      bool stem=abs(v.x+.038*sq(v.y))<.009 && v.y<.025;
      if(!stem && (abs(local.x)>width+teeth || u<.0 || u>1. || a>2.48))discard;
      float vein=bell(local.x,.008)*(1.-u);
      float branch=bell(fract(u*5.-abs(local.x)*4.2)-.5,.056);
      float soft=.26+.74*abs(dot(normal,normalize(vec3(-.41,.85,.34))));
      float rim=pow(sat(1.-abs(dot(normal,normalize(cameraPosition-point3)))),3.);
      float hue=hash(vec2(id,63.))+.086*flight.y;
      vec3 red=mix(vec3(.31,.002,.019),vec3(1.07,.041,.003),smoothstep(.0,.84,st.y));
      vec3 gold=mix(vec3(1.03,.057,.002),vec3(2.06,.88,.016),st.y);
      vec3 color=mix(red,gold,smoothstep(.36,.95,hue));
      float trim=smoothstep(.64,1.,abs(local.x)/max(.013,width+teeth));
      col=color*(soft+.24*flight.z+.28*trim+.34*rim)+vec3(.41,.186,.018)*(vein+.19*branch);
      // The backlit edge flashes warm as it rolls past the key.
      col+=vec3(1.64,.72,.11)*sq(rim)*trim;
      if(stem)col=vec3(.42,.082,.007);
    `,
    "solid",
    7,
    maple,
  );

  // A short warm wake uses the actual earlier leaf positions. Clamp the
  // history at birth so a new leaf never connects to its previous flight.
  const wakes = fx.strip(
    140,
    14,
    `
      float mass=hash(vec2(23.,id));
      float speed=speedFor(mass);
      float u=fract(seed.z+t*wind*speed);
      lag=min(u/speed,(1.-uv.x)*(.086+.136*seed.y));
      float phase=azimuth();
      pos=leafPath(u-lag*speed,mass,phase);
      float life=smoothstep(.09,.29,u)*(1.-smoothstep(.82,.99,u));
      float size=life*smoothstep(.39,.85,mass);
      pos.y+=(uv.y-.5)*(.044+.091*seed.y)*size*uv.x;
      flight.z=size;
    `,
    `
      vec3 ember=mix(vec3(1.71,.088,.006),vec3(2.3,1.17,.21),hash(vec2(id,63.)));
      col=ember;
      opacity=flight.z*sq(st.x)*(.16+.5*bell(st.y-.5,.139));
    `,
    "glow",
    2,
    maple,
  );

  // The foot throws up a low skirt of translucent dust. Billboards
  // dissolve against the floor rather than clipping through the plane.
  fx.flare(
    `
      float c=clockTime();
      float u=fract(seed.y+c*(.55+.29*seed.x));
      float a=id*2.4+u*2.5+c;
      float d=waist+.11+(1.-u)*(.64+.91*seed.z);
      pos=flow(.0,a,d-throat(.0));
      pos.y+=.014+.29*u*u;
      radius=vec2(.72,.314)*sin(3.14159*u)*(.53+.47*seed.x);
    `,
    `
      float n=fbm(2.7*q+id+clockTime()*1.24);
      col=mix(tint*vec3(.14,.54,.82),tint+.24,n);
      opacity=smoothstep(.011,.12,point3.y)*bell(r,.66)*smoothstep(.25,.8,n)*(.12+.25*gust(.0));
    `,
    46,
    air,
  );

  // Torn wisps travel through the eye faster than the broader air sheets.
  fx.strip(
    29,
    55,
    `
      float c=clockTime();
      float x=uv.x;
      float u=fract(seed.y+c*(.34+.19*seed.x));
      float h=u*1.36-.32+.28*x;
      float a=id*2.4+c*2.21+twist(h)+.11*sin(id+x*5.+c)+x*.6;
      float k=sin(3.14159*x);
      float offset=(.014+.53*sq(seed.z))*(.8+.61*gust(h));
      float w=(uv.y-.5)*k;
      pos=flow(h,a,offset+w*.089+.016*sin(9.*x+id+c));
      pos.y+=.09*w+.028*sin(4.*x-c*2.16+id);
      pos.y=max(.009,pos.y);
    `,
    `
      float h=point3.y/2.91;
      float k=grain2(vec2(st.x*5.-clockTime()*2.64,st.y*6.+id));
      float w=sin(3.14159*st.x)*smoothstep(.0,.1,h)*(1.-smoothstep(.78,1.,h));
      float strand=bell(st.y-.74,.105);
      col=mix(tint+.18,vec3(1.32,1.8,1.74),strand);
      opacity=spacing()*w*sq(k)*(.12+.64*strand)*(.66+.56*gust(h));
    `,
    "glow",
    1,
    air,
  );
  // Each pressure crest drives a spray of low, outward-skipping flecks.
  fx.strip(
    92,
    7,
    `
      float u=fract(pressure(0.)/tau-.16*seed.y+.048);
      float x=uv.x;
      float a=id*2.4+1.76*u+.36*x;
      float d=.22+waist+(.81+seed.x)*(1.-sq(1.-u))*(.77+.23*x);
      float height=(.06+.34*seed.z)*abs(sin(5.2*u))*(1.-u);
      pos.xz=d*polar(a);
      pos.y=.019+height+(.004+.018*seed.y)*(uv.y-.5)*sin(3.14159*x);
    `,
    `
      float u=fract(pressure(0.)/tau-.16*seed.y+.048);
      col=mix(tint+.41,vec3(1.8,.72,.059),step(.73,seed.y));
      opacity=smoothstep(.0,.067,u)*sq(1.-u)*st.x;
    `,
    "glow",
    1,
    air,
  );
  // Short grains show the tangential velocity even between large gusts.
  fx.strip(
    218,
    4,
    `
      float c=clockTime();
      float u=fract(seed.x+c*(.42+.18*seed.z));
      float a=seed.y*tau+u*11.+c*1.37;
      float h=u*u*.97;
      float x=(uv.x-1.)*(.027+.17*sq(seed.y));
      pos=flow(h+x*.028,a+x,.06+.71*seed.z);
      pos.y+=(uv.y-.5)*(.005+.021*seed.x)*sin(uv.x*3.14159);
      pos.y=max(.01,pos.y);
    `,
    `
      float u=fract(seed.x+clockTime()*(.42+.18*seed.z));
      col=mix(tint+.38,vec3(2.4,.83,.084),step(.76,seed.z));
      opacity=sin(3.14159*u)*st.x*.89;
    `,
    "glow",
    1,
    air,
  );
  fx.flare(
    `
      float c=clockTime();
      float u=fract(seed.z+c*(.24+.16*seed.x));
      pos=flow(u,id*2.4+c*3.6,.13+.82*seed.y);
      radius=vec2(.023+.109*pow(seed.x,5.))*sin(u*3.14159)*(.57+.43*sin(c*9.+id));
    `,
    `
      col=mix(tint+.77,vec3(2.4,1.03,.22),step(.58,seed.y)); opacity=glint(q);
    `,
    132,
    air,
  );
  // Skip unused leaf instances, including their history and fragment work.
  const effect = fx.finish();
  return {
    ...effect,
    set(values: Parameters<typeof effect.set>[0]) {
      effect.set(values);
      const count = Math.max(
        0,
        Math.min(140, Math.round(Number(values.leaves))),
      );
      (foliage.geometry as InstancedBufferGeometry).instanceCount = count;
      (wakes.geometry as InstancedBufferGeometry).instanceCount = count;
    },
  };
}
