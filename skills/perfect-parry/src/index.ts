import { previewCapsule, targetMarkings } from "../../../website/catalog/preview-capsule";
import { loadQuinn } from "../../../website/catalog/preview-model";
import { createStriker } from "./striker";
import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

// Loft the blade, guard, grip and pommel into a single indexed mesh.
// Along the blade, UV.y runs from the ridge to the cutting edge.
// Hardware uses disjoint UV bands to share one draw.
function swordGeometry() {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  type Section = [x: number, halfWidth: number, depth: number, offset?: number];
  const ridge = [0, 0.8, 1, 0.8, 0, -0.8, -1, -0.8, 0];
  const bevel = [1, 0.41, 0, -0.41, -1, -0.41, 0, 0.41, 1];
  const loft = (sections: Section[], band: number, across = 0) => {
    const start = xyz.length / 3;
    const sides = band === 0 ? 8 : 12;
    sections.forEach(([x, w, h, offset = 0], row) => {
      for (let i = 0; i <= sides; i++) {
        const a = (2 * Math.PI * i) / sides;
        const y = band === 0 ? ridge[i] : Math.sin(a);
        const z = band === 0 ? bevel[i] : Math.cos(a);
        const lateral = y * w + offset;
        xyz.push(across ? lateral : x, across ? across * x : lateral, z * h);
        uv.push(x, band + (band === 0 ? Math.abs(y) : 0.49 + 0.46 * y));
        if (i && row) {
          const v = start + row * (sides + 1) + i;
          indices.push(
            v - sides - 2,
            v - 1,
            v,
            v - sides - 2,
            v,
            v - sides - 1,
          );
        }
      }
    });
  };
  loft(
    [
      [0, 0.099, 0.038],
      [0.18, 0.109, 0.046],
      [0.31, 0.083, 0.038],
      [1.22, 0.074, 0.031],
      [1.88, 0.055, 0.024],
      [2.19, 0, 0],
    ],
    0,
  );
  loft(
    [
      [-0.535, 0, 0],
      [-0.479, 0.044, 0.042],
      [-0.427, 0.023, 0.023],
      [-0.398, 0.019, 0.019],
      [-0.31, 0.017, 0.017],
      [-0.245, 0.02, 0.02],
      [-0.15, 0.02, 0.02],
      [-0.106, 0.042, 0.042],
      [0.008, 0.05, 0.05],
    ],
    2,
  );
  for (const side of [-1, 1]) {
    loft(
      [
        [0, 0.081, 0.072],
        [0.12, 0.064, 0.052, -0.01],
        [0.197, 0.039, 0.04, 0.026],
        [0.3, 0.02, 0.018, 0.12],
        [0.335, 0, 0, 0.192],
      ],
      4,
      side,
    );
    loft(
      [
        [0.07, 0.06, 0.058],
        [0.15, 0.038, 0.042, 0.109],
        [0.21, 0, 0, 0.268],
      ],
      4,
      side,
    );
  }
  loft(
    [
      [-0.119, 0, 0],
      [-0.077, 0.105, 0.078],
      [0.042, 0.147, 0.088],
      [0.147, 0.082, 0.064],
      [0.295, 0, 0],
    ],
    4,
  );
  loft(
    [
      [-0.08, 0, 0.084],
      [0.038, 0.076, 0.119],
      [0.185, 0, 0.07],
    ],
    6,
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

// A single local clock drives the strike and all emission. During hit
// stop every layer samples the same pose, including the trailing edge.
const combat = /* glsl */ `
 uniform float elapsed;
 uniform vec3 impact, grip, axis, bevel;
 const float floorY=-1.08;
 const vec3 ice=vec3(.006,.51,2.24);
 const vec3 white=vec3(1.75,1.82,2.);
 float age(){return elapsed;}
 float power(float a){return step(0.,a)*exp(-max(0.,a)*8.)*(1.-smoothstep(.32,.56,a));}
 vec3 colorFor(float side){return mix(ice,tint*vec3(1.94,1.13,.57),side);}
`;
const duration = 1.95;
const hit = 0.42;
const scale = 0.65;
const tipLength = (2.19 + 0.24) * scale;

export async function createDemo(host: Host) {
  const striker = createStriker(await loadQuinn());
  const fx = sequence(host, {
    duration,
    frame: [5.44, 2.72, 1.4],
    floor: -1.08,
    view: [0.135, 0.142, 1],
    extent: 2.98,
    fields: ["spread", "reach", "pauseTime", "ringSize"],
  });
  // Sample the live hand and blade transforms independently of frame rate.
  // The contact sample is at index 16. No history buffer to flush on seeks.
  const handles: T.Vector3[] = [],
    tips: T.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    striker.update((i - 16) / 120);
    handles.push(striker.palm.clone());
    tips.push(striker.palm.clone().addScaledVector(striker.blade, tipLength));
  }
  const sword = fx.layer(
    swordGeometry(),
    `
   vec3 side=bevel;
   pos=grip+axis*((pos.x+.24)*${scale})+.81*(side*pos.y+cross(axis,side)*pos.z);
 `,
    `
   float a=age();
   float x=st.x,y=st.y;
   vec3 glow=colorFor(1.);
   vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
   vec3 eye=normalize(cameraPosition-point3);
   vec3 env=reflect(-eye,n);
   float sky=smoothstep(-.67,.86,env.y);
   float stripLight=bell(env.x+.48*env.y-.15,.18)+.54*bell(env.x-.55*env.z+.28,.071);
   float light=.059+sky*.38+stripLight*.72;

   float shine=bell(x-2.12,.19+.7*max(0.,a))*power(a);
   float progress=smoothstep(-.235,.008,a);
   float sweep=bell(x-(-.18+2.44*progress),.158)*bell(a+.106,.129);
   float shock=bell(x-2.17+16.*a,.256)*power(a);
   float charge=bell(a+.116,.086);
   vec3 steel=vec3(.89,.77,.58);
   vec3 trim=vec3(1.,.55,.138);
   if(y<1.1){
     float ridge=bell(y,.082);
     float edge=smoothstep(.77,.84,y);
     float groove=smoothstep(.095,.17,y)*(1.-smoothstep(.44,.55,y));
     float inlay=bell(y-.35,.054)*smoothstep(.15,.4,x)*(1.-smoothstep(1.81,1.97,x));
     float mark=bell(abs(fract((x-.06)*6.)-.5)+.46*abs(y-.35)-.19,.037);
     vec3 polished=steel*light*(.32+.67*y);
     col=mix(polished,vec3(.01,.016,.034),.87*groove);
     col+=glow*(.47*inlay+.31*mark*groove+.15*ridge);
     col+=edge*(steel*.39+glow*(.34+.21*light))+.35*ridge*steel;
     col+=glow*(.07+.55*edge)*bell(a,.157)+white*(shine+.41*shock+1.15*sweep);
     col+=glow*charge*(.62*ridge+.78*inlay+.34*edge);
   }else if(y<3.1){
     float band=fract(24.*x+.36*y);
     float wire=bell(band-.54,.085);
     float cap=step(x,-.417)+step(-.145,x);
     col=mix(vec3(.032,.029,.055)*(.44+light)+trim*.31*wire,trim*light,cap);
     col+=glow*(bell(x+.474,.012)+bell(x+.412,.007)+bell(x+.166,.007));
   }else if(y<5.1){
     col=trim*(.038+.62*light*light)+glow*.041;
     col+=glow*(bell(x-.139,.009)+.34*bell(x-.078,.008));
   }else{
     col=glow*(.12+light*light*1.56+charge+shock)+white*bell(y-6.48,.076);
   }
   col+=glow*(.081+.16*power(a))*pow(1.-sat(dot(n,eye)),2.);
 `,
    "solid",
    1,
    combat,
  );

  const uniforms = sword.material.uniforms;
  uniforms.grip = { value: striker.palm };
  uniforms.axis = { value: striker.blade };
  uniforms.bevel = { value: striker.edge };
  uniforms.impact = { value: tips[16] };
  uniforms.elapsed = { value: 0 };
  uniforms.handles = { value: handles };
  uniforms.tips = { value: tips };
  // The near face of the passive target touches the tip before any recoil.
  const target =
    combat +
    /* glsl */ `
 float recoilX(float a) {
   return (.54*(1.-exp(-11.*max(0.,a)))+.09*smoothstep(.28,.55,a))*(1.-smoothstep(.7,1.3,a));
 }
 vec3 base(float a){
   float hop=5.2*max(0.,a*(.34-a))+2.55*max(0.,(a-.34)*(.51-a));
   return vec3(impact.x+.315+recoilX(a),floorY+.315+hop,impact.z);
 }
 `;
  fx.layer(
    previewCapsule(.315,1.21).translate(0, 0.605, 0),
    `
   float a=max(0.,age());
   seed=normal;
   float tilt=.54*(1.-exp(-35.*a))*(1.-smoothstep(.16,.43,a))-.11*bell(a-.49,.081)+.045*bell(a-.657,.085);
   seed.xy=spin(-tilt)*seed.xy;
   st=pos.xy;
   pos.xy=spin(-tilt)*pos.xy;
   pos+=base(a);
 `,
    `
   vec3 n=normalize(seed);
   vec3 eye=normalize(cameraPosition-point3);
   float key=sat(dot(n,normalize(vec3(-.41,.8,.55))));
   float rim=pow(1.-sat(dot(n,eye)),3.);
   vec3 env=reflect(-eye,n);
   col=vec3(.54,.023,.049)*(.21+.9*key+.29*n.y)+vec3(.25,.17,.26)*rim;
   col+=vec3(.43,.35,.36)*bell(env.x+.34*env.z,.16)*smoothstep(-.3,1.,env.y);
   col+=vec3(.048,.1,.23)*bell(env.x-.89,.08);
   col=markTarget(col,st.y/1.21);
   float cut=st.y+.45*st.x-(impact.y-floorY-.315-.45*.315);
   float heat=step(0.,age())*(1.-smoothstep(.035,.43,age()));
   col+=(tint*(.133+1.1*bell(cut,.098))+white*bell(cut,.024))*heat;
   float trace=step(0.,age())*(1.-smoothstep(.2,.76,age()));
   float fissure=abs(cut+.006*sin(st.y*93.));
   col*=1.-.42*trace*bell(fissure,.016);
   col+=tint*(.18*bell(length(point3-impact),.69)*bell(age(),.093)
     +.63*trace*bell(fissure-.016,.009)*exp(-age()*3.));
 `,
    "solid",
    1,
    target + `
    #ifndef IS_VERTEX
    ${targetMarkings}
    #endif
    `,
  );
  // Sweep a curved, broken sheet of light from hilt to tip. The outer edge
  // lingers after the hand has slowed and breaks into thin filaments.
  const wake =
    combat +
    /* glsl */ `
 #ifdef IS_VERTEX
 uniform vec3 handles[41], tips[41];
 vec3 cubic(vec3 b,vec3 c,vec3 d,vec3 e,float t){
   return c+.5*t*(d-b+t*(2.*b-5.*c+4.*d-e+t*(3.*(c-d)+e-b)));
 }
 vec3 trailPoint(float time,float radius){
   float k=clamp(16.+time*120.,0.,40.);
   int i=min(39,int(k));
   float t=k-float(i);
   vec3 from=mix(handles[i],handles[i+1],t);
   vec3 b=tips[max(i-1,0)],c=tips[i],d=tips[i+1],e=tips[min(i+2,40)];
   // The blade decelerates abruptly at sample 16. Do not average the
   // incoming and outgoing velocities across the hit.
   if(i==15)e=b+3.*(d-c);
   if(i==16)b=e+3.*(c-d);
   return mix(from,cubic(b,c,d,e,t),radius);
 }
 vec3 sweep(float h,float radius){
   float head=clamp(age(),-.122,.2);
   float tail=-.122+.173*smoothstep(.06,.47,age());
   // Concentrate vertices around contact without advancing either endpoint.
   float anchor=clamp(0.,tail,head);
   float dt=mix(head,tail,h)-anchor;
   float span=dt<0.?anchor-tail:head-anchor;
   float time=anchor+dt*(.49+.51*abs(dt)/max(.00001,span));
   vec3 path=trailPoint(time,radius);
   // Pin the leading edge to the live blade between samples and on recovery.
   if(h<.21){
     vec3 live=grip+axis*(${tipLength}*radius);
     path+=(1.-smoothstep(.0,.21,h))*(live-trailPoint(head,radius));
   }
   return path;
 }
 #endif
 `;
  fx.strip(
    1,
    172,
    `
   float h=uv.x;
   float w=uv.y;
   float taper=1.-smoothstep(.55,1.,h);
   pos=sweep(h,1.-(.82-.82*w)*taper);
 `,
    `
   float h=st.x,v=st.y;
   float f=fbm(vec2(6.*h-1.2*age(),14.*v+3.8*h));
   float jet=fbm(vec2(4.*h,51.*v+3.*h+f*1.9));
   float ridge=bell(v-.931-.028*f,.029);
   float edge=bell(v-.991,.009);
   float gate=smoothstep(-.12,-.046,age())*(1.-smoothstep(.112,.39,age()));
   float flame=smoothstep(.57,.73,.43*f+.19*jet+.54*v-.135*h);
   vec3 gold=tint*vec3(2.6,1.09,.33);
   col=gold*(.71+.57*v)+white*(1.85*ridge+.76*edge+.36*jet*jet)+ice*.47*bell(v-.49,.16);
   opacity=gate*(1.-smoothstep(.54,1.,h))*(flame*(.21+.56*jet)+.78*ridge+edge+.127*v*v);
 `,
    "glow",
    5,
    wake,
  );
  fx.strip(
    13,
    135,
    `
   float h=uv.x;
   float edge=.54+.55*sqrt(seed.x)+.08*seed.z;
   float width=(uv.y-.5)*(.004+.018*sq(seed.y))*sin(h*3.14159);
   pos=sweep(h,edge+width-.11*sq(h));
   pos.z+=.09*(seed.y-.5);
 `,
    `
   col=mix(tint*vec3(2.,1.,.44),ice,step(.74,seed.y))+.216;
   opacity=smoothstep(-.13,-.043,age())*(1.-smoothstep(.17,.395,age()))*(1.-st.x)*smoothstep(.21,.52,grain2(vec2(st.x*9.,id)));
 `,
    "glow",
    1,
    wake,
  );

  // Gold flecks torn free of the leading edge. Each leaves along the local
  // tangent, so its momentum still reads when the blade is held on impact.
  fx.strip(
    156,
    5,
    `
   float release=-.094+.103*seed.x;
   float dt=max(0.,age()-release);
   float u=sat(dt/(.17+.24*seed.y));
   float k=16.+release*120.;
   int i=int(k);
   vec3 point=mix(tips[i],tips[i+1],fract(k));
   vec3 impulse=normalize(tips[i+1]-tips[i])*(.48+.71*seed.y);
   impulse+=vec3(.24,seed.z-.5,seed.y-.5)*1.13;
   float tail=.019+.072*sq(seed.z);
   float s=max(.0,dt-tail*(1.-uv.x));
   pos=point+impulse*(1.-exp(-s*4.8));
   pos.y-=2.7*s*s;
   pos+=normalize(cross(impulse,vec3(0.,0.,1.)))*(uv.y-.5)*(.004+.023*sq(seed.y))*sin(3.14159*uv.x);
   seed.x=smoothstep(0.,.21,u)*(1.-smoothstep(.23,1.,u));
 `,
    `
   col=mix(tint*vec3(2.,1.,.4),ice,step(.86,seed.z))+.49*st.x;
   opacity=seed.x*st.x;
 `,
    "glow",
    1,
    wake,
  );
  // A narrow travelling slash along the hit direction, visible beyond the target.
  fx.strip(
    5,
    36,
    `
    float a=max(0.,age());
    float x=uv.x;
    float f=1.-exp(-21.*a);
    float along=mix(-.74+.48*f, .31+2.01*f,x);
    float width=id<.5?.235:.024;
    pos=impact+vec3(along,-.415*along+.25*along*(seed.x-.5)*step(.5,id),.12+.37*f);
    pos.y+=width*(uv.y-.5)*sin(x*3.14159);
 `,
    `
    float v=st.y-.5;
    col=white*bell(v,.087)+tint*1.85;
    opacity=step(.0,age())*(1.-smoothstep(.061,.281,age()))*bell(v,.26)*sin(3.14159*st.x);
 `,
    "glow",
    1,
    combat,
  );
  // Push from the rear toe, scuff on the lead step and skid on the capsule landing.
  fx.strip(
    70,
    9,
    `
    bool land=id>22. && id<46.;
    bool plant=id>=46.;
    float dt=age()+(land?-.34:(plant?.035:.135))-seed.y*(plant?.021:.064);
    float u=sat(dt/((plant?.116:.188)+.142*seed.x));
    vec3 origin=land?base(.34):(plant?vec3(-.72,0.,-.18):vec3(-1.88,0.,.22));
    float d=(.11+1.14*seed.z)*(1.-sq(1.-u))*(plant?.46:1.);
    vec2 dir=plant?polar(tau*seed.y):normalize(vec2(land?1.:-1.,seed.x-.5));
    pos=vec3(origin.x,floorY+.018,origin.z);
    pos.xz+=dir*d*(.56+uv.x*.44);
    pos.y+=(.004+.014*seed.y)*(uv.y-.5)*sin(uv.x*3.14159)+(plant?.31:.67)*seed.z*u*(1.-u);
    seed.x=sin(u*3.14159);
 `,
    `
   col=mix(ice,tint*2.,step(22.5,id))+.23;
   opacity=.57*seed.x*st.x;
 `,
    "glow",
    1,
    target,
  );
  // A broken, oblique pressure front and a finer counter-ring.
  fx.strip(
    2,
    210,
    `
    float a=max(.0,age()-.019*id);
    float theta=tau*uv.x+id*1.39;
    float u=1.-exp(-a*7.);
    float width=(.186-.054*id)*(1.-u*.46);
    float scallop=grain2(polar(theta)*6.8+id*13.)-.5;
    float radius=ringSize*((1.67-.046*id+.09*scallop)*u+width*(uv.y-.5));
    pos=vec3(polar(theta)*radius,0.);
    pos.yz=spin(.84+.071*id)*pos.yz;
    pos.xy=spin(.68-.033*id)*pos.xy;
    pos+=impact;
  `,
    `
    if(point3.y<floorY)discard;
    vec2 dir=polar(tau*st.x+id*1.39);
    float f=fbm(dir*(5.+id)+id*23.);
    float thin=bell(st.y-.68,.078);
    col=mix(tint*2.2,ice,smoothstep(-.42,.49,dir.x))+.55*white*thin;
    opacity=(thin+.39*bell(st.y-.61,.31))*smoothstep(.354+.063*id,.65+.069*id,f)
      *smoothstep(.005,.093,age())*(1.-smoothstep(.14,.44,age()));
  `,
    "glow",
    1,
    combat,
  );
  // Fragments of the wave peel off at different rates. Freeze the
  // angular seed over the whole stroke to keep both arcs continuous.
  fx.strip(
    62,
    14,
    `
    float a=max(0.,age()-.063*seed.z);
    float u=1.-exp(-a*7.4);
    float theta=seed.x*tau+(.035+.27*sq(seed.y))*(uv.x+u);
    float width=(uv.y-.5)*(.007+.027*sq(seed.z))*sin(3.14159*uv.x);
    float r=ringSize*(u*(1.39+.52*seed.z)+width);
    pos=vec3(polar(theta)*r,.18*u*(seed.y-.5));
    pos.yz=spin(.84)*pos.yz;
    pos.xy=spin(.68)*pos.xy;
    seed.x=cos(theta);
    pos+=impact;
  `,
    `
    if(point3.y<floorY)discard;
    col=mix(tint*2.,ice,smoothstep(-.37,.5,seed.x))+.31;
    opacity=.72*smoothstep(.063,.154,age())*(1.-smoothstep(.17,.414,age()));
  `,
    "glow",
    1,
    combat,
  );
  // A compact flare stays locked to the blade tip through hit stop.
  fx.flare(
    `
    radius=vec2(1.31,.96);
    pos.z=.264;
    pos+=impact;
  `,
    `
    float a=age();
    float hot=power(a);
    vec2 d=spin(.45)*q;
    float star=bell(d.y,.007)*bell(d.x,.77)+bell(d.x,.008)*bell(d.y,.46);
    col=(tint*2.+vec3(.56,.33,.16))*bell(r,.246)
      +vec3(2.02,1.72,1.44)*(star+1.59*bell(r,.066)+glint(d*1.47));
    opacity=(hot+.22*smoothstep(.0,.051,a))*(1.-smoothstep(.153,.326,a));
  `,
    1,
    combat,
  );
  // Taper the cross rays to needle points at the outer edge.
  fx.strip(
    22,
    12,
    `
    float a=max(.0,age());
    float angle=id*2.39996-.43+(seed.x-.5)*.16;
    float x=uv.x;
    float lengthNow=(.33+sq(seed.y)*1.26)*(1.+min(.21,a)*2.14);
    float w=(.025+.128*sq(seed.x))*sq(1.-x)*smoothstep(.018,.23,x);
    pos=vec3(spin(angle)*vec2(x*lengthNow,(uv.y-.5)*w),.12+.43*x*seed.z);
    pos+=impact;
  `,
    `
    col=mix(tint*2.,ice,step(.76,fract(id*.618)))+.73*white;
    if(point3.y<floorY)discard;
    opacity=1.68*power(age())*(1.-st.x)*bell(st.y-.5,.37)*(1.-smoothstep(.09,.28,age()));
  `,
    "glow",
    1,
    combat,
  );
  // Time of first floor contact is solved once per trajectory. Sample
  // both ends of a streak on that same path so it folds over the bounce.
  const spray =
    combat +
    /* glsl */ `
    #ifdef IS_VERTEX
    float birth(){return .102*sq(seed.z)+.032*seed.y;}
    vec3 speed(){
      float fan=step(.76,fract(id*.618));
      float angle=fan*3.14159-.49+spread*(seed.x-.5)*1.89;
      float magnitude=(.32+1.68*seed.y)*reach;
      return vec3(polar(angle)*vec2(1.,1.97),.74*(seed.z-.5))*magnitude;
    }
    float touchdown(vec3 v){
      return (v.y+sqrt(v.y*v.y-19.6*(floorY-impact.y)))/9.8;
    }
    vec3 fly(vec3 v,float time){
      float t0=touchdown(v);
      vec3 c=v*(1.-exp(-4.9*time));
      float h=time-t0;
      c.y=h<.0?(v.y-4.9*time)*time:floorY-impact.y+max(.0,h*((9.8*t0-v.y)*(.12+.18*seed.y)-4.9*h));
      return c;
    }
    #endif
  `;
  fx.strip(
    273,
    8,
    `
    float dt=age()-birth();
    vec3 v=speed();
    float landing=touchdown(v);
    float life=min(1.17,landing+.173+.18*seed.z);
    float size=pow(hash(vec2(id,26.)),3.);
    float travel=max(0.,dt-(1.-uv.x)*(.022+.115*size)*(.92-.51*smoothstep(.12,.36,dt)));
    vec3 head=fly(v,travel);
    vec3 tangent=fly(v,travel+.003)-head;
    vec3 side=cross(tangent,cameraPosition-impact-head);
    side/=max(.000001,length(side));
    float width=(.004+.021*size)*(.35+.65*sqrt(sat(1.-sq(uv.x*2.-1.))));
    pos=head+side*(uv.y-.5)*width;
    seed.x=smoothstep(0.,.021,dt)*(1.-smoothstep(.48*life,life,dt));
    seed.y=smoothstep(landing-.042,landing+.039,dt);
    pos+=impact;
  `,
    `
    float v=abs(2.*st.y-1.);
    float tail=smoothstep(.0,.93,st.x);
    vec3 color=mix(tint*vec3(1.59,.72,.16),ice,step(.78,seed.z));
    col=color*(1.34+tail)+vec3(1.12,.74,.38)*tail*(1.-.69*seed.y);
    opacity=seed.x*(.13+.87*tail)*(1.-smoothstep(.42,1.,v))*(1.-smoothstep(1.26,1.66,point3.y));
  `,
    "glow",
    1,
    spray,
  );

  fx.flare(
    `
    float dt=age()-birth();
    vec3 v=speed();
    float landing=touchdown(v);
    float life=min(1.16,landing+.173+.18*seed.z);
    pos=fly(v,max(.0,dt));
    float size=.007+.021*sq(hash(vec2(id,26.)));
    radius=vec2(size)*smoothstep(.0,.024,dt)*(1.-smoothstep(.45*life,life,dt));
    pos+=impact;
  `,
    `
    col=mix(tint*2.,ice,step(.78,seed.z))+.56;
    opacity=bell(r,.51)*(1.-smoothstep(1.26,1.66,point3.y));
  `,
    273,
    spray,
  );

  // The fast ejecta clear the core ahead of the slower falling shower.
  fx.strip(
    87,
    7,
    `
    float u=sat((age()-.07*seed.z)/(.224+.18*seed.y));
    float theta=3.14159*step(.76,fract(id*.618))-.27+spread*(seed.x-.5)*2.3;
    float d=(.77+1.84*seed.z)*reach*(1.-pow(1.-u,3.));
    float x=uv.x;
    float w=(.012+.038*sq(seed.y))*(1.-u)*sin(3.14159*x);
    pos=vec3(spin(theta)*vec2(d*mix(.11+.59*seed.z,1.,x),w*(uv.y-.5)),d*(seed.y-.5)*.89);
    pos.y*=.73;
    seed.x=smoothstep(.0,.067,u)*(1.-smoothstep(.23,1.,u));
    pos+=impact;
  `,
    `
    if(point3.y<floorY)discard;
    col=mix(tint*2.,ice,step(.81,seed.z))+white*pow(st.x,3.);
    opacity=seed.x*st.x*(1.-smoothstep(1.26,1.68,abs(point3.y)));
  `,
    "glow",
    1,
    combat,
  );

  // A wider layer of fine sparks retains heat after the large streaks
  // have burned away. They flow away from the strike in loose groups.
  fx.flare(
    `
    float a=max(0.,age()-.084*seed.z);
    float u=sat(a/(.34+.46*seed.y));
    float theta=3.14159*step(.76,fract(id*.618))-.27+spread*(seed.x-.5)*2.43;
    float d=(.24+1.84*seed.z)*reach*(1.-exp(-5.5*a));
    vec2 xy=polar(theta)*d;
    xy.y+=.6*a-2.74*sq(a);
    pos=vec3(xy,d*(seed.y-.5)*1.34);
    float size=(.003+.013*sq(hash(vec2(id,211.))))*sin(3.14159*u);
    radius=vec2(1.,1.46)*size;
    pos+=impact;
  `,
    `
    if(point3.y<floorY)discard;
    col=colorFor(step(.73,seed.y))+.47;
    opacity=bell(r,.65)*(1.-smoothstep(1.26,1.66,point3.y));
  `,
    516,
    combat,
  );
  // Diffuse light in the wake separates the bright cuts from the stage.
  fx.flare(
    `
    float a=max(.0,age());
    float u=sat(a/(.31+.26*seed.x));
    float theta=3.14159*step(.76,fract(id*.618))-.26+(seed.z-.5)*spread*1.61;
    pos=vec3(polar(theta)*(.12+seed.y*1.48*reach)*(1.-sq(1.-u)),(seed.x-.54)*.84);
    pos.y+=.19*u;
    radius=vec2(.28+.29*seed.y,.345)*sin(3.14159*u);
    seed.x=u;
    pos+=impact;
  `,
    `
    float f=fbm(q*2.9+id+age()*vec2(1.7,.91));
    col=colorFor(step(.76,fract(id*.618)));
    opacity=.092*bell(r,.54)*smoothstep(.15,.79,f)*(1.-smoothstep(.42,.94,seed.x));
  `,
    59,
    combat,
  );

  // Fleeting flecks of light on the ground share the first bounce time.
  fx.disk(
    `
    vec3 v=speed();
    float t0=touchdown(v);
    float u=sat((age()-birth()-t0)/.155);
    pos*=vec3(.106,1.,.067)*sin(3.14159*u);
    pos+=fly(v,t0);
    pos.y=floorY+.008-impact.y;
    seed.x=u;
    pos+=impact;
  `,
    `
    col=mix(tint*1.6,ice,step(.78,seed.z));
    opacity=bell(r,.47)*.63*(1.-seed.x);
  `,
    148,
    "glow",
    spray,
  );

  fx.disk(
    `
   pos*=vec3(1.72,1.,.76);
   pos+=vec3(impact.x,floorY+.007,impact.z);
 `,
    `
   col=tint*2.;
   opacity=bell(r,.49)*(1.-smoothstep(.52,.99,r))*(.21*power(age())+.11*bell(age()-.18,.15));
 `,
    1,
    "glow",
    combat,
  );
  fx.disk(
    `
   vec3 center=base(age());
   pos*=vec3(.56,1.,.39);
   pos+=vec3(center.x,floorY+.006,center.z);
 `,
    `
   col=vec3(.004,.005,.014);
   opacity=bell(r,.62)*.85;
 `,
    1,
    "glass",
    target,
  );
  host.scene.add(striker.pivot);
  const effect = fx.finish();
  return {
    ...effect,
    set(values: Parameters<typeof effect.set>[0]) {
      effect.set(values);
      striker.tint.copy(uniforms.tint.value);
    },
    update(seconds: number) {
      const t = (seconds % duration) - hit;
      const age = Math.min(0, t) + Math.max(0, t - uniforms.pauseTime.value);
      uniforms.elapsed.value = age;
      striker.update(age);
      effect.update(seconds);
    },
    dispose() {
      striker.dispose();
      effect.dispose();
    },
  };
}
