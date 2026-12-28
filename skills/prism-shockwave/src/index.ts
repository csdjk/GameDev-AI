import * as T from "three";
import {
  cells,
  sequence,
  type Host,
} from "../../../website/rendering/elemental";
import { timing, strike } from "./timing";
import { fracture } from "./fracture";
import { driftingMotes } from "./motes";

type Layers = ReturnType<typeof sequence>;

// x is measured along the firing axis from the white seed. Delay the light
// at each cross section so the cube doesn't react before the front arrives.
const beam = /* glsl */ `
 ${timing}
 uniform vec3 hotTint;
 const vec3 origin=vec3(-2.65,1.32,0.);
 // The envelope outlives its moving front. Peak FWHM is 20–28 ms
 // across a 106 ms flight, otherwise the whole beam swells in unison.
 float front(float i){return launch(i)-(i<.5?.058:0.);}
 float surge(float age){
   return bell(age-front(0.),.012)+bell(age-front(1.),.015)+bell(age-front(2.),.017);
 }
 float powerAt(float age){
   return .32+.21*smoothstep(front(0.),front(0.)+.086,age)
     +.26*smoothstep(front(1.),front(1.)+.09,age)+.21*smoothstep(front(2.),front(2.)+.11,age);
 }
 float charged(float x){
   return smoothstep(-.014,.043,p-launch(1.)-flight*x)*smoothstep(.32,4.7,x);
 }
 float impactForce(){
   float age=p-flight*contact;
   return .63*bell(age-shot-.019,.05)+.72*bell(age-front(0.)-.034,.075)
     +bell(age-front(1.)-.014,.081)+1.42*bell(p-5.98,.087);
 }
 float recoilLight(float time){
   return pulse(time-.008,time+.009,time+.032,time+.126);
 }
 float blast(){
   return .65*recoilLight(shot)+.85*recoilLight(launch(0.))
    +recoilLight(launch(1.))+1.2*recoilLight(launch(2.));
 }
 float squeeze(){
   return .47*pulse(1.76,1.983,2.061,2.107)+.24*pulse(3.57,3.69,3.73,3.77)
     +.27*pulse(5.59,5.694,5.725,5.772);
 }
 vec3 spectrum(float heat){
   vec3 halfTone=mix(tint,hotTint,.44)+vec3(.16,.012,.18);
   return mix(mix(tint,halfTone,smoothstep(.0,.57,heat)),hotTint,smoothstep(.43,1.,heat));
 }
 // All geometry, including the small high-speed tracers, shares the
 // contact plane. Only an open path lets a new tip run beyond the face.
 float shove(){
   float a=p-faceX*flight;
   return .037*bell(a-shot-.036,.052)+.055*bell(a-front(0.)-.046,.068)
     +.078*bell(a-front(1.)-.052,.08)+.103*bell(p-5.983,.079);
 }
 float wall(){return faceX+shove();}
 float limitX(){return wall()+max(0.,p-releaseTime)/flight;}
 float ignite(float x){
   float age=p-flight*x;
   float end=1.-smoothstep(cutoff-.014,cutoff+.074,p-.011*x);
   float arrive=smoothstep(-.006,.009,age-shot);
   float faceFade=smoothstep(.0,.16,wall()-x);
   return arrive*end*mix(faceFade,1.,transmitted(x));
 }
 float bearing(float x){
   return smoothstep(-.94,0.,x-wall())*(1.-transmitted(x));
 }
 // The studio floor is at local y=0. Dissolve luminous sheets as they
 // approach it, before the depth buffer can slice a line through a flare.
 float groundFade(){return smoothstep(0.,.48,point3.y);}
 float coreSize(){
   return orbRadius*(.105*smoothstep(.52,.87,p)+.99*powerAt(p)*smoothstep(shot-.01,shot+.076,p)
     +.23*blast())*(1.-squeeze())*(1.-smoothstep(cutoff-.016,cutoff+.018,p));
 }
 vec3 axis(float x){
   float swing=smoothstep(0.,1.,x)*(1.-.95*bearing(x));
   vec2 d=polar(2.1*x-p*14.)+.54*polar(p*12.-3.7*x);
   return origin+vec3(x,.03*swing*d);
 }
 float widthAt(float x){
   float age=p-flight*x;
   float envelope=powerAt(age)+.71*surge(age)+.28*bell(x,.91);
   float width=beamRadius*envelope*(1.+.105*sin(3.3*x-p*21.))*(1.-.78*squeeze()*exp(-x*.49));
   return mix(width,min(width,.107),bearing(x));
 }
 #ifdef IS_VERTEX
 vec3 eyePosition(){return inverse(modelViewMatrix)[3].xyz;}
 // A strip facing the lens while still winding around a 3D centerline.
 vec3 transverse(vec3 center){
   vec2 v=eyePosition().yz-center.yz;
   return vec3(0.,normalize(vec2(v.y,-v.x)+vec2(.00001,0.)));
 }
 #endif
`;

function emitter(fx: Layers) {
  const seed = fx.layer(
    new T.SphereGeometry(0.167, 32, 20),
    "pos=origin+pos*(1.-smoothstep(.12,.41,coreSize()));",
    `
    float rim=1.-abs(normalize(faceN).z);
    col=mix(vec3(.91,.97,1.12),vec3(.31,.49,.91),rim);
    col+=tint*1.3*coreSize()+vec3(1.6)*surge(p);
    `,
    "solid",
    1,
    beam,
  );
  seed.material.uniforms.hotTint = { value: new T.Color() };

  // Use the distance from a camera ray to the core. The mesh is only a
  // conservative bound. Neither its silhouette nor its UV seam emits light.
  const shell = fx.layer(
    new T.SphereGeometry(1, 40, 28),
    `
    float size=coreSize();
    pos=origin+size*(position*1.62+vec3(.12,0.,0.));
    eye=(eyePosition()-origin)/max(.001,size);
    center=position*1.62+vec3(.12,0.,0.);
    strength=smoothstep(.045,.28,size);
    `,
    `
    vec3 dir=normalize(center-eye);
    vec3 d=center-dir*dot(center,dir);
    float r=length(d);
    if(r>1.47)discard;
    // Domain warp the density, not the boundary of a solid sphere.
    vec3 q=d-dir*(.49*sqrt(max(0.,1.-sq(r/1.47))));
    q.yz=spin(1.07*q.x-1.48*p)*q.yz;
    vec2 flow=vec2(q.x*1.84-.91*p+.8*q.z,2.17*q.y-.93*q.z);
    float mist=fbm(flow+1.49*fbm(flow*1.57+.27*p));
    float detail=fbm(flow*3.43+vec2(mist*3.4,mist*2.91-.86*p));
    float density=r+.34*(mist-.49)+.19*(detail-.48);
    float cloud=1.-smoothstep(.49,1.26,density);
    float filaments=bell(detail+.38*mist-.65,.049);
    float fringe=bell(density-.85,.169)*(.28+.72*filaments);
    float core=bell(r,.33);
    float stream=bell(length(d.yz),.39)*smoothstep(.0,.37,d.x);
    col=tint*(.27+1.16*mist+1.3*fringe)
      +vec3(.24,.65,1.)*(.15*detail+.55*fringe+.94*core+.32*stream)
      +vec3(.41,.6,.8)*sq(core);
    opacity=strength*cloud*(.49+.33*detail+.18*filaments);
    `,
    "glass",
    1,
    beam + "varying vec3 eye,center; varying float strength;",
  );
  shell.material.side = T.FrontSide;

  fx.flare(
    `
    pos=origin+vec3(.07,0.,0.);
    radius=vec2(.48+coreSize()*1.93+surge(p)*.37);
    `,
    `
    float f=blast();
    float charge=pulse(.42,.95,cutoff-.015,cutoff+.022);
    float mist=fbm(q*4.1+polar(p*1.43)*.63+fbm(q*7.-p));
    float jet=bell(r,.082)+.044*glint(spin(.7)*q);
    col=tint*((.14+1.63*mist)*bell(r,.51)+.36*f)
      +vec3(.81,.95,1.)*(jet*2.71+bell(r,.19)*.38);
    opacity=(.04+charge*(.54+.14*f)*(1.-squeeze()))*groundFade();
    `,
    1,
    beam,
  );

  // Sweep wisps around the shoulders of the cloud, then draw them into
  // the beam. Fading both ends lets the moving strands disappear in the mist.
  const mantle = fx.strip(
    22,
    80,
    `
    float t=uv.x;
    float size=coreSize();
    float a=tau*seed.y+1.82*t-.79*p+seed.x*.67;
    float ripple=sin(12.*t+seed.z*9.-p*3.5);
    float x=mix(-.91,1.63,t);
    float width=(.64+.35*seed.x)*sin(2.89*pow(t,.72))*(1.-.74*smoothstep(.49,.94,t));
    float r=width+.041*ripple+(.06+.17*seed.z)*(uv.y-.5);
    pos=origin+vec3(x,polar(a)*r)*size;
    `,
    `
    float y=st.y-.5;
    float ridge=bell(y,.098)+.55*bell(y,.29);
    float run=fract(seed.y+.58*p);
    float bright=bell(st.x-run,.23)*sin(run*3.14159);
    col=tint*1.53+vec3(.42,.86,1.)*(.24+bright);
    opacity=ridge*(.067+.42*bright)*pulse(shot,shot+.115,cutoff-.042,cutoff+.008)
      *smoothstep(.0,.27,st.x)*(1.-smoothstep(.72,1.,st.x));
    `,
    "glow",
    1,
    beam,
  );

  // Filaments first spiral inwards. Only a few of the orbits are visible
  // at a time, leaving a dark gap around the point of ignition.
  const winding = fx.strip(
    27,
    54,
    `
    float life=sat((p-.25-.13*seed.x)/.55);
    float age=life*life-.176*(1.-uv.x);
    float a=tau*(seed.y+age*1.25);
    float r=(1.-age)*(1.45+1.53*seed.z)+.14;
    pos=vec3(polar(a)*r,(seed.y-.5)*r*.63);
    pos.xy+=polar(a)*(.018+.032*seed.x)*(uv.y-.5)*sqrt(uv.x);
    pos.yz=spin(1.15+seed.x)*pos.yz;
    pos.xy=spin(-.9+.55*seed.z)*pos.xy;
    pos+=origin;
    pos+=vec3(0.,(uv.y-.5)*.023*uv.x,0.)*mat3(modelViewMatrix);
    st.x*=pulse(.24+.25*seed.x,.33+.25*seed.x,.71+.105*seed.x,.855+.083*seed.x);
    `,
    `
    col=tint*3.+vec3(.28,.57,.91)*sq(st.x);
    opacity=sq(st.x)*bell(st.y-.5,.33);
    `,
    "glow",
    1,
    beam,
  );
  return { hot: seed.material.uniforms.hotTint, winding, shell, mantle };
}

function stream(fx: Layers) {
  const section =
    beam +
    /* glsl */ `
   varying float arcX,energy;
   varying vec3 hue;
  `;
  // The advancing tip and retreating tail share one coordinate across
  // emission, vapor, winding filaments and tight electric branches.
  const axial = /* glsl */ `
    float x=min(uv.x*8.84,limitX());
    float span=widthAt(x);
    float s=uv.y*2.-1.;
    float u=x-p*10.2;
    arcX=x;
    float heat=charged(x);
    hue=spectrum(heat);
    energy=ignite(x)*smoothstep(.04,.21+.68*coreSize(),x)*(1.-smoothstep(7.67,8.84,x));
    energy*=.73+.72*surge(p-flight*x)+.21*powerAt(p-flight*x);
    pos=axis(x);
  `;

  const vapor = fx.strip(
    1,
    184,
    axial +
      /* glsl */ `
    float spread=span*4.24+coreSize()*1.45*exp(-.99*x);
    spread*=1.-.35*bearing(x);
    energy*=1.-.65*bearing(x);
    pos+=transverse(pos)*spread*s;
    `,
    `
    vec2 q=vec2(arcX*.78-p*5.95,st.y*4.8);
    float field=fbm(q+vec2(0.,.72*sin(q.x*1.9)+.56*cos(q.x*3.2)));
    float eddy=fbm(q*vec2(1.13,2.7)+vec2(.48*field,field*3.-p));
    float v=(st.y-.5)*2.+(field-.5)*.29;
    float mist=bell(v,.55)*(.15+.84*sq(eddy));
    float center=bell(v,.164)*(.22+.51*field);
    vec3 haze=mix(hue,vec3(.56,.11,.78),.57*bell(arcX-2.75,2.1)*smoothstep(3.73,3.98,p));
    col=haze*mist*2.45+hue*center*1.08+vec3(.55,.61,1.)*sq(center)*.4;
    opacity=energy*(1.-smoothstep(.62,1.,abs(v)))*groundFade();
    `,
    "glow",
    1,
    section,
  );

  // Separate broad sheets from needle-thin filaments. Ribbons split and
  // rejoin as both phase and distance from the axis drift with the flow.
  const ribbons = fx.strip(
    16,
    182,
    axial +
      /* glsl */ `
    float k=seed.y*13.;
    float curl=sin(u*1.38+k)+.43*sin(2.36*u+seed.z*7.);
    float ang=seed.x*tau+twist*tau*x/contact-(10.6+seed.y)*p+curl*.46;
    float spread=(.22+.88*seed.z)*(.84+.15*curl);
    float fray=grain2(vec2(u*3.7,k));
    vec2 bend=polar(ang)*spread+polar(ang*2.1+u)*(.12+.24*fray);
    pos.yz+=span*bend*(.55+.45*smoothstep(.0,1.9,x));
    float size=mix(.021+.034*fray,.43+.31*fray,step(id,5.));
    pos+=transverse(pos)*span*s*size*(1.+.41*curl);
    energy*=.41+.39*sin(k+u*1.1+.45*curl);
    `,
    `
    float d=abs(st.y*2.-1.);
    float sheet=step(id,5.);
    float thread=bell(d-.74,.109)*sheet;
    float film=(.66+.34*sin(arcX*6.-p*49.+seed.x*13.))*sheet;
    vec3 white=mix(vec3(.31,.49,.71),vec3(.74,.39,.036),charged(arcX));
    col=(hue*1.22+white*.67)*(1.07-.68*sheet)+white*thread*.79;
    opacity=energy*((1.-smoothstep(.52,1.,d))*(1.-.5*film)+thread*.62);
    `,
    "glow",
    1,
    section,
  );

  const arcs = fx.strip(
    5,
    212,
    axial +
      /* glsl */ `
    float a=seed.x*tau+p*4.7-x*twist;
    float zig=grain2(vec2(x*4.5-p*25.,seed.y*19.+p*4.))-.5;
    float zig2=grain2(vec2(x*22.-p*62.,id+p*2.))-.5;
    pos.yz+=span*(polar(a)*(.78+.47*seed.z)+polar(a+1.57)*(.94*zig+.35*zig2));
    pos+=transverse(pos)*(.006+.011*seed.z)*s;
    energy*=smoothstep(.34,.71,grain2(vec2(.65*x-p*3.9,id*11.)));
    `,
    `
    col=hue*2.6+mix(vec3(.59,.89,1.25),vec3(1.3,1.,.31),charged(arcX));
    opacity=energy*bell(st.y-.5,.36);
    `,
    "glow",
    1,
    section,
  );
  // A sparse moving train gives the eye a straight, fast path to track
  // against the slower, winding sheets. Each trail grows behind its head.
  const streaks = fx.strip(
    144,
    9,
    `
    bool jet=id<96.;
    float group=floor(id/24.);
    float now=group<.5?shot:front(group-1.);
    float birth=jet?now+.077*seed.y:shot+seed.z*.28;
    float age=max(0.,p-birth);
    float speed=jet?1./flight:13.+seed.x*16.;
    float head=jet?age*speed:mod(age*speed,10.34);
    float len=jet?1.12+2.31*seed.x:.42+1.37*seed.y;
    float x=clamp(head-len*(1.-uv.x),0.,min(limitX(),9.85));
    float a=tau*seed.z+.26*x+.62*seed.y;
    float scale=beamRadius*powerAt(p-flight*x);
    float d=mix(.53,jet?2.14:4.48,seed.x);
    vec2 radial=polar(a)*d*(.35+.13*x)*scale*(1.-.9*bearing(x));
    pos=origin+vec3(x,radial);
    pos+=transverse(pos)*(uv.y-.5)*(.015+.052*seed.z)*uv.x;
    float heat=charged(x);
    hue=spectrum(heat);
    energy=smoothstep(.13,.52+.62*coreSize(),x)*(1.-smoothstep(8.3,9.85,x))*(jet?2.3:1.31);
    energy*=ignite(x);
    if(jet && age>.316)pos=origin;
    `,
    `
    col=hue*2.34+vec3(.95,.9,1.)*smoothstep(.34,.94,st.x);
    opacity=energy*st.x*bell(st.y-.5,.24)*(1.-smoothstep(.86,1.,st.x));
    `,
    "glow",
    1,
    section,
  );
  return { vapor, ribbons, arcs, streaks };
}

// Every launch produces one torn pressure shell at the source and a train
// of narrower rings. The delay between rings is independent of beam width.
function waves(fx: Layers) {
  const wave =
    beam +
    /* glsl */ `
    varying float intensity,heat;
    varying vec2 radial;
  `;
  const vacuum = fx.strip(
    1,
    1,
    `
    vec2 q=uv*2.-1.;
    float t=p<3.?sat((p-1.674)/.29):sat((p-5.59)/.147);
    float size=waveSize*(p<3.?1.13:1.96)*(1.-.52*t*t);
    pos=origin+vec3(-.37,0.,0.)+vec3(q*size,0.)*mat3(modelViewMatrix);
    `,
    `
    vec2 q=st*2.-1.;
    float r=length(q);
    float mask=pulse(1.66,1.753,1.91,1.977)+pulse(5.59,5.635,5.706,5.739);
    vec2 v=normalize(q+vec2(.0001));
    float cut=r-.664-.36*(fbm(v*3.6+p*4.)-.45)-.105*(grain2(v*17.+p*7.)-.5);
    if(cut>.25)discard;
    float rim=bell(cut,.009);
    float haze=bell(cut-.025,.073);
    col=vec3(.001,.002,.007)+tint*(.64*haze+1.65*rim)+vec3(.35,.73,1.)*rim;
    opacity=mask*(1.-smoothstep(.0,.225,cut))*smoothstep(.19,.39,r)*groundFade();
    `,
    "glass",
    1,
    beam,
  );
  // A fast expanding disk lights the ground for just the attack, keeping
  // the sustained beam clear. The final burst gets a much larger shoulder.
  const dome = fx.flare(
    `
    float age=sat((p-1.95)/.114);
    radius=vec2(waveSize*(.1+3.84*age));
    pos=origin;
    `,
    `
    float age=sat((p-1.95)/.114);
    float lip=.68-r;
    float n=grain2(normalize(q+vec2(.0001))*5.4+age*.34);
    float edge=bell(lip,.012)*smoothstep(.41,.68,n);
    float wall=bell(lip-.047,.064)*(.34+.84*n);
    col=(tint+.19)*wall*1.34+vec3(.62,.91,1.)*edge*3.6;
    opacity=pulse(1.949,1.977,2.005,2.064)*groundFade();
    `,
    1,
    beam,
  );
  const shock = fx.flare(
    `
    float start=id<.5?shot:launch(id-1.);
    float age=p-start;
    float gain=id<.5?.93:id<1.5?1.13:id<2.5?1.43:1.99;
    intensity=smoothstep(-.014,.006,age)*(1.-smoothstep(.031,.138,age));
    float scale=1.-sq(1.-sat((age+.012)/.1));
    radius=vec2(waveSize*gain*(.74+scale*1.82))*intensity;
    pos=origin+vec3(.04,0.,0.);
    `,
    `
    vec2 dir=normalize(q+vec2(.0001));
    float ray=.56+.72*grain2(dir*46.+id*5.)+.51*grain2(dir*116.);
    float fan=ray*(1.-smoothstep(.09,.76,r))*(.29+.63*fbm(q*4.+p*2.));
    float glintV=bell(q.x,.007)*bell(q.y,.57);
    float halo=bell(r-.51,.23);
    col=(tint+vec3(.14,.033,.17))*(1.15*fan+.16*halo)
      +vec3(.68,.5,1.)*(1.36*bell(r,.24)+.85*glintV+1.86*glint(q));
    opacity=intensity*groundFade();
    `,
    4,
    wave,
  );
  const vent = fx.strip(
    100,
    1,
    `
    float age=p-3.455-.138*seed.z;
    float run=sat(age/.155);
    float r=(.41+2.66*seed.y);
    vec3 delta=vec3(-.43-2.18*seed.x,polar(seed.z*tau)*r);
    vec3 tail=origin+vec3(-.48,0.,0.);
    pos=tail+delta*max(0.,run-(1.-uv.x)*(.078+.17*seed.x));
    pos+=transverse(pos)*(uv.y-.5)*(.021+.066*seed.z)*uv.x;
    intensity=smoothstep(0.,.015,age)*(1.-smoothstep(.052,.157,age));
    heat=smoothstep(3.514,3.626,p);
    if(intensity==0.)pos=origin;
    `,
    `
    col=spectrum(heat)*3.1+vec3(1.,.88,.83)*st.x;
    opacity=bell(st.y-.5,.29)*st.x*intensity;
    `,
    "glow",
    1,
    wave,
  );
  const ventRay = fx.flare(
    `
    pos=origin+vec3(-.76,0.,0.);
    radius=vec2(3.42,.34);
    `,
    `
    float heat=smoothstep(3.486,3.59,p);
    col=spectrum(heat)*(.82*bell(q.y,.41)+3.1*bell(q.y,.089))+vec3(1.)*bell(q.y,.051);
    opacity=pulse(3.456,3.48,3.601,3.677)*(1.-smoothstep(-.18,.025,q.x));
    `,
    1,
    beam,
  );
  const train = fx.strip(
    36,
    142,
    `
    float index=mod(id,12.);
    float age=p-front(floor(id/12.))-.015*index;
    float ahead=age/flight;
    float x=clamp(ahead,0.,wall());
    float crush=smoothstep(-.48,.38,ahead-wall());
    float a=tau*uv.x;
    radial=polar(a);
    float n=fbm(radial*4.3+seed.z*11.+age*3.);
    float size=waveSize*(.34+.15*(1.-index/11.)+.11*sin(1.8*index)+.12*smoothstep(.0,.19,age));
    float r=size*(.7+.48*n)*(.43+.64*uv.y)+.038*(uv.y-.5);
    float lip=(n-.5)*.29+.23*(.5-uv.y);
    pos=axis(x)+vec3(min(lip,wall()-x)-crush*(.11+.26*uv.y),radial*r*(1.+.48*crush));
    intensity=smoothstep(0.,.012,age)*(1.-smoothstep(-.27,1.16,ahead-wall()))*(.67+.61*n);
    intensity*=smoothstep(.23,.99,x);
    if(intensity==0.)pos=origin;
    heat=charged(x);
    `,
    `
    float dust=fbm(radial*11.+seed.x*17.-p);
    float s=st.y-.82+.24*(dust-.5);
    float edge=bell(s,.057);
    col=spectrum(heat)*(1.75+.5*edge)+vec3(.68,.76,1.)*(edge+.28);
    opacity=intensity*(edge+.23*bell(s+.24,.34))*smoothstep(.14,.59,dust);
    `,
    "glow",
    1,
    wave,
  );

  const backwash = fx.strip(
    6,
    224,
    `
    float age=p-launch(floor(id*.5))-.063*mod(id,2.);
    float a=uv.x*tau;
    radial=polar(a);
    float progress=sat(age/.32);
    float n=fbm(radial*5.7+progress*2.+seed.x*32.);
    float r=waveSize*(.45+1.02*(1.-sq(1.-progress)));
    r*=.91+.22*n+.019*sin(11.*a+17.*progress);
    float lip=(uv.y-.5)*(.32+.51*n);
    pos=origin+vec3(-.13-.74*progress-.46*lip+.32*(n-.5),radial*(r+lip));
    intensity=smoothstep(0.,.018,age)*(1.-smoothstep(.066,.379,age));
    if(intensity==0.)pos=origin;
    heat=.21*step(1.5,id);
    `,
    `
    float d=st.y-.5;
    float n=fbm(radial*8.7+vec2(d*3.,p*.8));
    float edge=d+(n-.5)*.33;
    vec3 rim=spectrum(heat)+vec3(.36,.57,.77)*bell(edge,.041);
    col=rim*(.32+1.51*bell(edge,.062)+.53*bell(edge+.094,.18));
    opacity=intensity*bell(d,.315)*smoothstep(.24,.64,n)*(1.-smoothstep(.31,.5,abs(d)))*groundFade();
    `,
    "glow",
    3,
    wave,
  );
  // Thin iridescent fragments orbit the source between pressure bursts.
  const orbit = fx.strip(
    10,
    86,
    `
    float a=tau*seed.y+uv.x*(.43+2.12*seed.z)+p*(.4+seed.x)*sign(seed.z-.5);
    radial=polar(a);
    float cycle=fract(p*.68+seed.z);
    float r=waveSize*(.71+.41*cycle+.15*seed.x)+.15*(uv.y-.5);
    pos=origin+vec3(-.34-.73*cycle,radial*r);
    pos.x+=.15*radial.x+.31*radial.y;
    vec3 viewDir=normalize(eyePosition()-origin);
    float dist=length(cross(viewDir,pos-origin));
    intensity=pulse(1.27,1.68,7.83,7.93)*sin(cycle*3.14159)*(1.-1.88*squeeze());
    float radius=max(.001,coreSize());
    intensity*=smoothstep(.85*radius,1.39*radius,dist);
    `,
    `
    float d=st.y-.5;
    float glimmer=bell(st.x-.47,.13);
    col=mix(tint,hotTint,sat(.5+1.8*d))*1.21+vec3(.67,.85,1.)*glimmer;
    opacity=intensity*bell(st.x-.5,.28)*(.27*bell(d,.27)+.33*bell(d,.05))*groundFade();
    `,
    "glow",
    1,
    wave,
  );
  return { vacuum, dome, shock, vent, ventRay, train, backwash, orbit };
}

function impact(fx: Layers) {
  // Keep material coordinates continuous across all 27 pieces. The hot
  // patch is evaluated on the solid itself, so the shadowed faces stay legible.
  fx.layer(
    new T.BoxGeometry(0.139, 0.139, 0.139),
    `
    vec3 grid=vec3(mod(id,3.),mod(floor(id/3.),3.),floor(id/9.))-1.;
    rest=grid*.139+pos;
    float outer=step(.5,length(grid.yz));
    float age=max(0.,p-shatter-.029*outer-.018*seed.z);
    float back=smoothstep(9.8,10.28,p);
    float r=sat(age/.58)*(1.-back);
    float size=1.-smoothstep(.135,.32+.265*seed.y,age)+back;
    pos.xy=spin(6.*r*seed.x)*pos.xy;
    pos.yz=spin(4.*r*seed.z)*pos.yz;
    pos*=size;
    // Clear the central column first, then fling the shell shards sideways.
    vec2 radial=normalize(grid.yz+.44*(seed.yz-.5)+vec2(.001));
    vec3 drift=vec3(.28+.91*seed.x,radial*(1.84+.78*seed.z-.35*outer));
    pos+=grid*.139+drift*r;
    pos.y-=1.02*r*r;
    pos+=origin+vec3(contact+shove(),0.,0.);
    hit=pulse(shot+flight*faceX-.004,shot+flight*faceX+.012,shatter+.08,shatter+.52);
    power=powerAt(p-flight*faceX);
    force=impactForce();
    `,
    `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    vec3 q=rest/halfBox;
    float depth=clamp(q.x+1.,0.,2.);
    float dist=length(vec3(depth,q.yz*.62));
    float heat=charged(contact);
    vec3 light=spectrum(heat);
    vec3 metal=vec3(.27,.32,.45)*(.55+.46*n.y+.17*n.z);
    float spot=bell(dist,.54+.46*power);
    float bleed=exp(-depth*2.38)*(.68+.48*power);
    float shadow=1.-.68*hit;
    float damage=.25*smoothstep(2.14,2.34,p)+.28*smoothstep(3.84,4.1,p)
       +.28*smoothstep(5.86,6.16,p)+.19*smoothstep(7.26,shatter,p);
    // Project obliquely through the volume so fissures follow corners
    // continuously rather than restarting at the edge of each face.
    vec2 uvw=vec2(q.x*.83+.5*q.y-.47*q.z,q.y+.91*q.z-.31*q.x);
    vec2 c=cell(uvw*1.32+grain2(uvw*9.)*.078);
    float pixel=clamp(.7*length(fwidth(uvw)),.006,.26);
    float crack=1.-smoothstep(.005,.028+.018*damage+pixel,c.x);
    float grow=smoothstep(dist-.06,dist+.34,2.69*damage+.18*c.y);
    float splits=grow*(.81*crack+.36*bell(c.x,.14))*(.55+damage*.76)/(.95+1.91*pixel);
    float metalNoise=grain2(uvw*6.3+.5*grain2(uvw*12.5));
    float edgeHeat=bleed*(.33+.72*metalNoise+.27*sin(8.*dist-21.*p));
    float energy=1.47*spot+.98*edgeHeat+splits;
    float after=smoothstep(shatter-.09,shatter+.045,p);
    col=metal*shadow*(1.+.58*hit*(metalNoise-.5))+hit*(light*(energy+.56*force*bleed+.24*after)
      +mix(vec3(.61,.83,1.),vec3(1.,.55,.12),heat)*(.43*spot+.59*sq(splits)+.34*after*seed.x))
      +hit*vec3(.67,.84,1.)*sq(edgeHeat)*.53;
    `,
    "solid",
    27,
    beam + cells + "varying vec3 rest; varying float hit,power,force;",
  );

  // The core ends on the near face. A soft halo is centered a little to
  // the incident side, and radial spray turns back along the beam.
  const flash = fx.flare(
    `
    pos=origin+vec3(wall()-.098,0.,0.);
    float age=p-flight*faceX;
    float hit=impactForce()+.83*bell(p-shatter-.035,.083);
    radius=vec2(.72+.74*powerAt(age)+1.08*hit);
    `,
    `
    float heat=charged(faceX);
    float hit=impactForce()+.83*bell(p-shatter-.035,.083);
    vec2 radial=normalize(q+vec2(.00001));
    float rays=grain2(10.*radial+p*3.3)+.32*grain2(31.*radial-p*3.);
    float burst=.37*glint(spin(.61*p)*q)+.19*glint(spin(1.19-p*.28)*q)+.57*hit*sq(rays)*bell(r,.53);
    float halo=bell(r,.47)*(.42+.26*sq(rays))+.92*bell(r,.19);
    col=spectrum(heat)*(halo*1.86+burst+.75*hit*bell(r,.48))
      +mix(vec3(.53,.81,1.),vec3(1.,.69,.16),heat)*(burst+.86*bell(r,.203));
    opacity=pulse(shot+flight*faceX-.006,shot+flight*faceX+.012,shatter+.047,releaseTime+.04)
      *(.56+.14*heat+.29*hit)*groundFade();
    `,
    1,
    beam,
  );

  // A small optical glow bridges the depth discontinuity at the corner.
  // Keep it in front of the local silhouette, but still depth-test rubble.
  const wrap = fx.flare(
    `
    vec3 point=origin+vec3(wall()-.113,0.,0.);
    vec3 sight=normalize(eyePosition()-point);
    float strength=powerAt(p-faceX*flight);
    float radiusHit=.52+.24*strength+.18*impactForce();
    pos=point+min(.62,.42*length(eyePosition()-point))*sight;
    radius=vec2(radiusHit);
    facing=1.-smoothstep(.58,.958,sight.x);
    `,
    `
    float heat=charged(faceX);
    vec3 glow=spectrum(heat)+mix(vec3(.16,.39,.63),vec3(.87,.32,.029),heat);
    float hot=bell(r,.172);
    col=glow*(.93*bell(r,.43)+.54*hot)+vec3(1.,.94,.83)*hot*1.74;
    opacity=facing*pulse(shot+flight*faceX-.003,shot+flight*faceX+.019,shatter+.018,releaseTime);
    `,
    1,
    beam + "varying float facing;",
  );
  const splash = fx.strip(
    42,
    28,
    `
    float cycle=fract(seed.y+p*(1.54+seed.x*.71));
    float u=uv.x;
    float size=.41+.43*powerAt(p-flight*faceX)+.47*impactForce();
    float ramp=u*(.4+.6*cycle);
    float radius=.038+size*(.38+.78*seed.z)*ramp;
    float turn=tau*seed.x+1.25*ramp+.27*sin(3.*p+id);
    vec2 radial=polar(turn);
    float s=uv.y-.5;
    float retreat=(.16+seed.y)*size*sq(ramp);
    float width=(.041+.29*sq(seed.z))*(1.-.74*ramp);
    pos=origin+vec3(wall()-.009-retreat,radial*(radius+s*width));
    pos+=transverse(pos)*s*.018;
    strength=pulse(shot+flight*faceX,shot+flight*faceX+.042,shatter,releaseTime);
    strength*=sin(cycle*3.14159)*(.47+.53*grain2(vec2(id,u*6.-p*3.)));
    `,
    `
    float d=st.y-.5;
    float rim=bell(d-.14,.08);
    col=spectrum(charged(faceX))*1.76+vec3(.83,.79,.91)*rim;
    opacity=strength*(.81*bell(d,.27)+.89*rim)*(1.-smoothstep(.24,1.,st.x));
    `,
    "glow",
    1,
    beam + "varying float strength;",
  );

  // Orient each spark along its flight, with a bright leading point.
  fx.strip(
    266,
    1,
    `
    float beat=floor(id/40.);
    float start=beat<.5?shot+flight*faceX:beat<2.5?front(beat-1.)+flight*faceX:beat<3.5?5.941:shatter;
    bool continuous=id>=200.;
    float lifetime=.16+.31*seed.z;
    float sinceHit=p-(continuous?shot+flight*faceX:start)-(continuous?.46:.077)*seed.x;
    float age=continuous?mod(max(0.,sinceHit),lifetime):clamp(sinceHit,0.,lifetime);
    bool flying=id>=160. && id<200.;
    float travel=flying?2.6+10.3*seed.z:-.28-4.83*sq(seed.z);
    vec3 velocity=vec3(travel,polar(tau*seed.x)*(1.48+seed.y*5.54));
    vec3 base=origin+vec3(wall()-.035,0.,0.);
    vec3 dir=normalize(velocity);
    float life=smoothstep(.0,.009,age)*(1.-smoothstep(.085,1.,age/lifetime))*(1.-smoothstep(7.96,continuous?8.09:8.41,p));
    if(continuous)life*=1.-smoothstep(shatter,shatter+.22,p);
    vec3 center=base+velocity*age*(continuous?.81:1.39)*(1.-.43*age/lifetime);
    center.y-=.64*sq(age);
    vec3 side=normalize(cross(dir,eyePosition()-center));
    float lengthScale=(.22+.061*length(velocity))*(continuous?.83:1.12);
    pos=center+life*((uv.x-1.)*dir*min(lengthScale,length(center-base))+side*(uv.y-.5)*.062);
    `,
    `
    float w=bell(st.y-.5,.24)*st.x*(1.-smoothstep(.8,1.,st.x));
    float heat=charged(faceX);
    col=spectrum(heat)*2.9+vec3(1.7,1.6,1.5)*bell(st.x-.74,.16);
    opacity=w*(.46+seed.z*.54);
    `,
    "glow",
    1,
    beam,
  );
  return { flash, splash, wrap };
}

export function createDemo(host: Host) {
  // Give the beam a diagonal path through tall stages. Only choose the
  // initial bearing here, so resizing never overrides a user's orbit.
  const stage = host.canvas?.parentElement;
  const aspect = stage?.clientHeight
    ? stage.clientWidth / stage.clientHeight
    : (host.camera?.aspect ?? 1);
  const portrait = 1 - T.MathUtils.smoothstep(aspect, 0.58, 1.15);
  const fx = sequence(host, {
    duration: 10.4,
    view: [0.61 + 1.58 * portrait, 0.375 + 1.32 * portrait, 1],
    frame: [6.14 + 0.7 * portrait, 2.61, 1.12],
    extent: 5.45,
    fields: ["orbRadius", "beamRadius", "twist", "waveSize", "fractureScale"],
  });
  const { hot, winding, shell, mantle } = emitter(fx);
  const { vapor, ribbons, arcs, streaks } = stream(fx);
  const { vacuum, dome, shock, vent, ventRay, train, backwash, orbit } =
    waves(fx);
  const { flash, splash, wrap } = impact(fx);
  const motes = driftingMotes(fx, beam);
  const updateGround = fracture(fx);
  const drawStrike = strike(fx);
  const demo = fx.finish();
  let phase = 0;
  return {
    ...demo,
    set(values: Parameters<typeof demo.set>[0]) {
      demo.set(values);
      hot.value.set(values.hotTint);
      motes.setDensity(Number(values.moteDensity));
    },
    update(seconds: number) {
      demo.update(seconds);
      phase = seconds % demo.timeline.duration;
      winding.visible = phase < 0.94;
      shell.visible = phase > 0.52 && phase < 7.92;
      mantle.visible = phase > 0.95 && phase < 7.91;
      vapor.visible =
        ribbons.visible =
        arcs.visible =
        streaks.visible =
          phase > 0.94 && phase < 8.19;
      wrap.visible =
        flash.visible =
        splash.visible =
          phase > 1.043 && phase < 7.7;
      updateGround(phase);
      motes.update(phase);
      vacuum.visible =
        (phase > 1.66 && phase < 1.98) || (phase > 5.59 && phase < 5.74);
      dome.visible = phase > 1.94 && phase < 2.07;
      ventRay.visible = vent.visible = phase > 3.45 && phase < 3.76;
      orbit.visible = phase > 1.27 && phase < 7.93;
      const pulse =
        (phase > 2.04 && phase < 2.55) ||
        (phase > 3.71 && phase < 4.19) ||
        (phase > 5.71 && phase < 6.18);
      train.visible = backwash.visible = pulse;
      shock.visible = pulse || (phase > 0.93 && phase < 1.1);
    },
    renderShot(
      camera: T.PerspectiveCamera,
      target: T.Vector3,
      render: () => void,
    ) {
      drawStrike(phase, camera, target, render);
    },
  };
}
