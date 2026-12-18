export const terrainGLSL = /* glsl */ `
float terrain(vec2 p) {
  float hills = 2.6*sin(.087*p.x+.036*p.y+.4)*sin(.113*p.y-.4)
              + 1.45*sin(.092*p.y-.05*p.x-.3)+.57*sin(.156*p.x+.194*p.y);
  return hills*smoothstep(4.,27.,length(p));
}
`;

// Ground and grass share the same world-space weather and burn field.
export const burnGLSL = /* glsl */ `
uniform sampler2D scarMap;
uniform vec4 scarWindow, bladeLight, fireCenter;
uniform float shimmer;
uniform vec3 emberColor;
uniform float cutStubble, fireLight;
vec4 scarsAt(vec2 p) {
  if(scarWindow.w==0.) return vec4(0.);
  vec2 uv=(p-scarWindow.xy)*scarWindow.z;
  // Glow extends to the texture border. Never smear it over distant
  // terrain when a burning cell reaches the edge of the moving window.
  if(max(abs(uv.x-.5),abs(uv.y-.5))>=.5)return vec4(0.);
  return texture2D(scarMap,uv);
}
vec3 scorch(vec3 rgb, vec2 p, vec4 s, float h) {
  vec2 d=p-bladeLight.xy;
  float light=bladeLight.w*max(0.,1.-dot(d,d)*.64);
  vec3 ash=vec3(.029,.019,.024)*(.55+h);
  if(s.g>0.) {
    #ifdef GROUND_SCARS
      // The near grid follows the eye. Sample char in fixed world space
      // and filter the high frequencies before they become sub-pixel.
      float coal=groundCoal;
    #else
      float coal=fract(43.33*fract(dot(floor(p*22.),vec2(.06711,.005837))));
    #endif
    ash*=.58+.77*coal;
    // Keep pinpoints of heat on the filtered ground, not on moving, subpixel stubble.
    #ifdef GROUND_SCARS
      ash+=emberColor*smoothstep(.8,1.,coal)*s.g*s.g*.36;
    #endif
  }
  return mix(rgb,ash,s.g)+emberColor*(fireLight*(s.b*(.89+.34*h)+s.a*.32)+light*light*.26);
}
`;

export const field = /* glsl */ `
${burnGLSL}
uniform float clock, strength, grassHeight, grassWidth, grassCurl, gustScale;
uniform float seasonMix, grassContrast, grassAO, bladeSpecular, cloudShade, canopyShade, mist;
uniform vec3 solarTint, rootColor, tipColor, dryRoot, dryTip;
uniform float flutter, glow, grassDry, pushRadius, pushForce;
uniform vec2 flow;
uniform vec2 daylight;
uniform vec3 sun;
// xy: world XZ. z: radius squared. w: pressure. Only contact darkening
// belongs to the trail. Airborne poses still cast a full silhouette.
uniform vec4 trail[4];
float footShade(vec2 p) {
  vec2 d=p-trail[0].xy;
  float contact=1.-smoothstep(.0,.56,dot(d,d));
  return 1.-trail[0].w*.33*contact;
}
uniform sampler2D landscapeNoise;
varying vec3 radiance;
#ifdef DEFORMED_VIEW
varying vec3 viewPoint;
#endif
void projectField(vec3 world) {
  vec4 p=viewMatrix*vec4(world,1.);
  // Refract the background foliage above the local heat column without
  // copying the entire framebuffer or adding a post-processing pass.
  if(fireCenter.w>0. && shimmer>0.) {
    vec3 fire=(viewMatrix*vec4(fireCenter.xyz,1.)).xyz;
    if(p.z<fire.z && fire.z<-.25) {
      vec2 q=p.xy*(fire.z/p.z)-fire.xy;
      float haze=(1.-smoothstep(.18,1.,dot(q*q,vec2(.14,.36))))*smoothstep(.0,.85,fire.z-p.z);
      if(haze>0.) p.x+=haze*fireCenter.w*.012*sin(q.y*29.-shimmer*13.+q.x*6.)*(p.z/fire.z);
    }
  }
  #ifdef DEFORMED_VIEW
    viewPoint=p.xyz;
  #endif
  gl_Position=projectionMatrix*p;
}
${terrainGLSL}
vec3 horizon(vec3 ray) {
  float glow = pow(max(0.,dot(normalize(ray.xz+vec2(.00001)),normalize(sun.xz))),6.);
  return mix(vec3(.246,.514,.72),vec3(1.38,.84,.39),glow)*daylight.y;
}
vec3 aerial(vec3 rgb, vec3 world) {
  vec3 v = world-cameraPosition;
  float d = length(v);
  float haze = smoothstep(31.,153.,d);
  vec3 air = mix(vec3(.11,.293,.36)*daylight.y,horizon(v),haze);
  return mix(rgb,air,1.-(1.-haze)*exp(-.005*d*mist));
}
#ifdef CUTOUT
uniform float _WindNoiseStrength;
uniform vec4 _Wind;
uniform sampler2D _NoiseMap;
uniform vec3 _Color;
#endif

// x: bending load, y: transverse eddy, z: light, w: species variation.
// Evaluate at the root, before blade deformation, in every geometry tier.
vec4 windAt(vec2 p, float t, float elevation) {
  vec2 fieldUV=p*vec2(.012,.016);
  vec4 field=texture2D(landscapeNoise,fieldUV);
  vec3 weather=texture2D(landscapeNoise,fieldUV-t*.036*flow).rgb;
  float pressure=weather.r;
  #ifdef CUTOUT
    pressure=mix(pressure,texture2D(_NoiseMap,p*.031-t*.07*flow).r,clamp(_WindNoiseStrength*.04,0.,.8));
  #endif

  // The slow weather layer bends and breaks up the faster parcels.
  // Advection is in wind coordinates: no infinite parallel wave fronts.
  vec2 crosswind=vec2(-flow.y,flow.x);
  vec2 q=vec2(dot(p,flow),dot(p,crosswind))/gustScale;
  q.x-=t*2.97;
  q+=vec2(6.7,4.0)*(weather.gb-.5)+vec2(.42*elevation,1.5*(field.b-.5));
  // Sample obliquely to avoid following texture rows. A fixed 64x64 mip
  // filters sub-tuft noise and keeps the force independent of the viewer.
  vec2 parcelUV=mat2(.847,.532,-.532,.847)*(q*vec2(.081,.040))+vec2(.37,.83);
  vec3 parcel=textureLod(landscapeNoise,parcelUV,2.).rgb;
  float eddy=clamp(3.1*(parcel.b-.5)+1.36*(weather.b-.5),-1.,1.);
  float exposure=clamp(1.+.052*elevation,.8,1.22);
  float gust=dot(parcel-.5,vec3(.48,3.3*(weather.b-.5),.45))+.52*(weather.g-.5);
  #ifdef CUTOUT
    gust+=.52*(pressure-weather.r);
  #endif
  float front=(.024+1.01*smoothstep(-.157,.172,gust))*exposure;
  float crossLoad=eddy*(.48+.52*front);
  float cloud=smoothstep(.31,.76,mix(field.r,pressure,.42*min(strength,1.)));
  // Tree silhouettes are local; only the weather repeats outside the valley.
  float cover=field.a*(1.-smoothstep(31.,41.,max(abs(p.x),abs(p.y))));
  return vec4(front,crossLoad,mix(.52,cloud,cloudShade)-cover*canopyShade,field.g);
}
vec3 meadowColor(vec4 air,float variation,float h,float facing) {
  float dry=clamp(((air.w-.49)*1.26+(variation-.5)*.34)*grassContrast+.31+grassDry,0.,1.);
  vec3 low=mix(rootColor,dryRoot,dry);
  vec3 high=mix(tipColor,dryTip,dry);
  vec3 base=mix(low,high,h*h);
  float wind=air.x*strength;
  float sunlit=max(.035,.36+.64*air.z)*(.55+1.35*wind);
  vec3 sky=vec3(.24,.43,.62)*daylight.y;
  vec3 direct=solarTint*vec3(1.41,1.26,.81)*sunlit*daylight.x;
  vec3 color=base*(sky+direct*(.51+.71*facing));
  color += vec3(.94,.90,.25)*h*h*sunlit*(.02+.18*facing)*glow*daylight.x;
  #ifdef CUTOUT
    color*=mix(vec3(1.),_Color*vec3(2.41,1.13,3.3),.43);
  #endif
  return color*(1.+.55*(1.-grassAO)*(1.-h));
}
`;

export const travelerShadow = /* glsl */ `
#include <common>
#include <shadowmap_pars_fragment>
float travelerVisibility() {
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow s = directionalLightShadows[0];
    return getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity,
      s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[0]);
  #else
    return 1.;
  #endif
}
`;

export const bladeVertex =
  field +
  /* glsl */ `
// position: anchored root XZ and blade height. shape: side, weight, yaw, seed.
#ifdef INTERACTIVE
  #include <shadowmap_pars_vertex>
#endif
attribute vec4 shape;
uniform vec4 sphereContact, cutWave;
uniform vec3 reach;
uniform float compactField;
varying vec2 bladeUV;
vec3 pressure(vec2 p,vec4 touch) {
  vec2 d=p-touch.xy;
  float d2=dot(d,d);
  float w=pushForce*touch.w*(1.-smoothstep(.01,max(touch.z*pushRadius*pushRadius,.02),d2));
  return vec3(d*inversesqrt(.02+d2)*w,w);
}
// Project onto each short section of the curved trail. This avoids
// disconnected footprints when the character sprints at a low frame rate.
vec3 furrow(vec2 p, vec4 a, vec4 b) {
  vec2 d=b.xy-a.xy;
  float along=clamp(dot(p-a.xy,d)/max(.0001,dot(d,d)),0.,1.);
  return pressure(p,mix(a,b,along));
}
void main() {
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
    m=modelMatrix*instanceMatrix;
  #endif
  vec2 p=(m*vec4(position.x,0.,position.z,1.)).xz;
  float distanceToEye=distance(cameraPosition.xz,p);
  float height=position.y*grassHeight;
  float midOnly=step(.5-.375*compactField,uv.x);
  #ifdef BLOSSOM
    height*=1.-smoothstep(10.,18.,distanceToEye);
  #elif !defined(BENCH_CLUMP)
    // The same tier is stored on all vertices of a blade. Fade out the
    // extra anchors before switching to the coarser tile.
    float fade=smoothstep(reach.x-3.,reach.x+1.,distanceToEye)*step(1.5,uv.x)
             + smoothstep(reach.y-4.,reach.y+1.,distanceToEye)*midOnly*(1.-step(1.5,uv.x));
    height*=(1.-fade)*(1.-smoothstep(reach.z-12.,reach.z,distanceToEye));
  #endif
  #ifndef BENCH_CLUMP
    // A fully faded stem needs neither a noise fetch nor a lighting pass.
    if(height<=0.) {
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
  #endif
  float seed=shape.w;
  // A tile changes geometry at the second LOD boundary. Both sides
  // must sample the same world-space burn field, including distant tufts.
  #if defined(INTERACTIVE) || defined(DISTANT_TUFT)
    vec4 patchState=scarsAt(p);
    float clipped=1.-patchState.r*(1.-cutStubble*(.73+.54*seed));
    height*=min(clipped,1.-patchState.g*(.94-.085*seed));
    #ifdef BLOSSOM
      if(max(patchState.r,patchState.g)>.2) {gl_Position=vec4(2.,2.,2.,1.);return;}
    #endif
  #endif
  float h=shape.y;
  float gustTime=clock;
  float elevation=terrain(p);
  vec4 air=windAt(p,gustTime,elevation);
  float power=strength;
  float spring=sin(4.16*gustTime+air.y*3.8+seed*6.28-h*.88);
  float tremor=flutter*sin(seed*84.+gustTime*(5.4+seed*2.)-h*1.21);
  float bend=(.06+1.03*air.x+.09*air.y+.094*spring+.085*tremor*h)*power;
  #ifdef CUTOUT
    bend*=1.+.12*clamp(_Wind.y,-2.,2.)*h;
  #endif
  float angle=shape.z+m[3].x*.73+m[3].z*.91;
  vec2 side=vec2(cos(angle),sin(angle));
  vec2 across=vec2(-side.y,side.x);
  vec2 lean=across*(.085+.22*seed)*grassCurl+flow*bend;
  lean+=vec2(-flow.y,flow.x)*power*(.32*air.y+.054*spring);
  float crush=0.;
  float travelerPressure=0.;
  #ifdef INTERACTIVE
    vec3 brush=pressure(p,sphereContact);
    vec2 delta=p-trail[0].xy;
    if (trail[0].w>0. && dot(delta,delta)<25.) {
      vec3 f=furrow(p,trail[0],trail[1]);
      vec3 g=furrow(p,trail[1],trail[2]);
      vec3 j=furrow(p,trail[2],trail[3]);
      f=f.z>g.z?f:g;
      f=f.z>j.z?f:j;
      travelerPressure=f.z;
      brush=brush.z>f.z?brush:f;
    }
    if(cutWave.w>0.){
      vec2 outward=p-cutWave.xy;
      float d2=dot(outward,outward);
      if(d2<10.){
        float radius=sqrt(.001+d2);
        float ripple=1.-smoothstep(.02,.53,abs(radius-cutWave.z));
        lean+=outward/radius*(1.58*cutWave.w*ripple);
      }
    }
    lean+=brush.xy*1.14;
    crush=brush.z;
  #endif
  // Shorten the vertical projection as the blade bows. Roots never move.
  float curve=h*(.22+.78*h);
  vec2 sweep=lean*curve;
  float lengthScale=inversesqrt(1.+dot(lean,lean)*.86);
  vec3 world=vec3(p.x,elevation,p.y);
  world.xz+=height*sweep*lengthScale;
  world.y+=height*h*mix(1.,lengthScale,curve)*(1.-.44*crush*h);
  float width=((.009+.012*seed)+min(.039,distanceToEye*.00145))*grassWidth;
  // One triangle carries a whole tuft beyond the mid tier. Expand only
  // persistent anchors so retiring stems cannot leave visible bands.
  float clump=smoothstep(reach.y-6.,reach.y+2.,distanceToEye)*(1.-midOnly);
  width*=1.+clump*(.32*compactField+.48+smoothstep(25.,65.,distanceToEye)*.61);
  #ifdef CUTOUT
    width*=mix(mix(1.12,2.82,step(.83,seed)),1.,clump);
  #endif
  vec2 right=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x)+vec2(.0001));
  float facing=dot(side,right);
  #if defined(INTERACTIVE) || defined(DISTANT_TUFT)
    // Do not flip a charred silhouette at the grazing-angle sign change.
    side=mix(side*clamp(facing*6.,-1.,1.),right,patchState.g);
  #else
    side*=facing<0.?-1.:1.;
  #endif
  world.xz+=mix(side,right,.53+.42*clump)*width*shape.x;
  #if defined(INTERACTIVE) && defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(world,1.);
  #endif
  float sheen=.07+.36*abs(dot(side,sun.xz))+.44*bend+.09*spring*power;
  vec3 color=meadowColor(air,seed,h,sheen);
  float back=clamp(dot(normalize(world-cameraPosition),sun),0.,1.);
  float lobe=clamp(back+.12*sheen,0.,1.);
  lobe*=lobe; lobe*=lobe;
  color+=solarTint*bladeSpecular*lobe*lobe*h*max(0.,air.z)*daylight.x*.26;
  color+=solarTint*vec3(.97,.86,.19)*glow*pow(back,7.)*h*h*max(0.,.04+.27*air.z)*(.15+1.05*abs(bend))*daylight.x;
  #ifdef BLOSSOM
    vec3 petal=mix(vec3(1.9,.95,.095),vec3(1.85,1.78,1.45),step(.38,seed));
    color=mix(color,petal*(.52*daylight.y+.65*max(0.,air.z)*daylight.x),step(.85,h));
  #endif
  color*=(.71+.51*seed)*(1.-.7*crush+.38*travelerPressure);
  #ifdef INTERACTIVE
    color=mix(color,color*vec3(.67,.74,.43),patchState.r);
    color*=footShade(p);
  #endif
  // Fade out sub-pixel contrast before the last LOD meets the grassy slope.
  float distant=smoothstep(reach.y,reach.z,distanceToEye);
  float canopy=mix(.46+.39*h,.76,distant);
  color=mix(color,meadowColor(air,.53,canopy,.29+.44*air.x*strength),clump*(.55+.32*distant));
  // The healthy canopy blend must not wash out ash on distant hills.
  #if defined(INTERACTIVE) || defined(DISTANT_TUFT)
    color=scorch(color,p,patchState,h);
  #endif
  radiance=aerial(color,world);
  bladeUV=vec2(.47+mix(.070,.465,step(.83,seed))*sign(shape.x),h*.86+.026);
  #ifdef DISTANT_TUFT
    bladeUV=vec2(shape.x/1.24,h);
  #endif
  projectField(world);
}
`;

export const bladeFragment = /* glsl */ `
#ifdef INTERACTIVE
  ${travelerShadow}
#endif
varying vec3 radiance;
#ifdef DISTANT_TUFT
  varying vec2 bladeUV;
#endif
#ifdef CUTOUT
  uniform sampler2D _MainTex;
  uniform float _Cutoff;
  varying vec2 bladeUV;
#endif
void main(){
  vec3 c=radiance;
  #ifdef CUTOUT
    vec4 sampleColor=texture2D(_MainTex,bladeUV,-1.);
    if(sampleColor.a<_Cutoff) discard;
    c*=.86+.65*sampleColor.rgb;
  #endif
  #ifdef DISTANT_TUFT
    // Filter the inner blades analytically. No discard, alpha layers or
    // texture lookups in the most numerous tier.
    float u=bladeUV.x*3.4+bladeUV.y*.46;
    float resolved=1.-smoothstep(.24,.86,fwidth(u));
    c*=1.+resolved*.19*sin(6.283*u);
  #endif
  #ifdef INTERACTIVE
    c *= travelerVisibility();
  #endif
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
