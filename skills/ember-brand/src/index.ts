import {
  sequence,
  type Host,
  cells,
} from "../../../website/rendering/elemental";

// Use the same moving front and delayed gusts for the suit, flame roots,
// smoke and embers. The phase is local to the four-second replay.
const combustion = /* glsl */ `
float frontAt(vec3 v,float time){
 float phase=.71*smoothstep(.06,1.24,time)*(1.-smoothstep(2.51,3.98,time))+
             .29*smoothstep(.65,1.46,time)*(1.-smoothstep(2.65,3.77,time));
 float h=(v.y-baseY)/bodyH;
 return burn*1.49*phase-h-.30*fbm(v.xz*5.+vec2(v.y*1.9,-v.y*3.));
}
float front(vec3 v){ return frontAt(v,p); }
float emitted(vec3 v,float birth){
 return smoothstep(-.07,.054,frontAt(v,birth))*smoothstep(.04,.39,birth)*(1.-smoothstep(3.55,3.986,p));
}
float ignition(vec3 v){
 return smoothstep(-.056,.075,front(v))*pulse(.04,.38,3.57,3.99);
}
float flareUp(float y){
 return bell(p-1.12-.085*y,.178)+.56*bell(p-2.18-.092*y,.17);
}
vec2 draft(vec3 v,float h){
 float clock=p-h*.47;
 float a=v.y*3.9-clock*6.3+dot(v.xz,vec2(3.,1.4));
 return h*vec2(.18*sin(a)+.086*sin(a*2.3+clock*5.),.128*cos(a*1.21)) * turbulence;
}
`;

export function createDemo(host: Host) {
  const body = host.previewModel;
  if (!body) throw new Error("Ember Brand requires a surface model");
  const fx = sequence(host, {
    duration: 4,
    frame: [2, 2.8, 1.4],
    view: [-0.39, 0.18, 1],
    extent: 2.8,
    fields: ["burn", "fissure", "flame", "turbulence", "smoke", "embers"],
  });

  // Capture a stable material coordinate before the sampler starts moving.
  // The controller copies fresh geometry on a model change.
  function bindChar(surface: NonNullable<Host["previewModel"]>) {
    const g = surface.geometry;
    if (!g.hasAttribute("charRest"))
      g.setAttribute("charRest", g.getAttribute("position").clone());
  }
  bindChar(body);
  fx.layer(
    body.geometry,
    "skinPoint=charRest;",
    `
 vec3 n=surfaceNormal;
 float lit=sat(dot(n,normalize(vec3(.4,.65,.55))));
 float f=front(point3);
 vec3 lattice=skinPoint*fissure;
 vec2 m=vec2(lattice.x-.61*lattice.z,lattice.y+.29*lattice.z);
 float coal=fbm(m*vec2(1.2,1.84));
 float fleck=grain2(8.6*m);
 vec3 weights=abs(cross(dFdx(skinPoint),dFdy(skinPoint)));
 weights=pow(weights/max(1e-9,length(weights)),vec3(4.));
 weights/=max(.00001,weights.x+weights.y+weights.z);
 vec2 displacement=vec2(coal,.53*fbm(m*.7))*.82+.06*fleck;
 vec2 wall=cell(lattice.zy*.83+displacement);
 vec2 roof=cell(lattice.xz*.83+displacement);
 vec2 face=cell(spin(.41)*lattice.xy*vec2(.81,.68)+displacement);
 vec3 gaps=vec3(wall.x,roof.x,face.x);
 float site=dot(weights,vec3(wall.y,roof.y,face.y));
 float rim=pow(1.-abs(n.z),2.4);
 vec3 suit=isQuinn?col:vec3(.22,.33,.5)*(.24+lit)+rim*.25;
 float hot=fbm(m*.46-vec2(0.,1.7*p));
 float surge=flareUp(point3.y);
 float glow=smoothstep(.34,.79,hot+.1*surge+.065*sin(7.*p+site*14.));
 vec3 dist=gaps/(.011+.029*glow+.01*fleck);
 float crack=dot(weights,exp(-dist*dist));
 float edge=bell(f,.072);
 float grit=pow(sat(coal*1.27+.24*fleck),3.);
 vec3 ash=mix(vec3(.007,.003,.009),vec3(.053,.034,.044),grit)*(.65+lit*1.65);
 float scorch=.083+.917*smoothstep(.34,.71,coal+.18*site);
 ash+=tint*(rim*(.41+.86*glow)+.28*glow*grit+.61*sq(glow)*dot(weights,exp(-gaps*gaps*64.)));
 ash+=scorch*crack*(tint*(.24+1.74*glow)+vec3(1.2,.41,.025)*sq(glow));
 ash+=vec3(1.55,.31,.018)*glow*step(.927,fleck)*grit;
 col=mix(suit,ash,smoothstep(-.02,.051,f))+
   (tint*1.56*edge+vec3(2.,.85,.09)*bell(f,.017))*pulse(.03,.43,3.45,3.98);
 float bounce=sat(.31-n.y*.71+rim*.41);
 col+=vec3(1.,.218,.042)*bounce*(.29*bell(f+.093,.22)+.26*sq(glow)*smoothstep(-.1,.1,f))*pulse(.12,.5,3.42,3.99);
 `,
    "solid",
    1,
    cells +
      combustion +
      `
 #ifdef IS_VERTEX
 attribute vec3 charRest;
 #endif
 varying vec3 skinPoint;
 `,
  );
  // Leave room on each side of the strip for the moving density field.
  // Width and speed vary with the source, never with a looping sawtooth.
  fx.attach(
    fx.strip(
      134,
      1,
      `
 float h=uv.y;
 vec2 d=normalize(anchor.xz+vec2(.0001));
 float hot=ignition(anchor);
 float surge=flareUp(anchor.y);
 float height=(anchor.y-baseY)/bodyH;
 float shoulder=bell(height-.71,.13);
 float crown=smoothstep(.78,.97,height);
 float s=sin(p*(5.+seed.x*3.)+id*2.17);
 float vigor=.79+.14*s+.11*sin(12.*p+anchor.y*5.+seed.y*8.)+.35*surge;
 float len=flame*(.46+.7*seed.z+.39*shoulder-.19*crown)*vigor;
 float w=(.099+.134*seed.z+.049*shoulder)*(.9+.095*s+.11*surge);
 vec2 bend=d*(.018+sin(1.76*h)*(.046+.154*seed.x+.047*shoulder));
 bend+=draft(anchor,h)*(.54+seed.y*.55)*smoothstep(.0,.57,len);
 bend*=mix(.49,1.,smoothstep(.0,.39,len));
 pos=anchor+vec3(bend.x,len*h,bend.y)*hot;
 vec3 right=vec3(1.,0.,0.)*mat3(modelViewMatrix);
 vec3 side=normalize(vec3(right.x,.00001,right.z));
 float facing=dot(d,normalize(cameraPosition.xz-anchor.xz+vec2(.001)));
 float inFront=smoothstep(.11,.91,facing);
 strength=hot*(.32+.46*seed.x)*mix(1.,.12,inFront)*(1.-.52*crown);
 strength*=.66+.34*smoothstep(-.88,.16,s);
 // The last thirty sources trace the broken bed of coals, with a brief
 // outward kick at ignition and a smaller echo during the second pulse.
 if(id>=104.){
   float a=id*2.39996+.16*p;
   float pop=bell(p-.39-.16*seed.x,.16)+.42*flareUp(0.);
   float rise=.45+.55*sq(.5+.5*sin(p*(4.+3.*seed.x)+id));
   hot=pulse(.05,.43,2.92,3.86)*sat(burn*1.7);
   float radius=.49+.17*seed.x+h*(.03+.18*pop);
   float angle=a+h*(.32+.18*sin(p*5.+id))*turbulence;
   vec2 xz=polar(angle)*radius+draft(vec3(polar(a),id),h)*.22;
   pos=vec3(xz.x,baseY+.012+h*flame*(.13+.41*seed.z+.43*pop)*rise,xz.y);
   strength=hot*(.31+.36*seed.y)*rise;
   w=.086+.092*seed.z;
 }
 pos+=side*(uv.x*2.-1.)*w*hot;
 `,
      `
 float h=st.y,x=st.x*2.-1.;
 float clock=p*(1.36+.56*seed.y);
 vec2 stream=vec2(x*1.46,h*3.68-clock*2.75)+seed.xy*35.;
 float eddy=fbm(stream*vec2(.79,.71)+vec2(.24*p,id));
 vec2 twist=vec2((eddy-.48)*1.65,grain2(stream+4.1)-.5)*turbulence;
 float curl=fbm(stream+twist);
 float tear=fbm(stream*vec2(2.45,1.49)+twist*1.38+vec2(.5*clock,-clock));
 float axis=x+(.28+1.08*h)*(eddy-.5)*turbulence;
 axis+=(curl-.5)*(.12+.82*h)*turbulence;
 float fuel=.71-abs(axis)*1.41-.76*h+(.52+.72*h)*(curl-.48)+(.45+.62*h)*(tear-.52);
 float scallop=grain2(stream*vec2(3.64,2.67)+twist*2.24-vec2(0.,clock));
 fuel+=(.12+.39*h)*(scallop-.54);
 fuel-=.29*smoothstep(.33,.79,h)*bell(tear-.32,.11);
 float mask=smoothstep(.0,.14,h)*(1.-smoothstep(.7,.99,h))*(1.-smoothstep(.71,.99,abs(x)));
 float heat=sat(fuel*1.21+.145*tear);
 vec3 red=mix(tint*vec3(1.28,.39,.68),tint*1.85,smoothstep(-.13,.22,fuel));
 col=mix(red,vec3(2.4,.56,.017),smoothstep(.33,.81,heat));
 col=mix(col,vec3(3.1,1.97,.55),smoothstep(.8,1.,heat));
 opacity=(.076*smoothstep(-.35,.08,fuel)+.83*smoothstep(-.025,.135,fuel))*mask*strength;
 `,
      "glow",
      18,
      combustion + "\nvarying float strength;\n",
    ),
  );
  // Small particles follow the tangent to their rising path. Fade at both
  // ends so even bright embers can recycle without jumping across the body.
  fx.attach(
    fx.strip(
      180,
      1,
      `
 float rate=.61+.56*seed.z;
 float u=fract(p*rate+seed.x);
 float birth=p-u/rate;
 // A short-lived spray follows the front as it reaches the upper body.
 float burst=step(mod(id,3.),.5);
 float start=1.015+.15*seed.x+.05*anchor.y;
 if(burst>.5){
   birth=start;
   u=sat((p-start)*(.98+.43*seed.z));
 }
 vec2 dir=normalize(anchor.xz+polar(id)*.16+vec2(.001));
 float v=.58+1.05*seed.y+.66*burst;
 v*=1.+.31*bell(birth-1.16,.24);
 float wiggle=tau*(u+seed.y)+1.7*p;
 vec2 drift=dir*(.08+u*(.17+.42*seed.x)+burst*.44*(1.-sq(1.-u)))+draft(anchor,u)+.114*u*turbulence*polar(wiggle);
 pos=anchor+vec3(drift.x,v*u,drift.y);
 vec3 flow=mat3(modelViewMatrix)*vec3(dir.x*(.41+.88*burst*(1.-u))-.59*sin(wiggle)*u*turbulence,v,dir.y*.38);
 vec2 axis=normalize(flow.xy+vec2(.0001));
 float size=step(id+.5,embers)*emitted(anchor,birth)*smoothstep(.0,.064,u)*(1.-smoothstep(.58,1.,u));
 vec2 trail=axis*(uv.y-.5)*(.013+.091*pow(seed.x,4.)+.062*flareUp(anchor.y))+vec2(-axis.y,axis.x)*(uv.x-.5)*(.005+.015*seed.z);
 pos+=vec3(trail,0.)*mat3(modelViewMatrix)*size;
 `,
      `
 vec2 q=2.*st-1.;
 float r=length(q);
 col=mix(tint*2.,vec3(3.5,1.75,.41),smoothstep(.13,.84,st.y)+.11*seed.x);
 opacity=(1.-smoothstep(.22,1.,r))*(.72+.28*sin(11.*p+id));
 `,
      "glow",
      1,
      combustion,
    ),
  );
  fx.disk(
    "pos*=1.36;pos.y=baseY+.016;",
    `
 vec2 v=spin(-r*1.87+p*.4)*q;
 float coal=fbm(v*6.+vec2(.4*p,0.));
 float dust=fbm(v*23.-vec2(.2*p,p*.33));
 float d=r-.43-.16*(coal-.5);
 float c=bell(d,.044);
 float pockets=smoothstep(.33,.69,coal+.21*(dust-.5));
 float ash=grain2(q*118.);
 float bits=smoothstep(.77,.94,ash)*smoothstep(.43,.76,dust)*bell(d,.194);
 float fire=c*pockets+.44*bell(d,.007)*pockets+bits;
 col=tint*(.13+1.24*coal)+vec3(1.34,.32,.01)*fire;
 opacity=(.14*bell(r,.53)+fire+.14*dust*bell(d,.18))*(1.-smoothstep(.68,.98,r))*pulse(.08,.74,2.91,3.95)*burn;
 `,
  );
  // Smoke expands as it cools. Normal alpha blending keeps its silhouette
  // darker than the fire even on the illuminated side of the studio.
  fx.attach(
    fx.strip(
      38,
      1,
      `
 vec2 q=uv*2.-1.;
 float rate=.56+.21*seed.z;
 float u=fract(p*rate+seed.x);
 vec2 dir=normalize(anchor.xz+vec2(.0001));
 vec2 drift=dir*(.1+.19*u)+draft(anchor,u)*1.18;
 pos=anchor+vec3(drift.x,flame*.61+u*1.12,drift.y);
 float rad=(.125+.48*u)*emitted(anchor,p-u/rate)*smoothstep(.0,.16,u)*step(.001,smoke);
 pos+=vec3(spin(id+.63*u)*q*vec2(.82,1.31),0.)*mat3(modelViewMatrix)*rad;
 cooling=u;
 `,
      `
 vec2 q=st*2.-1.;
 float k=fbm(q*2.14+vec2(id,-p*.91));
 float cloud=fbm(q*4.26+k*2.72+id-vec2(.0,p*.65));
 float density=.95-length(q)+.97*(k-.52)+.81*(cloud-.51);
 col=mix(vec3(.22,.052,.026),vec3(.076,.064,.086),smoothstep(.04,.55,cooling));
 opacity=smoke*.48*smoothstep(.11,.93,density)*smoothstep(.0,.19,cooling)*(1.-smoothstep(.31,1.,cooling))*(1.-smoothstep(.67,.99,length(q)));
 `,
      "glass",
      1,
      combustion + "\nvarying float cooling;\n",
    ),
  );
  const demo = fx.finish();
  return {
    ...demo,
    update(seconds: number) {
      bindChar(body);
      demo.update(seconds);
    },
  };
}
