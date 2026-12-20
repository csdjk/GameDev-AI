import * as T from "three";
import {
  sequence,
  type Host,
  cells,
} from "../../../website/rendering/elemental";

// Terrain, particles and ground glow use the same world-space river path.
const channel = /* glsl */ `
 float centerLine(float z){
   return .39*sin(1.81*z+.52)+.135*sin(3.2*z-.34)-.071*z;
 }
 float slope(vec2 q){
   return .205-.033*q.y+.042*(grain2(q*2.8)-.5);
 }
 float pathWidth(float z){
   return .61+.113*cos(2.29*z)+.065*sin(4.84*z)+.27*smoothstep(2.45,3.6,z);
 }
 // Three vents in the open part of the channel. The same clock drives
 // inflation, rupture, thrown clots and the returning capillary wave.
 vec2 vent(float k){
   float z=-2.51+2.31*k;
   return vec2(centerLine(z),z);
 }
 float cycle(float k){return 2.34+.47*k;}
 float beat(float k){return mod(t+.74+k*1.04,cycle(k));}
 const float rupture=1.13;
 float energy(float k){return (.89+.19*k)*sqrt(heat);}
`;

const terrain =
  cells +
  channel +
  /* glsl */ `
 // The two shores widen independently around each bend. Taper both
 // ends in plan view as well as in height to avoid a rectangular cut.
 vec2 bed(vec2 uv){
   float z=uv.y*4.24;
   float w=1.81+.238*cos(z*1.69)+.13*sin(z*2.38)+.47*(grain2(vec2(z*2.8,sign(uv.x)))-.5);
   float taper=1.-.58*smoothstep(.61,1.,abs(uv.y));
   float x=uv.x*w*taper+.73*centerLine(z);
   float end=smoothstep(.52,1.,abs(uv.y));
   float fingers=.58*grain2(vec2(uv.x*4.2,sign(z)))+.42*grain2(vec2(uv.x*9.,sign(z)));
   z+=sign(z)*end*(.84*(fingers-.5)-.86*sq(uv.x));
   return vec2(x,z);
 }
 // Signed distance to a plate edge, porosity, distance from the river
 // and a stable random value for each block.
 vec4 field(vec2 q,float edgeFade) {
   float travel=flow*t;
   float u=q.x-centerLine(q.y);
   vec2 rock=q*scale;
   float rough=fbm(rock*3.6);
   float width=pathWidth(q.y)+.238*(.55-crust);
   float shore=abs(u)+.14*(rough-.49)-width;
   // Islets of cooling basalt separate the last flow into lobes.
   float delta=smoothstep(2.91,3.76,q.y);
   float fork=bell(abs(u-.067)+.061*sin(6.*q.y)-.294,.082);
   shore=max(shore,delta*(.75*fork+.24*rough)-.48);
   float meander=smoothstep(-.07,.23,shore);
   // Large fixed slabs fuse into the banks. Smaller moving plates break
   // apart on the lip of the fall.
   vec2 rafts=vec2(u+.19*q.x,q.y-.51*travel)*vec2(1.32,.87)*scale;
   rafts+=.37*vec2(fbm(rafts*1.64),grain2(rafts*3.7));
   vec2 slab=cell(rafts);
   vec2 basalt=cell(rock*1.22+.44*rough);
   float fixedBank=max(edgeFade,smoothstep(.12,.67,shore));
   vec2 blocks=mix(slab,basalt,fixedBank);
   float grain=mix(fbm(rafts*4.6),rough,fixedBank);
   float edge=blocks.x-.14+.135*(blocks.y-.5)+.265*(grain-.5)+.33*(crust-.55);
   edge+=.135*meander+.105*fixedBank;
   float raft=slab.x-.369+.23*(slab.y-.5)+.32*(grain-.5)+.38*(crust-.55);
   raft-=.47*(1.-smoothstep(.055,.23,abs(u)));
   edge=min(edge,max(raft,shore+.096+.155*(grain-.5)+.085*(crust-.55)));
   edge=mix(edge,.52,edgeFade);
   return vec4(edge,grain,shore,blocks.y);
 }
 float wave(vec2 q){
   float h=0.;
   for(int j=0;j<3;j++){
     float k=float(j), a=beat(k)-rupture;
     float r=length(q-vent(k)-vec2(.0,flow*.24*a));
     float front=r-.12-.62*a;
     h+=energy(k)*(.033*bell(front,.059)-.018*bell(front+.086,.077))*
         smoothstep(-.08,.08,a)*(1.-smoothstep(.05,.87,a));
   }
   return h;
 }
`;

export function createDemo(
  host: Host & { camera?: T.PerspectiveCamera; container?: HTMLElement },
) {
  // Only the home view depends on aspect. Orbit, zoom and saved views
  // remain under the preview host's control.
  function wideView() {
    const stage = host.container;
    const aspect =
      host.camera?.aspect ??
      (stage && stage.clientHeight
        ? stage.clientWidth / stage.clientHeight
        : 1);
    return T.MathUtils.smoothstep(aspect, 0.54, 1.47);
  }
  const wide = wideView();
  const fx = sequence(host, {
    duration: Infinity,
    frame: [3.94 - 0.84 * wide, 0.35, 7.12],
    view: [-1, 0.81, 0.39],
    extent: 1.98,
    fields: ["crust", "scale", "flow", "heat", "relief"],
  });
  // A continuous height field lowers the flanks and the last tongues
  // of lava to the studio floor, with no vertical skirt below the bed.
  fx.layer(
    new T.PlaneGeometry(1, 1, 142, 330),
    `
   vec2 grid=uv*2.-1.;
   vec2 q=bed(grid);
   float edge=max(abs(grid.x),abs(grid.y));
   float fade=smoothstep(.73,.99,edge);
   seed=vec3(q,fade);
   vec4 m=field(q,fade);
   float crustMask=smoothstep(-.047,.127,m.x);
   float coast=smoothstep(.01,.44,m.z)*(.33+.88*grain2(q*1.9))*smoothstep(-.74,.41,grid.x);
   float stone=crustMask*(.58+.52*m.y+.33*m.w)*mix(.41,1.,smoothstep(-.23,.06,m.z));
   // Limit the maximum scarps of dense, tall cells without flattening
   // their normal range of relief.
   float taper=smoothstep(2.8,5.,scale)*smoothstep(.12,.24,relief);
   float lift=relief*stone*(.78+(1.92-1.13*taper)*coast);
   float h=slope(q)+lift+wave(q)*(1.-crustMask);
   float shoulder=smoothstep(.38,1.,abs(grid.x));
   float end=smoothstep(.69,1.,abs(grid.y));
   float y=h*(1.-shoulder)*(1.-end);
   pos=vec3(q.x,y,q.y);
 `,
    `
   vec2 q=seed.xy;
   float fade=seed.z;
   vec4 m=field(q,fade);
   float u=q.x-centerLine(q.y);
   float arc=q.y;
   // Hot streaks run faster than the wrinkled, cooler skin. Pull the
   // ridges into a horseshoe shape as the middle overtakes the banks.
   vec2 stream=vec2(u,arc+.96*u*u);
   float v=flow*t;
   vec2 inner=stream-vec2(0.,1.29*v);
   vec2 skin=stream-vec2(0.,.78*v);
   float curl=fbm(inner*vec2(5.8,3.5));
   float folds=fbm(skin*vec2(7.4,3.53)+1.82*curl);
   float fibres=fbm(vec2(u*24.+3.1*curl,inner.y*5.2+folds));
   float rope=skin.y*39.+8.*folds+3.*curl+1.1*sin(26.*u+7.*curl);
   float crease=.5+.5*cos(rope)*(1.-smoothstep(1.,3.14,fwidth(rope)));
   float fresh=bell(u-.165*(folds-.47),.266);
   float sideFlow=bell(abs(u-.067)-.48+.071*(folds-.52),.127);
   fresh=mix(fresh,max(.73*sideFlow,.79*fresh),smoothstep(2.55,3.6,q.y));
   float cold=smoothstep(-.14,.04,m.x);
   float temp=.239+.307*fresh+.78*(curl-.45)+.62*(fibres-.45)
             +.23*(folds-.5)+.082*crease-.21*cold-.42*fade;
   float core=smoothstep(.09,1.04,temp);
   vec3 red=tint*vec3(.56,.153,.028);
   vec3 amber=tint*vec3(1.74,2.35,1.14);
   vec3 gold=vec3(2.39,1.03,.115);
   vec3 magma=mix(red,amber,smoothstep(.03,.77,core));
   magma+=gold*(pow(core,4.)+.25*bell(fibres-.68,.04)*core);
   float ridges=pow(crease,3.)*smoothstep(.08,.35,abs(u)+.23*folds);
   float scum=smoothstep(.42,.77,folds+.18*crease+.2*cold-.11*fresh);
   magma*=1.-.65*ridges;
   magma=mix(magma,red*.22,.72*scum);
   magma+=gold*.43*bell(fibres-.687,.043)*smoothstep(.2,.62,core);
   // Fine vesicles and chipped fracture lips move with their parent
   // plates. Use screen derivatives of the relief to perturb the normal
   // in surface space, including where the same mesh bends vertically.
   vec2 stoneUV=m.z<.095 ? vec2(u+.19*q.x,arc-.51*v) : q;
   float grit=fbm(stoneUV*36.);
   float pits=grain2(stoneUV*86.);
   float scar=bell(m.y-.45+.14*(grit-.5),.029);
   float rock=smoothstep(-.009,.047,m.x+.046*(grit-.5));
   float bump=mix(.012*folds+.005*crease+.009*fibres,
      .032*m.y+.011*grit-.004*scar+.003*pits,rock);
   vec3 dx=dFdx(point3),dy=dFdy(point3);
   vec3 N=normalize(cross(dx,dy));
   vec3 X=cross(dy,N),Y=cross(N,dx);
   vec3 n=normalize(N-(dFdx(bump)*X+dFdy(bump)*Y)/max(dot(dx,X),1e-9));
   vec3 eye=normalize(cameraPosition-point3);
   vec3 key=normalize(vec3(-.52,.65,-.55));
   float lit=sat(dot(n,key));
   float rim=pow(1.-sat(dot(n,eye)),3.);
   float spec=sat(dot(n,normalize(eye+key)));
   float hotEdge=bell(m.x-.017,.092);
   float cracks=scar*sq(smoothstep(.0,.35,1.-m.x*3.))*smoothstep(.38,.69,grit);
   float albedo=(.26+.94*grit)*(.39+.74*pits)*(.72+.47*m.w);
   vec3 rockColor=vec3(.031,.03,.038)*albedo*(.31+1.36*lit);
   rockColor+=vec3(.23,.26,.34)*(.36*pow(spec,23.)+.071*rim)*grit;
   rockColor*=1.-.63*scar;
   rockColor+=heat*red*(1.93*hotEdge+.96*cracks+.24*bell(m.x,.22))*(.54+.74*grit);
   magma+=vec3(.92,.61,.32)*(.56*pow(spec,44.)+.28*rim);
   col=mix(magma*heat,rockColor,rock);
   col+=red*.28*heat*bell(m.z,.16)*rock;
   col*=1.-.92*fade;
 `,
    "solid",
    1,
    terrain,
  );
  // Broken cooled pieces collect at the edges of the cooling banks. Reuse one
  // instanced mesh and flatten its underside against the ground plane.
  fx.layer(
    new T.DodecahedronGeometry(1, 0),
    `
    float side=mod(id,2.)<.5?-1.:1.;
    float spread=seed.z*seed.z;
    vec2 q=bed(vec2(side,seed.y*1.98-.99));
    q.x+=side*(spread*.36-.07);
    float size=mix(.017,.165,sq(seed.x))*(1.-.7*spread)*(1.-.8*smoothstep(.64,.97,abs(seed.y*2.-1.)));
    pos.xy=spin(seed.y*4.)*pos.xy;
    pos.xz=spin(seed.x*6.)*pos.xz;
    pos*=size*(.74+.48*hash(floor(12.*position.xz)));
    pos.y=max(.0,pos.y*(.33+.41*seed.y)+.29*size);
    pos.xz+=q;
  `,
    `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float grain=fbm(32.*point3.xz+19.*point3.y);
    float exposure=sat(dot(n,normalize(vec3(-.3,.59,-.82))));
    float warmth=bell(point3.x-centerLine(point3.z),1.21);
    col=(.31+.97*grain)*(.24+1.03*exposure)*vec3(.052,.049,.066)
        +heat*tint*vec3(.89,.43,.13)*warmth*(.1+sat(-n.x*sign(point3.x)));
    col*=smoothstep(-.008,.067,point3.y);
  `,
    "solid",
    193,
    terrain,
  );
  // Viscous domes inflate slowly, thin out at the crown, then collapse
  // much faster than they grew. Clip away the lower hemisphere.
  fx.layer(
    new T.SphereGeometry(1, 40, 22),
    `
    vec2 q=vent(id);
    float a=beat(id)-rupture;
    float grow=smoothstep(-1.03,-.035,a);
    float r=(.042+.074*grow)*energy(id);
    float open=1.-smoothstep(-.025,.085,a);
    pos*=vec3(r,r*(.26+.9*grow)*open,r)*smoothstep(-1.13,-.6,a);
    pos.y-=.068*(1.-grow)+.09*(1.-open);
    pos+=vec3(q.x,slope(q),q.y);
  `,
    `
    vec3 n=normalize(faceN);
    float f=fbm(point3.xz*18.+point3.y*4.);
    float skin=smoothstep(.26,.69,f+.26*n.y);
    float rim=1.-abs(n.z);
    float reflection=pow(sat(dot(n,normalize(vec3(-.35,.58,.7)))),53.);
    col=heat*mix(tint*vec3(1.9,3.5,1.)+vec3(.82,.45,.045),tint*vec3(.36,.095,.068),skin);
    col+=vec3(2.,.89,.19)*(reflection+.52*sq(rim));
  `,
    "solid",
    3,
    channel,
  );
  // Each clump has its own ballistic arc. Trail beads share the direction
  // of the head but leave the vent later and with less momentum.
  const burst =
    channel +
    /* glsl */ `
    #ifdef IS_VERTEX
    float ventId(){return mod(id,3.);}
    float groupId(){return floor(id/9.);}
    float trail(){return mod(floor(id/3.),3.);}
    vec3 launch(float k){
      vec2 q=vent(k);
      return vec3(q.x,slope(q),q.y);
    }
    vec3 velocity(float k){
      vec2 key=vec2(groupId(),k);
      float angle=groupId()*2.4+2.1*k;
      float up=1.74+2.31*hash(key+4.);
      vec2 xz=polar(angle)*(.33+1.09*hash(key+7.));
      return vec3(xz.x*.8,up,xz.y*.72+.23*flow)*sqrt(energy(k))*(1.-.09*trail());
    }
    float flight(vec3 v) {
      // Solve against the mean river slope, not the launch height.
      return (v.y+.033*v.z)/4.9;
    }
    float ageAt(float k){
      return beat(k)-rupture-.021*trail()-.064*hash(vec2(groupId(),k));
    }
    #endif
  `;
  fx.layer(
    new T.SphereGeometry(1, 9, 7),
    `
    float k=ventId();
    float age=ageAt(k);
    vec3 v=velocity(k);
    float duration=flight(v);
    float a=clamp(age,0.,duration);
    vec3 center=launch(k)+v*a-vec3(0.,4.9*a*a,0.);
    float size=(.009+.035*pow(hash(vec2(groupId(),k+17.)),3.))*energy(k);
    size*=smoothstep(0.,.036,a)*(1.-smoothstep(duration-.048,duration,a))/(1.+.91*trail());
    vec3 dir=normalize(v-vec3(0.,9.8*a,0.));
    pos+=dir*dot(pos,dir)*(.13+.53*abs(v.y-9.8*a));
    pos=center+size*pos;
    seed.x=a/duration;
  `,
    `
    vec3 n=normalize(faceN);
    float hot=sat(.79-.48*seed.x-.38*n.y+.23*(1.-abs(n.z)));
    col=heat*(tint*vec3(.36+1.86*hot,.08+2.7*hot,1.)+vec3(1.5,.72,.15)*pow(hot,4.));
  `,
    "solid",
    198,
    burst,
  );

  // A compressed splash rises at the ballistic landing point. The
  // terrain depth buffer hides splashes that would be inside a plate.
  fx.layer(
    new T.SphereGeometry(1, 10, 6),
    `
    float k=ventId();
    vec3 v=velocity(k);
    float duration=flight(v);
    vec2 xz=vent(k)+v.xz*duration;
    float age=sat((ageAt(k)-duration)/.27);
    float exposed=1.-smoothstep(.14,.28,abs(xz.x-centerLine(xz.y)));
    float pulseHeight=sin(3.14159*age)*exposed;
    float size=(.022+.048*hash(vec2(groupId(),k+17.)))*energy(k)/(1.+trail());
    pos*=vec3(.49+age,.93-age*.81,.49+age)*size*pulseHeight;
    pos+=vec3(xz.x,slope(xz)-.005,xz.y);
    seed.x=age;
  `,
    `
    col=mix(vec3(2.7,1.25,.18),tint,seed.x)*heat;
  `,
    "solid",
    198,
    burst,
  );

  // The exposed core briefly lights the plume when a dome bursts.
  fx.flare(
    `
    vec2 origin=vent(id);
    float a=beat(id)-rupture;
    pos=vec3(origin.x,slope(origin)+.083,origin.y);
    radius=vec2(.47,.38)*energy(id)*bell(a-.071,.19);
    seed.x=a;
  `,
    `
    col=tint*vec3(1.7,2.4,.54)+vec3(.38,.16,.045);
    opacity=heat*bell(r,.51)*bell(seed.x-.044,.124)*.42;
  `,
    3,
    channel,
  );
  // The hot air is anchored over the active veins. Sparks lose their
  // incandescent core as they rise and wisps of ash unravel above it.
  fx.flare(
    `
    float z=seed.x*7.22-3.61;
    vec2 origin=vec2(centerLine(z),z);
    pos=vec3(origin.x,slope(origin)+.08,origin.y);
    radius=vec2(.48,.34)*(.82+.14*sin(4.*t+seed.y*tau));
  `,
    `
    col=tint*vec3(1.,.64,.16);
    opacity=.041*heat*bell(r,.6);
  `,
    54,
    channel,
  );
  fx.flare(
    `
    float age=fract(t*(.42+.49*seed.y)+seed.x);
    float z=7.31*seed.z-3.66;
    vec2 origin=vec2(centerLine(z)+(seed.x-.5)*1.07,z);
    pos=vec3(origin.x+.22*age*sin(3.*age+id)+.17*age*age,
        slope(origin)+.055+age*(.34+seed.y*.84)*sqrt(heat),origin.y+.12*sin(id+age*5.));
    float size=(.006+.016*sq(seed.z))*(1.-sq(age))*sqrt(heat);
    radius=vec2(1.,1.35+seed.x*1.38)*size;
    seed.x=age;
  `,
    `
    col=tint*2.2+vec3(1.7,.9,.14)*(1.-seed.x);
    opacity=bell(r,.66)*smoothstep(0.,.12,seed.x);
  `,
    306,
    channel,
  );
  fx.flare(
    `
    float age=fract(seed.y+t*(.22+.13*seed.x));
    float z=seed.z*7.2-3.6;
    vec2 origin=vec2(centerLine(z)+.69*(seed.x-.5),z);
    pos=vec3(origin.x+.39*age*age+.127*sin(age*5.+id),slope(origin)+.07+.94*age,z);
    radius=vec2(.28,.4)*(.52+age);
    seed.x=age;
  `,
    `
    float f=fbm(q*2.54+vec2(id+seed.x,-seed.x*3.));
    col=mix(tint*.49,vec3(.22,.19,.23),smoothstep(.13,.78,seed.x));
    opacity=heat*.164*smoothstep(.31,.75,f)*bell(r,.59)*sin(3.14159*seed.x);
  `,
    92,
    channel,
  );
  // Local bounce light at the front of the flow fades onto the ground.
  fx.disk(
    `
    pos*=vec3(1.13,1.,.88);
    pos+=vec3(centerLine(3.88),.004,3.81);
  `,
    `
    col=tint*vec3(.96,1.04,.24);
    opacity=.145*heat*bell(r,.49)*(1.-smoothstep(.56,1.,r));
  `,
    1,
    "glow",
    channel,
  );
  const effect = fx.finish();
  // The near bend takes more space in perspective. Leave room for its
  // low bank while keeping the far source above the centre of the shot.
  effect.layout.framing.translate(new T.Vector3(-0.28 * wide, 0, 0.41));
  const offset = new T.Vector3();
  return {
    ...effect,
    get homeOffset() {
      return offset.set(-0.04, 1.31, 1).lerp(effect.homeOffset, wideView());
    },
  };
}
