import { textileGLSL } from "../catalog/textile";
import { bindQuinnUniforms, quinnMapGLSL, type QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import { brickFunctions, brickSurface } from "./brick-relief";
import { brilliantPlanes } from "../catalog/brilliant-cut";
import { diamondOptics, diamondSurface } from "./diamond";
import * as T from "three";
import type { UrpEntry, UrpKernel } from "./catalog";
import { waterContactField } from "../water-impulses";
import { bindStudioEnvironment, studioEnvironmentGLSL } from "../catalog/environment-sampling";

export type Controls = {
  fillLight?: {value:number};
  strokeFade?: {value:number};
  patchSize?: {value:number}; patchRoughness?: {value:number};
  roughnessBias?: {value:number}; metalBias?: {value:number};
  mirrorSize?: {value:number}; mirrorElevation?: {value:number};
  surfaceLight: {value:number};
  boltForks?: {value:number};
  boltWidth: {value:number};
  boltRate: {value:number};
  lampHeight: {value:number};
  patternScale: {value:number};
  amount: { value: number };
  clock: { value: number };
  dataMap: { value: T.Texture | null };
  detailNormal?: { value: T.Texture };
  iceTint?: { value: T.Color };
  reflectionStrength?: { value: number };
  fresnelPower?: { value: number };
  crackIntensity?: { value: number };
  detailScale?: { value: number };
  normalStrength?: { value: number };
  refractionRatio?: { value: number };
  contactPoints?: { value: T.Vector4[] };
  tileCenter?: { value: T.Vector2 };
  lastDrop?: { value: number };
  polarCenter?: { value: T.Vector2 };
};
export const shaderLibrary = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float field(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=i.xy+vec2(35.,19.)*i.z;return mix(noise(a+f.xy),noise(a+vec2(35.,19.)+f.xy),f.z);}
float fb(vec3 p){return .55*field(p)+.28*field(p*2.03+7.1)+.13*field(p*4.13+2.8)+.04*field(p*8.3);}
float vor(vec2 p){vec2 c=floor(p),f=fract(p);float a=9.,b=9.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 o=vec2(float(i),float(j));vec2 h=o+.2+.6*vec2(hash(c+o),hash(c+o+17.))-f;float d=dot(h,h);if(d<a){b=a;a=d;}else{b=min(b,d);}}return sqrt(b)-sqrt(a);}
vec3 sky(vec3 r){vec3 c=mix(vec3(.045,.07,.12),vec3(.24,.35,.52),r.y*.5+.5);c+=vec3(1.9,1.5,1.1)*pow(max(0.,dot(r,normalize(vec3(-.5,.7,.25)))),22.);c+=vec3(.7,1.05,1.5)*pow(max(0.,dot(r,normalize(vec3(.8,.1,-.2)))),56.);return c;}
float ring(vec2 p,float t){float inv=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 g=floor(p)+vec2(float(i),float(j));float seed=hash(g);vec2 d=p-g-vec2(seed,hash(g+17.));float ph=fract(t*.55+seed);float r=length(d)-ph*.9;inv+=sin(r*52.)*exp(-95.*r*r)*(1.-ph)*smoothstep(0.,.12,ph);}return inv;}
`;
const bodies: Partial<Record<UrpKernel, string>> = {
  stocking: `
    float nv=clamp(abs(dot(n,v)),0.,1.);
    float wrap=smoothstep(-.4,1.,dot(n,l));
    vec3 skin=vec3(.72,.35,.20)*(.26+.8*wrap);
    // Preview primitives stand on y=0 and extend to 2.4. Let the top of the
    // sample show the bare base, with a ribbed welt below it.
    float below=1.79-p.y;
    float aa=max(.001,.65*fwidth(below));
    float cover=smoothstep(-aa,aa,below);
    float welt=1.-smoothstep(.21-aa,.21+aa,below);
    float piping=1.-smoothstep(.009,.009+aa,abs(abs(below-.105)-.084));
    float stretch=smoothstep(.18,.56,below)*(1.-smoothstep(.65,1.12,below));
    float course=uv.y*49.+1.8*stretch;
    vec2 threads=vec2(uv.x*52.+course,uv.x*52.-course)*weaveScale;
    vec2 fibers=cos(threads*6.2831853)*(1.-smoothstep(.22,.56,fwidth(threads)));
    float knit=.5*(fibers.x+fibers.y);
    float rib=cos(uv.x*603.1858)*(1.-smoothstep(.22,.56,fwidth(uv.x)*96.));
    float density=amount*cover*(.94+(.41+.33*stretch)*knit+1.7*welt+.25*welt*rib-.21*stretch);
    float transmission=exp(-density/(.12+.86*nv));
    vec3 warp=normalize(vec3(-n.z,.0001,n.x));
    float spec=pow(max(0.,1.-pow(abs(dot(warp,h)),2.)),44.);
    float sheen=pow(max(dot(n,h),0.),13.)*(.06+.04*knit);
    sheen+=spec*(.12+.061*knit)*smoothstep(.18,.92,nv);
    float seam=1.-smoothstep(.004,.009+aa,abs(below-.225));
    float trim=welt*(.5+.5*rib)*(.5+.5*cos(below*127.));
    vec3 yarn=vec3(.021,.012,.024)*(.42+.9*wrap)
      +vec3(.59,.69,.93)*silkLuster*(sheen+.064*piping+.046*pow(1.-nv,3.))
      +vec3(.065,.036,.034)*(trim+.72*seam);
    col=mix(yarn,skin,transmission);`,
  diamond: diamondSurface,
  glint: `if (VARIANT == 0) {
    vec3 dp1 = dFdx(w), dp2 = dFdy(w);
    vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
    vec3 tangent = normalize(dp1*duv2.y - dp2*duv1.y + vec3(.0000001));
    vec3 bitangent = normalize(cross(n,tangent));
    vec2 detail = texture2D(dataMap,uv*10./patternScale).rg*2.-1.;
    vec3 facet = normalize(n + normalize(tangent*detail.x + bitangent*detail.y + n*sqrt(max(0.,1.-dot(detail,detail)))));
    float phase = (1.-dot(v,facet))*1.5;
    vec3 hue = clamp(vec3(abs(phase*6.-3.)-1.,2.-abs(phase*6.-2.),2.-abs(phase*6.-4.)),0.,1.);
    vec2 grain=uv*vec2(230.,128.)/patternScale;
    float seed=hash(floor(grain));
    float sparkle=1.-smoothstep(.05,.17+.32*seed,length(fract(grain)-.5));
    col = pow(hue,vec3(2.2)) * pow(max(dot(facet,h),0.),46.) * amount
        * (.18+sparkle*(1.+6.*seed*seed));
  } else {
    vec2 cellUV = uv*vec2(104.,72.)/patternScale, cell = floor(cellUV), f = fract(cellUV), side = sign(f-.5);
    vec3 directLight = vec3(0.,0.,1.);
    float nh = dot(n,normalize(v+directLight));
    col = vec3(0.);
    for (int j=0;j<4;j++) {
      vec2 offset = vec2(j>=2?side.x:0., j%2==1?side.y:0.);
      vec2 key = (cell+offset)*.001;
      float product = key.x*key.y, sum = key.x+key.y;
      float r = fract(fract((product*.4+sum*.6)*2611.1409+5.381)*63.780998);
      float y = fract(fract(product*sum*2611.1409+5.381)*63.780998);
      vec2 dist = (f-vec2(r,y)-offset)/max(r,.0001);
      float mask = step(r,.82)*max(1.-3.*dot(dist,dist),0.);
      float ndh = 2.*abs(fract(r*1.84+nh)-.5);
      float denom = 1.-.99*ndh*ndh;
      float spec = min(.01/(3.14159265*denom*denom),100.);
      #ifdef FIXED_HUES
        float hue = fract(fract((product*.7+sum*.3)*3571.3917+9.173)*47.524);
      #else
        float hue = fract(dot(n,v)+r);
      #endif
      vec3 rgb = clamp(abs(fract(hue+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);
      float ribbon = exp(-11.*pow(abs(dot(n-h,normalize(vec3(.7,.7,.16)))),2.));
      col += rgb * (spec + ribbon*(.11+1.8*pow(ndh,3.))) * mask;
    }
    col *= abs(dot(n,directLight)) * amount * 2.;
  }
  // The flakes sit under a clear coat. Give the unlit side a discernible
  // silhouette even at zero sparkle, without changing the two hue modes.
  float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),3.);
  vec3 lacquer=mix(vec3(.005,.006,.024),vec3(.034,.017,.082),lit);
  vec3 refl=reflect(-v,n);
  float arc=dot(refl,normalize(vec3(.77,.43,.26)));
  float wrap=exp(-24.*abs(arc-.45))+.54*exp(-39.*abs(arc-.33));
  float flash=pow(max(dot(n,h),.0),82.);
  col*=1.+glintSpread*(.33+1.8*wrap);
  col+=lacquer*lit+sky(refl)*vec3(.038,.055,.10)*(.24+.76*rim)
       +vec3(.042,.084,.16)*rim+glintSpread*amount*(vec3(.13,.17,.36)*wrap+vec3(.75,.86,.96)*flash);`,
  hex: `
    vec2 a=(uv-.5)*7./patternScale;
    vec2 tile=vec2(1.,1.7320508);
    vec2 q=mod(a,tile)-tile*.5,r=mod(a+tile*.5,tile)-tile*.5;
    vec2 g=dot(q,q)<dot(r,r)?q:r;
    vec2 axis=mix(vec2(1.,0.),vec2(.5,.8660254),step(abs(g.x),dot(abs(g),vec2(.5,.8660254))));
    float edge=.5-dot(abs(g),axis);
    float id=hash(floor((a-g)*2.+.1));
    float aa=max(.001,.55*dot(fwidth(a),axis));
    float gap=.009+.052*amount;
    float plate=smoothstep(gap-aa,gap+aa,edge);
    float bevel=1.-smoothstep(gap+.01,gap+.064+aa,edge);
    vec3 U=normalize(iT.xyz);
    vec3 V=cross(n,U)*iT.w;
    vec2 tilt=axis*sign(g)*bevel*.62+g*.13;
    vec3 facet=normalize(n+U*tilt.x+V*tilt.y);
    float spec=pow(max(dot(facet,h),0.),38.);
    float groove=1.-smoothstep(.005,.005+aa,abs(edge-gap-.087));
    vec3 metal=mix(vec3(.012,.027,.058),vec3(.045,.13,.17),id);
    metal*=.27+.82*max(0.,dot(facet,l));
    metal+=vec3(.44,.71,.88)*(spec+.21*bevel*max(0.,dot(facet,l)));
    metal*=1.-.61*groove;
    float bevelGlint=1.-smoothstep(.003,.004+aa,abs(edge-gap-.034));
    metal+=vec3(.14,.29,.33)*bevelGlint*max(0.,dot(facet,l));
    vec3 cyan=hexGlow*mix(vec3(.014,.32,1.28),vec3(.036,.91,.83),.25+.75*uv.y)*(.42+.74*id);
    col=mix(cyan,metal,plate)+cyan*.18*exp(-22.*abs(edge-gap));`,
  ice: `float fres=pow(clamp(1.-abs(dot(n,v)),0.,1.),fresnelPower);
 vec3 tangent=normalize(dFdx(w)+vec3(.00001)),bitangent=normalize(cross(n,tangent)+vec3(.00001));
 vec3 viewTS=vec3(dot(v,tangent),dot(v,bitangent),dot(v,n));
 float layers=0.;
 if(VARIANT==0){
   for(int i=0;i<5;i++){float z=float(i)/4.;vec2 offset=viewTS.xy/(.35+abs(viewTS.z))*.2*z*amount;
     float crack=vor(uv*vec2(5.,3.)*detailScale+offset+z*.23);layers+=exp(-57.*crack)*(1.-z*.6)*.32;}
 }else{
   vec2 gu=dFdx(uv), gv=dFdy(uv); vec3 dp=dFdx(w),dq=dFdy(w);
   float winding=sign(gu.x*gv.y-gu.y*gv.x);
   vec3 t=normalize((dp*gv.y-dq*gu.y)*winding+vec3(.000001));
   vec3 b=normalize((dq*gu.x-dp*gv.x)*winding+vec3(.000001));
   vec3 vt=vec3(dot(v,t),dot(v,b),dot(v,n));
   vec3 nf=texture2D(detailNormal,uv*detailScale).rgb*2.-1.;
   nf=normalize(vec3(nf.xy*normalStrength,nf.z));
   vec3 r=reflect(-vt,normalize(mix(nf,vec3(0.,0.,1.),.951)));
   // Limit the offset at grazing angles so the far side does not turn into
   // a rapidly scrolling texture when the eye crosses a bevel.
   vec2 dir=r.xy*inversesqrt(.08+r.z*r.z);
   float inner=texture2D(dataMap,uv*detailScale+dir*(500./1024.)*amount).r;
   float outer=texture2D(dataMap,uv*5.*detailScale+dir*(.647/1024.)).r;
   vec3 nn=normalize(t*nf.x+b*nf.y+n*nf.z);
   float path = 1./max(.35,abs(dot(nn,v)));
   vec3 absorption = exp(-vec3(2.3,.83,.38)*path);
   vec3 refracted = sky(refract(-v,nn,refractionRatio))*absorption;
   vec3 body = vec3(.004,.047,.116)*(1.-absorption) + refracted;
   float middle=texture2D(dataMap,uv*1.94*detailScale+dir*.24*amount+vec2(.14,.24)).r;
   float strata=sin(14.*p.y+3.2*nf.x+2.71*nf.y);
   body+=vec3(.014,.054,.061)*(.54+.46*strata)*smoothstep(-.1,.58,p.y);
   float veins = (inner*.77+middle*.29+outer*.23)*crackIntensity;
   vec3 fractures = mix(vec3(.14,.65,1.5),vec3(1.6,3.7,4.6),smoothstep(.08,.38,veins));
   vec3 reflected = sky(reflect(-v,nn));
   col = body + veins*fractures*(.38+.62*max(dot(nn,l),0.))
     + reflectionStrength*(reflected*(.042+.42*fres)+vec3(.105,.22,.32)*fres);
 }
 if(VARIANT==0)col=mix(vec3(.028,.13,.23),vec3(.36,.84,.98),min(1.,layers*crackIntensity))*lit+vec3(.47,.75,1.)*fres+sky(reflect(-v,n))*.12*reflectionStrength;
 col*=iceTint;`,

  polar: `vec2 a=uv-polarCenter;vec2 polar=vec2(atan(a.y,a.x)/6.283185+.5,length(a)*2./patternScale);float band=.5+.5*cos(6.283*(polar.x*(3.+floor(amount*12.))+polar.y*(VARIANT==0?2.:5.)));col=mix(vec3(.035,.06,.14),vec3(.20,.80,.76),smoothstep(.3,.72,band))* (.66+.34*cos(12.*polar.y));`,
  bands: `vec3 armor=vec3(1.);
 float gloss=18.,ao=1.;
 #ifdef QUINN_MAPS
 {
   vec3 normalTS;
   quinnInputs(uv,armorSlot,armor,normalTS,gloss,ao);
   vec3 t=normalize(iT.xyz-n*dot(n,iT.xyz));
   n=normalize(mat3(t,cross(n,t)*iT.w,n)*normalTS);
 }
 #endif
 float levels=2.+floor(amount*7.),diffuse=clamp(dot(n,l)*.5+.5,0.,.999);
 float band=floor(diffuse*levels)/max(levels-1.,1.);
 if(VARIANT==2){
   float nl=dot(n,l);
   float pixel=max(.002,fwidth(nl)*.65);
   float shadow=smoothstep(.20-pixel,.20+pixel,nl);
   float spec=smoothstep(.59,.66,pow(max(dot(n,h),0.),gloss));
   vec3 diffuseColor=armor*mix(vec3(.046,.035,.137),vec3(.85,.406,.19),clamp(band*.53+shadow*.47,0.,1.));
   float contour=smoothstep(.63,.79,1.-abs(dot(n,v)))*(.28+.72*max(n.x,0.));
   diffuseColor+=bandRim*vec3(.26,.67,1.18)*contour;
   float innerLine=smoothstep(.015,.053,abs(sin(uv.y*16.+.4*sin(uv.x*15.))));
   col=ao*mix(diffuseColor*mix(.93,1.,innerLine),vec3(1.15,.95,.73),spec);
 }else{col=ao*armor*mix(vec3(.06,.07,.19),VARIANT==1?vec3(1.,.74,.36):vec3(.68,.55,.88),clamp(band,0.,1.));}`,
  parallax: brickSurface,
  flow: `
    vec2 sheet=uv/patternScale;
    float warp=noise(sheet*5.+vec2(0,-clock*.22));
    float f=noise(sheet*vec2(10,2)+vec2(warp*2.,-clock*.8));
    float ash=noise(sheet*48.+vec2(0,-clock*.57));
    float heatLine=f+.105*(ash-.5);
    #if VARIANT == 1
      float burn=(heatLine-burnCutoff)/burnWidth;
    #else
      float burn=heatLine-.24;
    #endif
    // Evaluate derivatives before the cutout. The cloth grain remains in mesh
    // UVs while the flame front moves independently across it.
    vec2 yarn=uv*vec2(118.,102.);
    vec2 thread=cos(yarn*6.2831853)*(1.-smoothstep(.19,.57,fwidth(yarn)));
    float weave=1.+.16*(thread.x+thread.y);
    float aa=min(.045,.45*fwidth(burn));
    float hem=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
    float edgeAA=max(.0001,fwidth(hem));
    if(VARIANT==1 && burn<0.)discard;
    vec3 normalSide=gl_FrontFacing?n:-n;
    float light=.21+.86*max(0.,dot(normalSide,l));
    float glint=pow(max(0.,dot(normalSide,h)),12.);
    vec3 dye=mix(vec3(.13,.012,.023),vec3(.88,.118,.024),smoothstep(.18,.8,f));
    vec3 fabric=(dye*light+vec3(.31,.09,.034)*glint)*weave*(1.-.77*folds);
    float charred=1.-smoothstep(.068,.19,burn);
    float ember=1.-smoothstep(.006,.034+aa,burn);
    float heat=1.-smoothstep(.015,.115+aa,burn);
    col=mix(fabric,vec3(.006,.002,.003)*weave,charred*smoothstep(0.,.44,amount));
    float cinder=smoothstep(.54,.92,ash)*exp(-max(0.,burn)*12.);
    float flecks=pow(.5+.5*thread.x,4.)*cinder;
    col+=amount*((.46+ash)*(vec3(3.6,.21,.012)*heat*heat+vec3(5.,2.8,.38)*ember)
      +vec3(4.8,1.16,.09)*flecks);
    // Alternating gold and black stitches remain attached to the hem as it burns.
    float border=1.-smoothstep(.002,.002+edgeAA,abs(hem-.027));
    float running=.55+.45*cos(6.283*dot(yarn,vec2(1.)));
    col=mix(col,vec3(.83,.28,.045)*light*running,border*(1.-charred));`,
  face: `float azimuth = (amount - .31) * 3.769911 + clock * .36;
  float lightForward = cos(azimuth);
  float flip = sin(azimuth) < 0. ? -1. : 1.;
  float mask = texture2D(dataMap, vec2(uv.x * flip, uv.y)).r;
  float threshold = (1. - lightForward) * .5 + .299;
  col = vec3(smoothstep(clamp(threshold-faceSoftness,0.,.9999), clamp(threshold+faceSoftness,.0001,1.), mask));`,
  sdf: `float sampleDistance = texture2D(dataMap,uv).r;
  if (VARIANT == 0) {
    float bias = clamp(1.-amount-.0035,0.,1.);
    // SDF.mat applies Blend One Zero, overwriting the full quad with the glyph mask.
    col = vec3(clamp((sampleDistance-bias)/max(fwidth(sampleDistance)*sdfSoftness,.0001)+.5,0.,1.));
  } else {
    float d=sampleDistance-.5, edge=(amount-.5)*.18;
    col=mix(vec3(.05,.18,.32),vec3(.93,.49,.18),step(0.,d))*(.48+.46*cos((d-edge)*97.));
    col+=vec3(.5)*exp(-220.*abs(d-edge)/sdfSoftness);
  }`,
  aniso: `
  #if VARIANT == 1
    vec3 across = cross(vec3(0,1,0),n);
    vec3 tangent=dot(across,across)>.00001 ? normalize(across) : vec3(1,0,0);
    float angle=radians(brushTilt);
    vec3 bitangent=cross(n,tangent)*cos(angle)+tangent*sin(angle);
    float coordinate=uv.y*cos(angle)+uv.x*sin(angle);
    float phase=coordinate*930.*weaveScale;
    float weave=sin(phase)*(1.-smoothstep(.91,3.14159,fwidth(phase)));
    float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),3.);
    // Shift along the normal, not by scaling it before normalization
    // (which would remove all variation from the grain).
    float grain = (noise(vec2(dot(n.xz,vec2(1.65,1.12)),coordinate*148.))-.5)*.071 + .014*weave;
    vec3 shifted=normalize(bitangent + n*(-.52+grain));
    float th=dot(shifted,h);
    float band=pow(max(0.,1.-th*th),410.);
    float lobe=pow(max(0.,1.-th*th),36.);
    float wrap=smoothstep(-.14,.74,dot(n,l));
    col=vec3(.125,.039,.027)*lit*(1.+weave*.12)+vec3(.38,.115,.047)*rim
      + wrap*amount*(vec3(1.9,1.11,.65)*band+vec3(.43,.16,.074)*lobe);
    float kicker=pow(max(.0,1.-pow(abs(dot(shifted,normalize(v+vec3(.77,.46,-.17)))),2.)),95.);
    col+=vec3(.32,.39,.48)*kicker*amount*(.7+.3*weave);
    float edge=1.-smoothstep(.007,.009+fwidth(uv.y),abs(abs(uv.y-.5)-.463));
    col*=1.-.79*edge;
  #else
    n = gl_FrontFacing ? n : -n;
    vec3 yarn = normalize(iT.xyz - n*dot(n,iT.xyz));
    float flow = radians(fiberAngle) + .46*sin(uv.y*14.+sin(uv.x*7.));
    float trim=abs(abs(uv.x-.5)-.458);
    float gold=1.-smoothstep(.003,.004+fwidth(uv.x),abs(trim-.008));
    float selvedge=1.-smoothstep(.018,.019+fwidth(uv.x),trim);
    float strand=.5+.5*sin(73.*uv.y+.8*sin(199.*uv.y));
    vec3 dye=mix(vec3(.062,.022,.17),vec3(.022,.104,.29),smoothstep(.0,.67,uv.x+.19*n.y));
    dye=mix(dye,vec3(.28,.148,.037),silkHem*gold);
    col=fabricLight(dye,uv,n,yarn,v,l,flow*iT.w,amount,folds);
    col+=silkHem*(1.-folds)*vec3(.48,.296,.126)*(gold*.38+selvedge*.21*strand);
    col+=vec3(.021,.09,.125)*pow(max(.0,1.-abs(dot(n,v))),2.)*clothSheen;
  #endif
  `,
  ripple: `vec2 a=VARIANT==0?uv-tileCenter:fract(uv*5.)-.5;
    if (VARIANT==1) a=fract((uv-tileCenter)*5.+.5)-.5;
    float r=length(a), phase=fract(clock*.45+(VARIANT==2?hash(floor(uv*5.)):.39));
    if (VARIANT==0 && lastDrop>=0.) phase=fract(max(0.,clock-lastDrop-2.)*.45);
    float delta=r-phase*.75;
    float fade=VARIANT==0 && lastDrop>=0. ? smoothstep(2.,2.2,clock-lastDrop) : 1.;
    float envelope=exp(-95.*delta*delta/waveSpread)*fade;
    float f=VARIANT==1 ? 1.-smoothstep(.20+.12*amount,.20+.12*amount+.02*waveSpread,r) :
      envelope*(.5+.5*cos(delta*70.));
    vec3 contact=contactField(uv,clock);
    vec2 slope=contact.xy*.42 + a/max(r,.001)*envelope*sin(delta*70.)*.33;
    if (VARIANT==2) {
      // The neighbouring cells share their wavefronts across tile edges.
      vec2 tile=uv*vec2(5.,4.);
      float dx=ring(tile+vec2(.008,0.),clock)-ring(tile-vec2(.008,0.),clock);
      float dy=ring(tile+vec2(0.,.008),clock)-ring(tile-vec2(0.,.008),clock);
      slope=contact.xy*.42+vec2(dx,dy)*.38*waveSpread;
      f=abs(dx)+abs(dy);
    }
    vec3 surfaceN=normalize(n+vec3(slope.x,slope.y*n.z,-slope.y*n.y)*amount);
    float fres=pow(max(0.,1.-abs(dot(surfaceN,v))),4.);
    vec3 body=mix(vec3(.005,.026,.072),vec3(.014,.23,.32),.23+.61*uv.y);
    vec2 under=uv+poolDepth*(.091*slope*amount-.036*v.xz);
    vec2 pool=under*vec2(15.,11.);
    vec2 edge=abs(fract(pool)-.5);
    float grout=smoothstep(.45,.48,max(edge.x,edge.y));
    body*=mix(.87,1.31,hash(floor(pool)))*(1.-.64*grout);
    vec2 sun=under*23.+.86*sin(under.yx*37.+clock*.52);
    float lace=exp(-5.7*abs(cos(sun.x)+sin(sun.y)+.71*sin(sun.x+sun.y*.83-clock*.61)));
    body+=poolDepth*vec3(.075,.32,.23)*lace*(1.-grout);
    body*=exp(-poolDepth*vec3(.54,.22,.12));
    vec3 ray=reflect(-v,surfaceN);
    float window=1.-smoothstep(.023,.066,abs(ray.x-.22*ray.z+.182));
    float crest=contact.z*amount;
    col=body*(1.+.68*min(crest,0.)) + sky(reflect(-v,surfaceN))*(.034+.45*fres)
        + vec3(.23,.38,.46)*window+vec3(.07,.32,.39)*f*amount + vec3(.65,1.,1.)*max(0.,crest);`,
  graph: `if(VARIANT==0){
   float coordinate=pow(clamp(dot(n,v),0.,1.),.25+3.5*amount);
   col=mix(vec3(.035,.075,.15),vec3(.20,.47,.49),smoothstep(.05,.44,coordinate));
   col=mix(col,vec3(.97,.70,.39),smoothstep(.57,.83,coordinate));
 }else{
   // Periodic longitude keeps the mineral grain continuous across the sphere seam.
   vec2 sampleUV=vec2(cos(uv.x*6.2831853),sin(uv.x*6.2831853))*sin(uv.y*3.1415927);
   vec2 stone=(sampleUV*3.2+uv.y*vec2(2.,7.))/patternScale;
   float vein=noise(stone)+.3*noise(stone*3.9)+.085*noise(stone*17.);
   float seam=abs(vein-.69);
   float aa=max(.002,fwidth(vein));
   vec3 grain=mix(vec3(.003,.023,.062),vec3(.008,.46,.46),smoothstep(.24,.87,vein));
   grain+=vec3(.37,.84,.64)*(1.-smoothstep(.009,.009+aa,seam));
   float inlay=1.-smoothstep(.002,.006+aa,abs(seam-.04));
   grain+=veinGold*vec3(1.09,.52,.107)*inlay*(.47+lit);
   float fleck=pow(noise(stone*18.),7.);
   grain+=veinGold*vec3(.82,.51,.123)*fleck;
   float phase=uv.y*104.+4.*sin(uv.y*23.+sampleUV.x*3.)+sampleUV.y*7.;
   float stripe=.5+.5*cos(phase)*(1.-smoothstep(1.,3.14,fwidth(phase)));
   vec3 copper=mix(vec3(.18,.033,.012),vec3(1.32,.64,.18),smoothstep(.63,.94,stripe));
   float grazing=1.-clamp(abs(dot(n,v)),0.,1.);
   float blend=pow(grazing,.32+amount*1.68);
   vec3 glaze=sky(reflect(-v,n));
   col=mix(grain,copper,smoothstep(.055,.53,blend))*lit
       +glaze*(.038+.095*grazing*grazing)+vec3(.24)*pow(max(dot(n,h),0.),52.);
 }`,
  dither: `const float bayer[16] = float[16](1.,9.,3.,11., 13.,5.,15.,7., 4.,12.,2.,10., 16.,8.,14.,6.);
  // Use the same level count in the plain, dithered and magnified strips.
  float row = floor(uv.y*3.);
  float scale = row < 1. ? 5. : 1.;
  ivec2 cell = ivec2(gl_FragCoord.xy/(ditherStep*scale)) % 4;
  float gradient = pow(max(uv.x, .000001), amount * 5.);
  float threshold = row >= 2. ? .5 : (bayer[cell.y*4+cell.x]-.5)/16.;
  float intervals = grayLevels-1.;
  float level = floor(gradient*intervals+threshold)/intervals;
  float gap = abs(abs(uv.y-.5)-1./6.);
  col = vec3(level)*smoothstep(.0005,.0005+fwidth(uv.y),gap);`,
  dispatch: `vec2 cell=floor(uv*16.),group=floor(cell/2.);vec2 loc=mod(cell,2.);col=mix(vec3(group/8.,.36),vec3(loc*.68,.32),amount*.75);col*=smoothstep(0.,.07,min(fract(uv.x*16.),fract(uv.y*16.)));`,
  gradient: `col=mix(vec3(.026,.034,.05),vec3(.35,.48,.64),smoothstep(0.,1.,uv.y)*amount);`,
};
export function surfaceMaterial(item: UrpEntry, controls: Controls, maps?: QuinnMaps) {
  const body = bodies[item.kernel];
  const contact = item.kernel === "ripple"
    ? waterContactField + "\nuniform vec2 tileCenter; uniform float lastDrop;" : "";
  if (!body) throw Error("No URP surface program: " + item.kernel);
  const reflective = ["diamond", "ice", "glint", "ripple", "graph"].includes(item.kernel);
  const library = reflective
    ? shaderLibrary.replace("vec3 sky(", "vec3 authoredSky(") + studioEnvironmentGLSL + /* glsl */ `
      vec3 sky(vec3 direction) {
        vec3 world = studioEnvironmentRotation * direction;
        vec3 radiance = studioEnvironmentEnabled
          ? ${item.kernel === "diamond" ? "textureLod(studioEnvironmentMap, studioEnvironmentUV(world), .35)" :
             "texture2D(studioEnvironmentMap, studioEnvironmentUV(world))"}.rgb
          : authoredSky(world);
        return radiance * studioEnvironmentIntensity;
      }`
    : item.kernel === "parallax" ? shaderLibrary + brickFunctions : shaderLibrary;
  const silk = item.kernel === "aniso" && item.variant === 0;
  const draped = silk || item.kernel === "flow";
  const bands = item.kernel === "bands" && !!maps;
  const tangent = silk || item.kernel === "hex" || bands;
  const material = new T.ShaderMaterial({
    // Ripple inputs are attached after the raycastable surface exists.
    uniforms: bands ? { ...controls } : controls,
    defines: { VARIANT: item.variant },
    side: T.DoubleSide,
    vertexShader: `${tangent ? "attribute vec4 tangent; varying vec4 iT;" : ""}
    ${bands ? "attribute float quinnSlot; varying float armorSlot;" : ""}
    ${draped ? "attribute float foldOcclusion; varying float folds;" : ""}
    varying vec2 iUV; varying vec3 iW,iN,iP; void main(){
    ${bands ? "armorSlot=quinnSlot;" : ""}
    ${draped ? "folds=foldOcclusion;" : ""}
    ${tangent ? "iT=vec4(mat3(modelMatrix)*tangent.xyz,tangent.w);" : ""}
    iUV=uv;iP=position;iW=(modelMatrix*vec4(position,1.)).xyz;iN=transpose(inverse(mat3(modelMatrix)))*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `${silk ? textileGLSL + "uniform float fiberAngle;" : "uniform float weaveScale;"}
    ${bands ? quinnMapGLSL + "varying float armorSlot;" : ""}
    ${draped ? "varying float folds;" : ""}
    ${tangent ? "varying vec4 iT;" : ""}
    uniform float grayLevels,hexGlow,bandRim,burnCutoff,burnWidth;
    uniform float silkLuster,brushTilt,reliefShadow,silkHem,veinGold,glintSpread,poolDepth;
    uniform float amount,clock,patternScale,surfaceLight,gemIOR,faceSoftness,sdfSoftness,ditherStep,waveSpread;uniform vec3 iceTint;uniform float reflectionStrength,fresnelPower,crackIntensity,detailScale,normalStrength,refractionRatio;uniform vec2 polarCenter;uniform sampler2D dataMap,detailNormal;varying vec2 iUV;varying vec3 iW,iN,iP;${library}${contact}${item.kernel === 'diamond' ? diamondOptics : ''}
 void main(){vec2 uv=iUV;vec3 p=iP,w=iW,n=normalize(iN),v=normalize(cameraPosition-w),l=normalize(vec3(-.58,.78,.5)),h=normalize(l+v);float lit=.32+.78*max(0.,dot(n,l));float opacity=1.;vec3 col=vec3(0.);${body}gl_FragColor=vec4(max(col*surfaceLight,0.),opacity);}`,
  });
  if (draped) Object.assign(material.defaultAttributeValues, { foldOcclusion: [0] });
  if (bands) {
    material.defines.QUINN_MAPS = 1;
    bindQuinnUniforms(material.uniforms, maps);
  }
  if (item.kernel === "diamond") {
    material.uniforms.cutPlanes = { value: brilliantPlanes };
    material.uniforms.brilliant = { value: false };
    material.onBeforeRender = (_, scene) => {
      material.uniforms.brilliant.value = scene.userData.previewModel?.model === "gem";
    };
  }
  if (reflective) bindStudioEnvironment(material);
  return material;
}

/** Jump-flood nearest silhouette seeds on a small, deterministic binary mask. */
export function distanceTexture() {
  const size = 96,
    count = size * size,
    inside = new Uint8Array(count);
  let src = new Int32Array(count).fill(-1),
    dst = src.slice();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = (x + 0.5) / size - 0.5,
        b = (y + 0.5) / size - 0.5;
      inside[y * size + x] = Number(
        Math.hypot(a, b) < 0.29 + 0.085 * Math.cos(Math.atan2(b, a) * 5),
      );
    }
  for (let y = 1; y < size - 1; y++)
    for (let x = 1; x < size - 1; x++) {
      let i = y * size + x;
      if (
        [i - 1, i + 1, i - size, i + size].some((j) => inside[i] !== inside[j])
      )
        src[i] = i;
    }
  for (let hop = 64; hop >= 1; hop >>= 1) {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let best = -1,
          dist = Infinity;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const px = x + dx * hop,
              py = y + dy * hop;
            if (px < 0 || py < 0 || px >= size || py >= size) continue;
            const id = src[py * size + px];
            if (id < 0) continue;
            const d = (x - (id % size)) ** 2 + (y - Math.floor(id / size)) ** 2;
            if (d < dist) {
              dist = d;
              best = id;
            }
          }
        dst[y * size + x] = best;
      }
    [src, dst] = [dst, src];
  }
  const bytes = Uint8Array.from(src, (id, i) =>
    Math.round(
      255 *
        T.MathUtils.clamp(
          0.5 +
            ((inside[i] ? 1 : -1) *
              Math.hypot(
                (i % size) - (id % size),
                Math.floor(i / size) - Math.floor(id / size),
              )) /
              size,
          0,
          1,
        ),
    ),
  );
  const tex = new T.DataTexture(bytes, size, size, T.RedFormat);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
