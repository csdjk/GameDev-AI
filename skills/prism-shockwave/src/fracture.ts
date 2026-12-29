import * as T from "three";
import { cells, type sequence } from "../../../website/rendering/elemental";
import { fallingStone } from "./spall";
import { timing } from "./timing";

// The opening and its broken banks share a silhouette. Give the two banks
// independent corners, but let both advance with the same pressure front.
const ground = /* glsl */ `
 ${timing}
 uniform vec3 hotTint;
 const float impactX=faceX-2.65;
 float travelTime(float x){return flight*max(0.,x+2.65);}
 // Pinch the slit shut under the contact patch. The far bank only
 // opens when the short released tail actually travels over it.
 float reach(float x){
   return 1.-smoothstep(impactX-.78,impactX+.18,x)*(1.-transmitted(x+2.65));
 }
 float firstLift(){return launch(0.)-.108;}
 float groundX(float u){return mix(-3.27,5.48,u);}
 float ignition(float x){
   return smoothstep(-.01,.075,p-launch(1.)-travelTime(x))*smoothstep(-2.6,1.8,x);
 }
 float pressure(float time){
   float beat=step(launch(1.)-.5,time)+step(launch(2.)-.5,time);
   float age=time-launch(beat);
   return smoothstep(-.014,.005,age)*bell(age,.067+.015*beat);
 }
 float widthAt(float u,float side){
   float x=groundX(u);
   float localTime=p-travelTime(x);
   float extent=.14*smoothstep(0.,.091,localTime-firstLift())
     +.29*smoothstep(0.,.117,localTime-launch(1.))+.57*smoothstep(.035,.228,localTime-launch(2.));
   float profile=pow(max(0.,4.*u*(1.-u)),.62);
   float ledges=grain2(vec2(u*19.,side*5.));
   float chips=grain2(vec2(u*64.,side+5.));
   float bend=side*(.18*sin(11.4*u)+.086*sin(29.*u));
   // A broken trench, with two constrictions and intact tongues of rock.
   float pinch=1.-.39*bell(x+.53,.37)-.41*bell(x-2.92,.46);
   float shelf=bell(x+1.04+.36*side,.25)+bell(x-1.47-.43*side,.31);
   float exposed=.47*bell(x+1.71,.76)+.46*bell(x-1.41,.97)+.14*bell(x-3.96,.6);
   float edge=.29+.52*ledges+.24*chips+bend-.18*shelf+exposed;
   return fractureScale*extent*profile*reach(x)*pinch*max(.16,edge)
     *(1.-smoothstep(9.83,10.33,p));
 }
 vec2 bank(float u,float side){
   return vec2(groundX(u),side*widthAt(u,side));
 }
 vec3 energyAt(float x){
   return mix(tint,hotTint,ignition(x));
 }
 float heatAt(float x){
   float a=p-travelTime(x);
   float remnant=grain2(vec2(2.87*x,19.));
   float after=1.-smoothstep(cutoff-.06,cutoff+.55+1.28*remnant,a);
   return .026+(.37+.50*remnant)*after+1.41*pressure(a-.061)+.91*transmitted(x+2.65)*bell(a-7.62,.18);
 }
 varying vec3 riftEye;
 #ifdef IS_VERTEX
 // Keep the actual screen projection and monotonic depth even though
 // the gallery's solid shared floor remains underneath the effect.
 vec3 pitProjection(vec3 b){
   vec3 eye=inverse(modelViewMatrix)[3].xyz;
   if(b.y>=.039||eye.y<=.05)return b;
   float h=.021+.018/(1.+(.039-b.y)*5.);
   return b+(eye-b)*((h-b.y)/(eye.y-b.y));
 }
 #else
 float inRift(vec3 point){
   vec2 entry=point.xz+(point.xz-riftEye.xz)*((point.y-.019)/max(.05,riftEye.y-point.y));
   float u=sat((entry.x+3.27)/8.75);
   return widthAt(u,entry.y<0.?-1.:1.)-abs(entry.y);
 }
 #endif
`;

export function fracture(fx: ReturnType<typeof sequence>) {
  // Draw the light before the opaque-looking window into the rift. The
  // receiver still catches the light when the ground break is dialled out.
  const spill = fx.strip(
    1,
    1,
    `
    pos=vec3(mix(-6.,8.,uv.x),.014,(uv.y-.5)*9.);
    flash=pulse(shot-.01,shot+.01,shot+.033,shot+.18)
      +pulse(firstLift()-.036,firstLift()-.015,firstLift()+.056,launch(0.)+.05)
      +pressure(p);
    `,
    `
    vec2 q=point3.xz;
    float x=q.x;
    float localTime=p-travelTime(x);
    float fire=smoothstep(0.,.018,localTime-shot);
    float beam=fire*smoothstep(-3.3,-2.2,x)*(1.-smoothstep(5.3,7.77,x))*reach(x);
    float spread=smoothstep(0.,.17,localTime-firstLift())+.65*smoothstep(0.,.14,localTime-launch(2.));
    float dist=length(q-vec2(-2.65,0.));
    float pool=bell(dist,.96+.48*spread)*smoothstep(.46,shot,p);
    vec2 delta=q-vec2(impactX,0.);
    float hitAge=p-faceX*flight;
    float hit=bell(length(delta*vec2(1.46,1.)),.84+.4*spread)*smoothstep(0.,.022,hitAge-shot);
    hit*=1.+1.52*pressure(hitAge-.085*length(delta))-.82*smoothstep(shatter,releaseTime,p);
    float light=(.17*pool+.17*hit+.085*beam*bell(q.y,1.02+.51*spread))*(1.+.12*sin(12.*p-x*2.));
    // The muzzle flash lights the floor in one beat. The narrower pressure
    // front travels down the cut, then fans out across the banks.
    float blast=flash*bell(dist,1.98);
    float wake=pressure(localTime-.056*abs(q.y))*beam*bell(q.y,2.22);
    vec3 lightColor=mix(tint,hotTint,ignition(x));
    col=lightColor*(light+.56*wake)+.042*(pool+hit)*light
      +(tint*1.75+vec3(.21,.37,.54))*blast;
    opacity=(1.-smoothstep(cutoff,cutoff+.12,localTime))
      *(1.-smoothstep(3.25,4.47,abs(q.y)))*smoothstep(-5.92,-5.,x)*(1.-smoothstep(7.3,8.,x));
    `,
    "glow",
    1,
    ground + "varying float flash;",
  );
  spill.renderOrder = 0;

  // The distant pin lights only show through a few deep breaks after
  // the third blow. Their coordinates have parallax, but no time offset.
  const voidWindow = fx.strip(
    1,
    196,
    `
    vec2 edge=bank(uv.x,uv.y*2.-1.);
    pos=vec3(edge.x,.019,edge.y);
    vec3 eye=inverse(modelViewMatrix)[3].xyz;
    sight=(edge-eye.xz)/sqrt(eye.y*eye.y+1.26);
    heat=heatAt(edge.x);
    sideLight=energyAt(edge.x);
    `,
    `
    vec2 plane=point3.xz;
    float x=plane.x;
    float d=2.*min(st.y,1.-st.y);
    float open=smoothstep(5.93,6.59,p-travelTime(x));
    float rest=smoothstep(7.77,8.35,p);
    vec2 farField=plane+1.06*sight;
    vec2 cloud=plane+.38*sight;
    vec2 dustUV=cloud*vec2(1.1,1.85)+vec2(0.,.61);
    float vapor=fbm(dustUV+vec2(.061*p,.015*p));
    float fog=fbm(plane*vec2(1.7,3.6)+vec2(.0,-.14*p));
    float broken=grain2(plane*vec2(3.8,6.2));
    float rim=1.-smoothstep(.03,.63,d+.12*(fog-.5));
    float pocket=bell(x+1.71,.7)+bell(x-1.18,.9)+.48*bell(x-3.96,.43);
    float aperture=smoothstep(.19,.87,pocket+.28*(vapor-.5))*smoothstep(.05,.57,d+.13*(broken-.5));
    float distant=stars(farField,7.8,.18);
    float distinct=stars(plane+.65*sight,3.95,1.84);
    float lane=bell(dustUV.y+.47*sin(1.69*cloud.x)+.21,.42);
    vec3 space=vec3(.48,.95,1.77)*distant+vec3(2.42,2.26,2.)*distinct;
    space+=vec3(.012,.128,.27)*lane*sq(vapor)*2.07;
    space+=vec3(.034,.039,.13)*sq(vapor);
    float steep=smoothstep(.0,.56,d);
    vec3 abyss=vec3(.00035,.00069,.0017)+vec3(.00087,.0018,.0055)*steep;
    abyss+=open*(.32+.68*rest)*aperture*space;
    // A faint occluded veil at the near rock faces. No emissive floor.
    abyss+=vec3(.006,.012,.021)*sq(fog)*(.39+.84*rim);
    abyss+=sideLight*heat*rim*(.007+.09*sq(fog))*(1.-.75*rest);
    col=abyss;
    opacity=smoothstep(.0,.045,fractureScale)*(1.-smoothstep(9.89,10.33,p));
    `,
    "glass",
    1,
    ground +
      `
    varying vec2 sight;
    varying float heat;
    varying vec3 sideLight;
    #ifndef IS_VERTEX
    float stars(vec2 q,float density,float key){
      vec2 g=q*density;
      vec2 cell=floor(g);
      float k=hash(cell+key);
      vec2 center=.17+.66*vec2(hash(cell+.14),hash(cell+3.54));
      vec2 d=fract(g)-center;
      vec2 dx=dFdx(g),dy=dFdy(g);
      float area=max(.000001,abs(dx.x*dy.y-dx.y*dy.x));
      vec2 px=vec2(dot(d,vec2(dy.y,-dy.x)),dot(d,vec2(-dx.y,dx.x)))/area;
      float bright=smoothstep(.89,1.,k);
      float radius=clamp(.032*inversesqrt(area),.77,1.58);
      vec2 z=px/(radius*(.81+.6*bright));
      float core=1.-smoothstep(.22,1.21,length(z));
      float halo=bright*(.11*bell(length(z),2.7)+.47*glint(z*.26));
      return smoothstep(.62,.98,k)*(core+halo)*(.94+.06*sin(1.37*p+39.*k));
    }
    #endif
    `,
  );
  voidWindow.renderOrder = 1;

  // One continuous cross-section per bank. The material keeps its real
  // coordinates while the lower part is projected just above the studio
  // floor, as in meteor-fall. Never cut a hole in the shared receiver.
  const banks = fx.strip(
    2,
    196,
    `
    float side=id*2.-1.;
    vec2 edge=bank(uv.x,side);
    float width=abs(edge.y);
    float open=smoothstep(.0,.28,width);
    float x=edge.x;
    float shelf=grain2(vec2(4.9*x,side*8.));
    float chunk=hash(vec2(floor(4.9*x+.28*shelf),side));
    float height=(.026+.16*chunk+.089*shelf)*open;
    float inner=sat(1.-uv.y*2.);
    float outer=sat(uv.y*2.-1.);
    float face=inner*min(.93,.54*width+.25*open);
    float apron=outer*(.93+.71*shelf)*open;
    float profile=1.-smoothstep(.0,.49,outer);
    // Broken overhang and a recessed second stratum.
    float ledge=(.053+.122*chunk)*bell(inner-.065,.123)
       -(.021+.064*shelf)*bell(inner-.34,.139)+.143*bell(inner-.63,.121);
    float rough=grain2(vec2(16.1*x+side,inner*5.))-.5;
    float z=edge.y+side*(apron-(ledge+.096*inner+.106*rough)*open);
    float y=.039+height*profile*(1.-inner)-face+.042*rough*open*profile;
    bed=vec3(x,y,z);
    pos=pitProjection(bed);
    riftEye=inverse(modelViewMatrix)[3].xyz;
    weight=open;
    `,
    `
    float inner=sat(1.-st.y*2.);
    float outer=sat(st.y*2.-1.);
    if(weight<.001)discard;
    if(bed.y<.019 && inRift(point3)<-.003)discard;
    // Grain and cracks wrap from the top of a lip onto its broken side.
    // Unfold the inner face along its slope; crossing back under a
    // protruding ledge must not draw the same hot seam a second time.
    float flank=id*2.-1.;
    vec2 rock=vec2(bed.x+.105*bed.y,
       bed.z+flank*(.12*min(bed.y,.13)-.87*inner));
    float footprint=length(fwidth(rock));
    float grain=fbm(rock*9.);
    float pits=grain2(rock*41.);
    float seamHeight=bed.y+.032*grain+.051*grain2(rock*4.);
    float layers=grain2(vec2(rock.x*4.7,seamHeight*28.));
    vec2 fractures=cell(rock*vec2(2.46,2.04)+.23*grain);
    float aa=clamp(.93*footprint,.009,.079);
    float split=1.-smoothstep(.003,.027+aa,fractures.x);
    float bevel=bell(fractures.x-.071,.051);
    // Let the mesh supply the large facets. Fade fine roughness when
    // a pixel spans several grains instead of differentiating aliased noise.
    float micro=1.-smoothstep(.012,.066,footprint);
    vec3 n=normalize(cross(dFdx(bed),dFdy(bed)));
    vec3 bump=vec3(2.*grain-1.,layers-.5,2.*pits-1.);
    n=normalize(n+(.1+.23*micro)*bump);
    vec3 eye=normalize(riftEye-bed);
    vec3 key=normalize(vec3(-.44,.83,.32));
    vec3 towards=normalize(vec3(.09,1.32-bed.y,-bed.z));
    float lit=sat(dot(n,key));
    float side=sat(dot(n,towards));
    float sparkle=pow(sat(dot(n,normalize(eye+key))),26.);
    float shade=(.3+.68*lit)*(.42+.78*grain+.14*pits)*(.53+.64*fractures.y);
    float cavity=1.-smoothstep(.04,.86,inner);
    float occlusion=(1.-.9*split)*cavity*cavity;
    float heat=heatAt(bed.x);
    vec3 light=energyAt(bed.x);
    float scars=fbm(rock*vec2(2.54,4.03)+8.);
    float scorch=smoothstep(.0,.74,outer+.23*scars);
    float flaky=smoothstep(.27,.76,grain*.71+layers*.47);
    float alive=smoothstep(.395,.68,scars+.115*layers);
    float glow=split*alive*(1.-smoothstep(.12,.79,outer))*cavity;
    float stratum=bell(layers-.52,.093)*flaky;
    float lip=bell(inner-.069,.127)*bell(outer,.11);
    vec3 slate=mix(vec3(.009,.011,.018),vec3(.071,.068,.078),grain);
    slate*=.62+.63*scorch;
    float grazing=pow(1.-sat(dot(n,eye)),3.);
    col=(slate*shade+vec3(.071,.079,.103)*(.63*sparkle+.22*bevel+.1*grazing))*occlusion;
    col+=light*heat*(.152*side*occlusion+.026*bevel+.018*layers)*(1.-.88*outer)*cavity;
    col*=mix(1.,.31+1.05*layers,smoothstep(.0,.31,inner));
    // After the flash, heat recedes into isolated seams in the fracture.
    float age=p-travelTime(bed.x);
    float cooling=1.-smoothstep(7.65+.54*fractures.y,8.32+1.34*scars,age);
    float emberBand=bell(inner-.16,.18)*bell(outer,.096);
    float vein=glow*(.36+.85*cooling)+emberBand*(.53*stratum+.19*bevel)*alive;
    float fresh=bell(age-launch(1.)-.075,.139)+bell(age-launch(2.)-.21,.189);
    float hot=smoothstep(-.52,2.1,bed.x)*smoothstep(3.68,4.1,p);
    vec3 warmth=mix(light,vec3(1.,.129,.019),hot*(1.-cooling)*.85);
    float flashPoint=bell(age-8.12,.035)*bell(bed.x-1.12,.45)
      +bell(age-8.39,.042)*bell(bed.x+1.64,.36)+bell(age-8.6,.028)*bell(bed.x-.18,.34);
    col+=light*flashPoint*split*2.3*cavity;
    col+=warmth*(vein*(.32+1.36*heat+.65*fresh)+lip*flaky*heat*.136);
    col+=warmth*bell(fractures.x,.142)*glow*heat*.54;
    col+=warmth*emberBand*alive*(.035+.27*cooling)*sq(flaky);
    col+=vec3(.011,.02,.034)*cavity*(.22+.78*layers)*smoothstep(0.,.34,inner);
    col+=vec3(.002,.0035,.007)*(.58+.43*cavity);
    float fade=1.-smoothstep(.11,.86,outer+.27*(grain-.5)+.12*(fractures.y-.5));
    opacity=weight*max(fade,split*(1.-smoothstep(.39,.91,outer)));
    opacity*=1.-smoothstep(.56,.96,inner);
    if(opacity<.012)discard;
    `,
    "glass",
    16,
    ground + cells + `varying vec3 bed;varying float weight;`,
  );
  banks.material.depthWrite = true;

  // Unlit dust catches the last glints where the hot lip crumbles.
  // The soft base stays rooted on each side, leaving dark gaps between jets.
  const steam = fx.flare(
    `
    float u=(id+seed.z)/22.;
    float face=mod(id,2.)*2.-1.;
    vec2 edge=bank(u,face);
    float start=edge.x>impactX?releaseTime+.06*edge.x:launch(2.)+.39+1.43*seed.y;
    float life=sat((p-start)/(.98+1.32*seed.x));
    float drift=life*(.19+seed.z*.35);
    radius=vec2(.16+.18*seed.x,.29+.21*seed.z)*(.7+life);
    pos=vec3(edge.x+drift,.08+life*(.57+.45*seed.y),edge.y+face*drift*.21);
    strength=smoothstep(0.,.26,abs(edge.y))*sin(life*tau*.5);
    strength*=1.-smoothstep(9.3,9.8,p);
    if(strength<.001)radius=vec2(0.);
    `,
    `
    float n=fbm(vec2(q.x*1.79,q.y*1.14-p*.94)+seed.xy*91.);
    float fog=smoothstep(.21,.72,n)*bell(q.x+.28*(n-.5),.45)*bell(q.y,.61);
    col=mix(vec3(.089,.118,.16),energyAt(point3.x)*.28,.42);
    opacity=.29*strength*fog*smoothstep(.004,.24,point3.y);
    `,
    22,
    ground + "varying float strength;",
  );

  // The first 72 slabs stay on the banks. Each pulse throws a separate
  // volley of chips. A few much larger slabs break loose on the final hit.
  const debris = /* glsl */ `
    float chip=step(72.,id);
    float heavy=step(222.,id);
    float side=mix(2.*mod(id,2.)-1.,1.,heavy);
    float u=mix((floor(.5*id)+seed.y)/36.,seed.y,chip);
    u=mix(u,.12+.49*(id-222.+seed.y)/18.,heavy);
    vec2 origin=bank(u,side);
    float beat=step(122.,id)+step(172.,id);
    float localTime=p-travelTime(origin.x);
    float age=localTime-mix(firstLift(),launch(beat),chip)-.035*seed.x;
    if(origin.x>impactX+.18)age=localTime+faceX*flight-releaseTime-.042*seed.x;
    // Start the foreground volley under the ink frame. The leading edge
    // of the rubble rises first, then the chunks fan out past the lens.
    age=mix(age,p-launch(2.)-.155-.043*u-.051*seed.z,heavy);
    float duration=mix(.19+.14*seed.z,.33+.41*seed.x,chip);
    float f=sat(age/mix(duration,.265+.135*seed.y,heavy));
    float rise=4.*f*(1.-f);
    float scale=smoothstep(0.,.034,age)*(1.-smoothstep(9.82,10.32,p));
    float size=mix(.081+.127*seed.x,.026+.115*sq(seed.x),chip);
    size=mix(size,.145+.212*seed.x,heavy);
    size*=1.-heavy*.38*smoothstep(.79,1.,f);
    size*=scale*sqrt(fractureScale);
    vec2 travel=vec2((seed.z-.5)*(.38+chip)+chip*.49,side*(.38*sq(seed.y)+chip*(.26+1.68*seed.z)));
    vec2 fan=vec2((u-.38)*5.5+(seed.z-.5)*2.38,2.33+seed.z);
    vec2 landing=origin+mix(travel,fan,heavy)*f*sqrt(sat(fractureScale));
    float lift=mix(.072+.24*seed.z,.45+1.67*sq(seed.x),chip);
    lift=mix(lift,.95+2.42*sq(seed.z),heavy);
    float elevation=fractureScale*rise*lift;
    float seat=scale*(1.-chip)*smoothstep(.0,.29,abs(origin.y))*(.039+.021*seed.x);
  `;

  // The soft contact patch follows the same flight as each stone. Limit
  // it to the receiving surface and let it disappear while airborne.
  const shadows = fx.strip(
    240,
    1,
    debris +
      `
    vec2 q=(uv*2.-1.)*vec2(2.34,1.67)*size;
    pos.xz=landing+spin(seed.z*tau+f*chip*4.2)*q;
    pos.y=.039;
    contactAlpha=scale*(1.-smoothstep(.015,.59,elevation));
    `,
    `
    float distanceToStone=length(st*2.-1.);
    col=vec3(.001,.0014,.003);
    opacity=.72*contactAlpha*bell(distanceToStone,.52)*(1.-smoothstep(.67,1.,distanceToStone));
    `,
    "glass",
    1,
    ground + "varying float contactAlpha;",
  );
  shadows.renderOrder = 2;

  const stones = fx.layer(
    new T.CylinderGeometry(1, 0.87, 1, 6),
    debris +
      `
    rockCoord=vec3(position.xz,position.y)*(.44+.36*seed.x)+seed*39.;
    float wobble=hash(floor(position.xz*8.+.5)+id);
    pos.xz*=.61+.67*wobble;
    pos.y+=.22*(wobble-.5);
    pos*=vec3(1.4,.32+.53*seed.z,.58+.69*seed.y)*size;
    pos.xz=spin(seed.z*tau+f*chip*4.2)*pos.xz;
    pos.xy=spin((seed.y-.5)*(.55+rise*2.)+f*chip*tau)*pos.xy;
    pos.yz=spin(side*(.07+.49*seed.x+rise*.91+chip*f*tau))*pos.yz;
    pos.xz+=landing;
    pos.y+=.19*size+elevation+seat;
    pos.y=max(.006,pos.y);
    `,
    `
    if(point3.y<.009)discard;
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    vec3 toward=normalize(vec3(.12,1.32-point3.y,-point3.z));
    vec2 q=rockCoord.xy+rockCoord.z*vec2(.59,.27);
    float grain=fbm(5.9*q);
    float strata=grain2(vec2(q.x*7.,rockCoord.z*14.+2.42*grain));
    float grainLight=.39+.84*grain+.32*strata;
    float heat=heatAt(point3.x);
    float lit=sat(dot(n,toward));
    float sky=sat(dot(n,normalize(vec3(-.44,.83,.32))));
    float edge=bell(strata-.61,.05)*grain;
    vec3 hue=energyAt(point3.x);
    float silhouette=1.-.93*step(222.,id);
    float bounce=(.014+.23*sq(lit)+.071*edge)*(1.+heat)*silhouette;
    col=vec3(.036,.044,.067)*(.18+.83*sky)*(.56+.52*seed.x)+hue*bounce*(.27+.61*heat);
    col+=hue*.026*(1.-sat(n.y))*(1.-smoothstep(.07,.24,point3.y));
    col+=hue*.19*heat*bell(strata-.5,.038)*smoothstep(.51,.79,grain);
    col*=grainLight*mix(.27,1.,smoothstep(.006,.101,point3.y));
    `,
    "solid",
    240,
    ground + "varying vec3 rockCoord;",
  );
  const spall = fallingStone(fx, ground);
  return (phase: number) => {
    spill.visible = phase > 0.46 && phase < 8.25;
    const broken =
      spill.material.uniforms.fractureScale.value > 0 &&
      phase > 1.99 &&
      phase < 10.33;
    spall.visible = broken && phase > 5.83 && phase < 9.83;
    steam.visible = broken && phase > 6.1 && phase < 9.8;
    voidWindow.visible =
      banks.visible =
      stones.visible =
      shadows.visible =
        broken;
  };
}
