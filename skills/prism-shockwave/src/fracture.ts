import * as T from "three";
import { cells, type sequence } from "../../../website/rendering/elemental";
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
   float extent=.36*smoothstep(0.,.075,localTime-firstLift())
     +.31*smoothstep(0.,.085,localTime-launch(1.))+.33*smoothstep(0.,.1,localTime-launch(2.));
   float profile=pow(max(0.,4.*u*(1.-u)),.62);
   float ledges=grain2(vec2(u*19.,side*5.));
   float chips=grain2(vec2(u*64.,side+5.));
   float bend=side*(.18*sin(11.4*u)+.086*sin(29.*u));
   return fractureScale*extent*profile*reach(x)*(.57+.48*ledges+.25*chips+bend)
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
   float after=1.-smoothstep(cutoff-.12,cutoff+.94,a);
   return .16+.71*after+1.62*pressure(a-.061)+.82*transmitted(x+2.65)*bell(a-7.62,.18);
 }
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

  // Parallax is measured in the local ground plane. Changing the slit width
  // reveals more of the same star field instead of stretching its contents.
  const skyWindow = fx.strip(
    1,
    196,
    `
    vec2 edge=bank(uv.x,uv.y*2.-1.);
    pos=vec3(edge.x,.019,edge.y);
    vec3 eye=inverse(modelViewMatrix)[3].xyz;
    sight=(edge-eye.xz)/sqrt(eye.y*eye.y+1.56);
    // Only the lips catch the passing wave. The sky is much farther away.
    edgeLight=energyAt(edge.x)*heatAt(edge.x);
    `,
    `
    vec2 plane=point3.xz;
    vec2 farSky=plane+.88*sight;
    vec2 nearSky=plane+.31*sight;
    // Drift two layers of dust past fixed constellations. Noise affects
    // density only; the sampling coordinates never twist or stretch.
    vec2 dustUV=plane+.53*sight-vec2(.043,.008)*p;
    vec2 veilUV=plane+.19*sight-vec2(.136,-.023)*p;
    float clouds=fbm(dustUV*vec2(.83,1.32)+3.14);
    float grains=fbm(dustUV*vec2(3.4,6.2)+1.81);
    float veil=fbm(veilUV*vec2(1.69,3.17)-4.16);
    float band=bell(dustUV.y+.7+.23*dustUV.x,1.02);
    float light=band*smoothstep(.29,.81,.62*clouds+.38*grains);
    float clear=1.-.82*smoothstep(.38,.76,veil);
    float dust=grain2(dustUV*43.);
    vec3 haze=mix(vec3(.09,.038,.28),vec3(.055,.31,.59),smoothstep(.28,.72,clouds));
    vec3 mist=haze*light*clear*(.29+1.09*sq(grains)+.34*sq(dust));
    mist+=vec3(.047,.023,.099)*sq(veil)*band;
    mist+=vec3(.31,.39,.56)*sq(light)*sq(dust)*clear;
    vec3 stars=vec3(.88,1.04,1.47)*starlight(farSky,15.,.18)*(.38+.74*band);
    stars+=vec3(1.24,1.36,1.63)*starlight(nearSky,5.8,1.84);
    float depth=2.*min(st.y,1.-st.y);
    float reveal=smoothstep(cutoff-.25,cutoff+.33,p);
    float shadow=smoothstep(.01,.39,depth);
    col=vec3(.001,.002,.009)+(.32+.68*reveal)*shadow*(mist+stars);
    col+=edgeLight*((1.-reveal)*(.025+.042*grains)+(.05+.23*sq(clouds))*bell(depth-.07,.17));
    opacity=smoothstep(.0,.045,fractureScale)*(1.-smoothstep(9.89,10.33,p));
    `,
    "glass",
    1,
    ground +
      /* glsl */ `
    varying vec2 sight;
    varying vec3 edgeLight;
    #ifndef IS_VERTEX
    float starlight(vec2 q,float density,float key){
      vec2 g=q*density;
      vec2 cell=floor(g);
      float k=hash(cell+key);
      vec2 center=.18+.64*vec2(hash(cell+.14),hash(cell+3.54));
      float radius=.026+.051*sq(k);
      float pixel=min(.33,.36*length(fwidth(g)));
      float w=max(radius,pixel);
      vec2 d=fract(g)-center;
      float bright=smoothstep(.96,1.,k);
      float halo=bright*(.25*bell(length(d),.16)+.52*glint(d*3.2));
      return smoothstep(.61,.98,k)*(1.42*bell(length(d),w)*sq(radius/w)+halo)
        *(.92+.08*sin(1.61*p+139.*k));
    }
    #endif
    `,
  );

  skyWindow.renderOrder = 1;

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
    float height=(.018+.105*chunk+.086*shelf)*open;
    float inner=sat(1.-uv.y*2.);
    float outer=sat(uv.y*2.-1.);
    float face=inner*min(.42,.47*width);
    float apron=outer*(.74+.65*shelf)*open;
    float profile=1.-smoothstep(.0,.49,outer);
    float ledge=(.025+.09*shelf)*sin(3.14159*inner);
    float rough=grain2(vec2(16.1*x+side,inner*5.))-.5;
    float z=edge.y+side*(apron-(ledge+.09*inner+.046*rough)*open);
    float y=.032+height*profile*(1.-inner)-face+.024*rough*open*profile;
    bed=vec3(x,y,z);
    pos=bed;
    vec3 eye=inverse(modelViewMatrix)[3].xyz;
    if(y<.032 && eye.y>.05){
      float surface=.021+.011*exp((y-.032)*6.);
      pos+=(eye-bed)*((surface-y)/(eye.y-y));
    }
    // Locate the cut in the receiver plane, not on the projected wall.
    mouth=pos.xz+(pos.xz-eye.xz)*((pos.y-.019)/max(.05,eye.y-pos.y));
    viewLocal=eye;
    weight=open;
    `,
    `
    float inner=sat(1.-st.y*2.);
    float outer=sat(st.y*2.-1.);
    if(weight<.001)discard;
    if(bed.y<.019){
      float u=sat((mouth.x+3.27)/8.75);
      float boundary=widthAt(u,mouth.y<0.?-1.:1.);
      if(abs(mouth.y)>boundary+.008)discard;
    }
    // Grain and cracks wrap from the top of a lip onto its broken side.
    vec2 rock=bed.xz+vec2(.18,.84*(id*2.-1.))*min(bed.y,.11);
    float footprint=length(fwidth(rock));
    float grain=fbm(rock*9.);
    float pits=grain2(rock*41.);
    float seamHeight=bed.y+.032*grain+.051*grain2(rock*4.);
    float layers=grain2(vec2(rock.x*4.7,seamHeight*28.));
    vec2 fractures=cell(rock*vec2(2.46,2.04)+.23*grain);
    float aa=clamp(1.17*footprint,.009,.094);
    float split=1.-smoothstep(.003,.027+aa,fractures.x);
    float bevel=bell(fractures.x-.071,.051);
    // Let the mesh supply the large facets. Fade fine roughness when
    // a pixel spans several grains instead of differentiating aliased noise.
    float micro=1.-smoothstep(.012,.066,footprint);
    vec3 n=normalize(cross(dFdx(bed),dFdy(bed)));
    vec3 bump=vec3(2.*grain-1.,layers-.5,2.*pits-1.);
    n=normalize(n+(.1+.23*micro)*bump);
    vec3 eye=normalize(viewLocal-bed);
    vec3 key=normalize(vec3(-.44,.83,.32));
    vec3 towards=normalize(vec3(.09,1.32-bed.y,-bed.z));
    float lit=sat(dot(n,key));
    float side=sat(dot(n,towards));
    float sparkle=pow(sat(dot(n,normalize(eye+key))),26.);
    float shade=(.28+.68*lit)*(.45+.81*grain+.21*pits)*(.47+.68*fractures.y);
    float occlusion=(1.-.83*split)*(1.-.88*inner);
    float heat=heatAt(bed.x);
    vec3 light=energyAt(bed.x);
    float seam=bell(inner-.18,.32)*bell(outer,.11);
    float strength=smoothstep(.18,.79,grain+.24*layers);
    float ember=split*(.21+.79*strength)*(1.-smoothstep(.1,.79,outer));
    float core=ember*(.81+.49*inner)+seam*strength*.24;
    vec3 slate=mix(vec3(.012,.017,.028),vec3(.068,.074,.095),grain);
    col=(slate*shade+vec3(.07,.084,.108)*(sparkle+.33*bevel))*occlusion;
    col+=light*heat*(.17*side*occlusion+.075*bevel+.032*layers)*(1.-.84*outer);
    col*=mix(1.,.4+.93*layers,smoothstep(.0,.26,inner));
    col+=(light+vec3(.057,.047,.083))*(.32+1.41*heat)*core*(1.-.87*inner);
    col+=mix(tint,hotTint,grain)*.056*bell(inner-.64,.24)*layers;
    col+=light*heat*.31*bell(fractures.x,.12)*strength*seam;
    float fade=1.-smoothstep(.11,.86,outer+.27*(grain-.5)+.12*(fractures.y-.5));
    opacity=weight*max(fade,split*(1.-smoothstep(.39,.91,outer)));
    opacity*=1.-smoothstep(.68,1.,inner);
    if(opacity<.012)discard;
    `,
    "glass",
    10,
    ground +
      cells +
      `
    varying vec3 bed,viewLocal;
    varying vec2 mouth;
    varying float weight;`,
  );
  banks.material.depthWrite = true;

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
    size*=scale*sqrt(fractureScale);
    vec2 travel=vec2((seed.z-.5)*(.38+chip)+chip*.49,side*(.38*sq(seed.y)+chip*(.26+1.68*seed.z)));
    vec2 fan=vec2((u-.38)*5.5+(seed.z-.5)*2.38,2.33+seed.z);
    vec2 landing=origin+mix(travel,fan,heavy)*f*sqrt(sat(fractureScale));
    float lift=mix(.072+.24*seed.z,.45+1.67*sq(seed.x),chip);
    lift=mix(lift,.95+2.42*sq(seed.z),heavy);
    float elevation=fractureScale*rise*lift;
    float seat=scale*(1.-chip)*smoothstep(.0,.29,abs(origin.y))*(.037+.048*seed.x);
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
    col+=hue*.034*(1.-sat(n.y))*(1.-smoothstep(.07,.24,point3.y));
    col+=hue*.31*heat*bell(strata-.5,.038)*smoothstep(.51,.79,grain);
    col*=grainLight*mix(.27,1.,smoothstep(.006,.101,point3.y));
    `,
    "solid",
    240,
    ground + "varying vec3 rockCoord;",
  );
  return (phase: number) => {
    spill.visible = phase > 0.46 && phase < 8.25;
    const broken =
      spill.material.uniforms.fractureScale.value > 0 &&
      phase > 1.99 &&
      phase < 10.33;
    skyWindow.visible =
      banks.visible =
      stones.visible =
      shadows.visible =
        broken;
  };
}
