import { brickFunctions, brickSurface } from "./brick-relief";
import { brilliantPlanes } from "../catalog/brilliant-cut";
import { diamondOptics, diamondSurface } from "./diamond";
import * as T from "three";
import type { UrpEntry, UrpKernel } from "./catalog";
import { waterContactField } from "../water-impulses";
import { bindStudioEnvironment, studioEnvironmentGLSL } from "../catalog/environment-sampling";

export type Controls = {
  patchSize?: {value:number}; patchRoughness?: {value:number};
  roughnessBias?: {value:number}; metalBias?: {value:number};
  mirrorSize?: {value:number}; mirrorElevation?: {value:number};
  surfaceLight: {value:number};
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
  stocking: `float nv=max(dot(n,v),0.);float fabric=1.-smoothstep(.22,.7,nv);float mesh=pow(abs(sin(uv.x*490.*weaveScale)*sin(uv.y*350.*weaveScale)),5.);float mask=smoothstep(-.82,-.54,p.y);vec3 skin=vec3(.73,.38,.24)*lit;col=mix(skin,skin*mix(vec3(.42,.31,.30),vec3(.055,.034,.04),fabric)+.025*mesh,mask*amount);col+=.19*pow(nv,9.)*mask*amount;`,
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
    col = pow(hue,vec3(2.2)) * pow(max(dot(facet,h),0.),32.) * amount * 2.6;
  } else {
    vec2 cellUV = uv*60./patternScale, cell = floor(cellUV), f = fract(cellUV), side = sign(f-.5);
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
      float mask = step(r,.702)*max(1.-4.*dot(dist,dist),0.);
      float ndh = 2.*abs(fract(r*1.84+nh)-.5);
      float denom = 1.-.99*ndh*ndh;
      float spec = min(.01/(3.14159265*denom*denom),100.);
      #ifdef FIXED_HUES
        float hue = fract(fract((product*.7+sum*.3)*3571.3917+9.173)*47.524);
      #else
        float hue = fract(dot(n,v)+r);
      #endif
      vec3 rgb = clamp(abs(fract(hue+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);
      col += rgb * spec * mask;
    }
    col *= abs(dot(n,directLight)) * amount * 2.;
  }
  // The flakes sit under a clear coat. Give the unlit side a discernible
  // silhouette even at zero sparkle, without changing the two hue modes.
  float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),3.);
  vec3 lacquer = mix(vec3(.009,.008,.027),vec3(.043,.024,.079),lit);
  col += lacquer * lit + sky(reflect(-v,n)) * vec3(.038,.055,.10) * (.24+.76*rim)
       + vec3(.042,.084,.16)*rim;`,
  hex: `vec2 a=uv*vec2(10.,7.)/patternScale;vec2 tile=vec2(1.,1.73205);vec2 q=mod(a,tile)-tile*.5,r=mod(a-tile*.5,tile)-tile*.5;vec2 g=dot(q,q)<dot(r,r)?q:r;float d=max(abs(g.x),dot(abs(g),normalize(vec2(1.,1.73205))));float line=smoothstep(.46-.10*amount-fwidth(d),.46-.10*amount+fwidth(d),d);col=mix(vec3(.05,.15,.22)+hash(floor((a-g)*2.+.1))*.13,vec3(.24,.91,1.1),line)*lit;`,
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
   vec3 body = vec3(.006,.07,.125)*(1.-absorption) + refracted;
   float veins = (inner*.87+outer*.28)*crackIntensity;
   vec3 fractures = mix(vec3(.14,.65,1.5),vec3(1.6,3.7,4.6),smoothstep(.08,.38,veins));
   vec3 reflected = sky(reflect(-v,nn));
   col = body + veins*fractures*(.38+.62*max(dot(nn,l),0.))
     + reflectionStrength*(reflected*(.042+.42*fres)+vec3(.105,.22,.32)*fres);
 }
 if(VARIANT==0)col=mix(vec3(.028,.13,.23),vec3(.36,.84,.98),min(1.,layers*crackIntensity))*lit+vec3(.47,.75,1.)*fres+sky(reflect(-v,n))*.12*reflectionStrength;
 col*=iceTint;`,

  polar: `vec2 a=uv-polarCenter;vec2 polar=vec2(atan(a.y,a.x)/6.283185+.5,length(a)*2./patternScale);float band=.5+.5*cos(6.283*(polar.x*(3.+floor(amount*12.))+polar.y*(VARIANT==0?2.:5.)));col=mix(vec3(.035,.06,.14),vec3(.20,.80,.76),smoothstep(.3,.72,band))* (.66+.34*cos(12.*polar.y));`,
  bands: `float levels=2.+floor(amount*7.),diffuse=clamp(dot(n,l)*.5+.5,0.,.999);
 float band=floor(diffuse*levels)/max(levels-1.,1.);
 if(VARIANT==2){
   float shadow=step(.20,dot(n,l));
   float spec=smoothstep(.59,.66,pow(max(dot(n,h),0.),18.));
   vec3 diffuseColor=mix(vec3(.13,.11,.22),vec3(.73,.51,.35),clamp(band*.4+shadow*.60,0.,1.));
   float innerLine=smoothstep(.015,.053,abs(sin(uv.y*16.+.4*sin(uv.x*15.))));
   col=mix(diffuseColor*mix(.65,1.,innerLine),vec3(1.15,.95,.73),spec);
 }else{col=mix(vec3(.06,.07,.19),VARIANT==1?vec3(1.,.74,.36):vec3(.68,.55,.88),clamp(band,0.,1.));}`,
  parallax: brickSurface,
  flow: `uv/=patternScale;float warp=noise(uv*5.+vec2(0,-clock*.22));float f=noise(uv*vec2(10,2)+vec2(warp*2.,-clock*.8));float m=VARIANT==1?smoothstep(.23,.25,f):1.;if(m<.1)discard;float rim=1.-smoothstep(.24,.38,f);col=mix(vec3(.09,.021,.09),vec3(1.5,.27,.025),f*amount)+rim*vec3(1.6,.34,.02)*amount;`,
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
  aniso: `vec3 across = cross(vec3(0,1,0),n);
  vec3 tangent=dot(across,across)>.00001 ? normalize(across) : vec3(1,0,0);
  vec3 bitangent=cross(n,tangent);
  float weave = sin(uv.y*930.*weaveScale)*(1.-smoothstep(.001,.005,fwidth(uv.y)));
  float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),3.);
  if (VARIANT == 1) {
    // Shift along the normal, not by scaling it before normalization
    // (which would remove all variation from the grain).
    float grain = (noise(vec2(dot(n.xz,vec2(1.65,1.12)),uv.y*148.))-.5)*.071 + .014*weave;
    vec3 shifted=normalize(bitangent + n*(-.52+grain));
    float th=dot(shifted,h);
    float band=pow(max(0.,1.-th*th),200.);
    float lobe=pow(max(0.,1.-th*th),17.);
    float wrap=smoothstep(-.14,.74,dot(n,l));
    col=vec3(.125,.039,.027)*lit*(1.+weave*.12)+vec3(.38,.115,.047)*rim
      + wrap*amount*(vec3(1.9,1.11,.65)*band+vec3(.43,.16,.074)*lobe);
  } else {
    float flow=sin(uv.y*14.+sin(uv.x*7.))*1.1;
    vec3 axis=normalize(tangent*cos(flow)+bitangent*sin(flow)-.2*n);
    float tl=dot(axis,l),tv=dot(axis,v);
    float kk=max(sqrt(max(0.,1.-tl*tl))*sqrt(max(0.,1.-tv*tv))-tl*tv,0.);
    float sheen=pow(kk,8.)*amount;
    vec3 silk=mix(vec3(.013,.016,.058),vec3(.045,.065,.21),lit);
    col=(silk*lit+vec3(.23,.28,.62)*rim)*(1.+.09*weave)
      + sheen*(.13+.87*lit)*(vec3(.27,.18,.49)+vec3(.38,.54,.72)*pow(kk,36.));
  }`,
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
    vec3 surfaceN=normalize(n+vec3(slope.x,slope.y*n.z,-slope.y*n.y)*amount);
    float fres=pow(max(0.,1.-abs(dot(surfaceN,v))),4.);
    vec3 body=mix(vec3(.005,.026,.072),vec3(.014,.23,.32),.23+.61*uv.y);
    float crest=contact.z*amount;
    col=body*(1.+.68*min(crest,0.)) + sky(reflect(-v,surfaceN))*(.034+.45*fres)
        + vec3(.14,.61,.71)*f*amount + vec3(.65,1.,1.)*max(0.,crest);`,
  graph: `if(VARIANT==0){
   float coordinate=pow(clamp(dot(n,v),0.,1.),.25+3.5*amount);
   col=mix(vec3(.035,.075,.15),vec3(.20,.47,.49),smoothstep(.05,.44,coordinate));
   col=mix(col,vec3(.97,.70,.39),smoothstep(.57,.83,coordinate));
 }else{
   float a=noise(uv*9.),b=.5+.5*cos(30.*uv.y+12.*noise(uv*3.));
   col=mix(vec3(.18,.30,.40)*a,vec3(.7,.32,.25)*b,pow(1.-abs(dot(n,v)),.5+amount*3.))*lit+vec3(.05);
 }`,
  dither: `const float bayer[16] = float[16](1.,9.,3.,11., 13.,5.,15.,7., 4.,12.,2.,10., 16.,8.,14.,6.);
  ivec2 cell = ivec2(gl_FragCoord.xy/ditherStep) % 4;
  float gradient = pow(max(uv.x, .000001), amount * 5.);
  col = vec3(gradient + bayer[cell.y*4+cell.x] / (16.*255.));`,
  dispatch: `vec2 cell=floor(uv*16.),group=floor(cell/2.);vec2 loc=mod(cell,2.);col=mix(vec3(group/8.,.36),vec3(loc*.68,.32),amount*.75);col*=smoothstep(0.,.07,min(fract(uv.x*16.),fract(uv.y*16.)));`,
  gradient: `col=mix(vec3(.026,.034,.05),vec3(.35,.48,.64),smoothstep(0.,1.,uv.y)*amount);`,
};
export function surfaceMaterial(item: UrpEntry, controls: Controls) {
  const body = bodies[item.kernel];
  const contact = item.kernel === "ripple"
    ? waterContactField + "\nuniform vec2 tileCenter; uniform float lastDrop;" : "";
  if (!body) throw Error("No URP surface program: " + item.kernel);
  const reflective = ["diamond", "ice", "glint", "ripple"].includes(item.kernel);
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
  const material = new T.ShaderMaterial({
    // Ripple inputs are attached after the raycastable surface exists.
    uniforms: controls,
    defines: { VARIANT: item.variant },
    side: T.DoubleSide,
    vertexShader: `varying vec2 iUV; varying vec3 iW,iN,iP; void main(){iUV=uv;iP=position;iW=(modelMatrix*vec4(position,1.)).xyz;iN=transpose(inverse(mat3(modelMatrix)))*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float amount,clock,weaveScale,patternScale,surfaceLight,gemIOR,faceSoftness,sdfSoftness,ditherStep,waveSpread;uniform vec3 iceTint;uniform float reflectionStrength,fresnelPower,crackIntensity,detailScale,normalStrength,refractionRatio;uniform vec2 polarCenter;uniform sampler2D dataMap,detailNormal;varying vec2 iUV;varying vec3 iW,iN,iP;${library}${contact}${item.kernel === 'diamond' ? diamondOptics : ''}
 void main(){vec2 uv=iUV;vec3 p=iP,w=iW,n=normalize(iN),v=normalize(cameraPosition-w),l=normalize(vec3(-.58,.78,.5)),h=normalize(l+v);float lit=.32+.78*max(0.,dot(n,l));float opacity=1.;vec3 col=vec3(0.);${body}gl_FragColor=vec4(max(col*surfaceLight,0.),opacity);}`,
  });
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
