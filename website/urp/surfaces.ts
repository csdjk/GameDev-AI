import * as T from "three";
import type { UrpEntry, UrpKernel } from "./catalog";

export type Controls = {
  amount: { value: number };
  clock: { value: number };
  dataMap: { value: T.Texture | null };
};
export const shaderLibrary = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float field(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=i.xy+vec2(35.,19.)*i.z;return mix(noise(a+f.xy),noise(a+vec2(35.,19.)+f.xy),f.z);}
float fb(vec3 p){return .55*field(p)+.28*field(p*2.03+7.1)+.13*field(p*4.13+2.8)+.04*field(p*8.3);}
float vor(vec2 p){vec2 c=floor(p),f=fract(p);float a=9.,b=9.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 o=vec2(float(i),float(j));vec2 h=o+.2+.6*vec2(hash(c+o),hash(c+o+17.))-f;float d=dot(h,h);if(d<a){b=a;a=d;}else{b=min(b,d);}}return sqrt(b)-sqrt(a);}
float bricks(vec2 p){p*=vec2(8.,5.);p.x+=.5*mod(floor(p.y),2.);vec2 a=min(fract(p),1.-fract(p));return smoothstep(.015,.11,min(a.x,a.y))*(.8+.2*noise(p*4.));}
vec3 sky(vec3 r){vec3 c=mix(vec3(.045,.07,.12),vec3(.24,.35,.52),r.y*.5+.5);c+=vec3(1.9,1.5,1.1)*pow(max(0.,dot(r,normalize(vec3(-.5,.7,.25)))),22.);c+=vec3(.7,1.05,1.5)*pow(max(0.,dot(r,normalize(vec3(.8,.1,-.2)))),56.);return c;}
float ring(vec2 p,float t){float inv=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 g=floor(p)+vec2(float(i),float(j));float seed=hash(g);vec2 d=p-g-vec2(seed,hash(g+17.));float ph=fract(t*.55+seed);float r=length(d)-ph*.9;inv+=sin(r*52.)*exp(-95.*r*r)*(1.-ph)*smoothstep(0.,.12,ph);}return inv;}
`;
const bodies: Partial<Record<UrpKernel, string>> = {
  stocking: `float nv=max(dot(n,v),0.);float fabric=1.-smoothstep(.22,.7,nv);float mesh=pow(abs(sin(uv.x*490.)*sin(uv.y*350.)),5.);float mask=smoothstep(-.82,-.54,p.y);vec3 skin=vec3(.73,.38,.24)*lit;col=mix(skin,skin*mix(vec3(.42,.31,.30),vec3(.055,.034,.04),fabric)+.025*mesh,mask*amount);col+=.19*pow(nv,9.)*mask*amount;`,
  diamond: `vec3 fn=normalize(cross(dFdx(w),dFdy(w)));if(dot(fn,v)<0.)fn=-fn;float fr=pow(1.-max(dot(fn,v),0.),4.);vec3 r=refract(-v,fn,.49);vec3 gemstone=vec3(sky(refract(-v,fn,.49-.12*amount)).r,sky(r).g,sky(refract(-v,fn,.49+.14*amount)).b);col=gemstone*vec3(.72,.9,1.15)+sky(reflect(-v,fn))*(.32+fr)+pow(max(dot(fn,h),0.),64.)*3.;`,
  glint: `vec2 grid=uv*vec2(135.,88.);vec2 cell=floor(grid),d=fract(grid)-.5;float s=hash(cell);vec3 micro=normalize(n+.72*vec3(hash(cell+3.)-.5,s-.5,hash(cell+7.)-.5));float sparkle=pow(max(dot(micro,h),0.),85.)*exp(-dot(d,d)*9.);vec3 hue=.58+.42*cos(6.283*(s+vec3(0.,.34,.67)));col=vec3(.16,.045,.14)*lit+sparkle*amount*9.*(VARIANT==1?hue:vec3(1.,.84,.59));`,
  crack: `vec2 a=uv*2.-1.;float curve=.21*sin(4.*a.y)+.16*(noise(vec2(a.y*6.,clock*.12))-.5);float sdf=abs(a.x-curve)-(.12+.3*amount)*max(0.,1.-a.y*a.y);float rim=exp(-60.*abs(sdf));vec2 s=(a+v.xy*.14)*70.;float stars=pow(hash(floor(s)),26.)*exp(-dot(fract(s)-.5,fract(s)-.5)*18.);col=sdf<0.?vec3(.025,.018,.075)+vec3(.15,.08,.37)*fb(vec3(a*4.,clock*.1))+stars*3.:vec3(.03,.037,.065)*lit;col+=vec3(.3,.53,1.8)*rim;`,
  hex: `vec2 a=uv*vec2(10.,7.);vec2 tile=vec2(1.,1.73205);vec2 q=mod(a,tile)-tile*.5,r=mod(a-tile*.5,tile)-tile*.5;vec2 g=dot(q,q)<dot(r,r)?q:r;float d=max(abs(g.x),dot(abs(g),normalize(vec2(1.,1.73205))));float line=smoothstep(.46-.10*amount-fwidth(d),.46-.10*amount+fwidth(d),d);col=mix(vec3(.05,.15,.22)+hash(floor((a-g)*2.+.1))*.13,vec3(.24,.91,1.1),line)*lit;`,
  ice: `float fres=pow(1.-abs(dot(n,v)),3.);
 vec3 tangent=normalize(dFdx(w)+vec3(.00001)),bitangent=normalize(cross(n,tangent)+vec3(.00001));
 vec3 viewTS=vec3(dot(v,tangent),dot(v,bitangent),dot(v,n));
 float layers=0.;
 if(VARIANT==0){
   for(int i=0;i<5;i++){float z=float(i)/4.;vec2 offset=viewTS.xy/(.35+abs(viewTS.z))*.2*z*amount;
     float crack=vor(uv*vec2(5.,3.)+offset+z*.23);layers+=exp(-57.*crack)*(1.-z*.6)*.32;}
 }else{
   vec3 innerRay=refract(-normalize(viewTS),vec3(0.,0.,1.),.75);
   vec3 localNormal=normalize(vec3(.11*sin(18.*uv.y),.08*cos(16.*uv.x),1.));
   vec3 reflected=reflect(innerRay,localNormal);
   for(int i=0;i<8;i++){float z=(float(i)+.3)/8.;vec2 offset=(innerRay.xy*z+reflected.xy*max(0.,z-.55))*(.18+.52*amount);
     float crack=vor(uv*vec2(5.,3.)+offset+vec2(.8*z,-.37*z));layers+=exp(-42.*crack)*exp(-1.35*z)*.39;}
 }
 col=mix(vec3(.028,.13,.23),vec3(.36,.84,.98),min(1.,layers))*lit+vec3(.47,.75,1.)*fres+sky(reflect(-v,n))*(.12+float(VARIANT)*(.14+fres*.64));`,
  polar: `vec2 a=uv-.5;vec2 polar=vec2(atan(a.y,a.x)/6.283185+.5,length(a)*2.);float band=.5+.5*cos(6.283*(polar.x*(3.+floor(amount*12.))+polar.y*(VARIANT==0?2.:5.)));col=mix(vec3(.035,.06,.14),vec3(.20,.80,.76),smoothstep(.3,.72,band))* (.66+.34*cos(12.*polar.y));`,
  bands: `float levels=2.+floor(amount*7.),diffuse=clamp(dot(n,l)*.5+.5,0.,.999);
 float band=floor(diffuse*levels)/max(levels-1.,1.);
 if(VARIANT==2){
   float shadow=step(.20,dot(n,l));
   float spec=smoothstep(.59,.66,pow(max(dot(n,h),0.),18.));
   vec3 diffuseColor=mix(vec3(.13,.11,.22),vec3(.73,.51,.35),clamp(band*.4+shadow*.60,0.,1.));
   float innerLine=smoothstep(.015,.053,abs(sin(uv.y*16.+.4*sin(uv.x*15.))));
   col=mix(diffuseColor*mix(.65,1.,innerLine),vec3(1.15,.95,.73),spec);
 }else{col=mix(vec3(.06,.07,.19),VARIANT==1?vec3(1.,.74,.36):vec3(.68,.55,.88),clamp(band,0.,1.));}`,
  parallax: `vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(.001,0.,0.)),b=normalize(cross(n,t));vec2 offset=vec2(dot(v,t),dot(v,b))/max(.24,dot(v,n))*.11*amount;vec2 tUV=uv;float z=0.;if(VARIANT==1){tUV-=offset*(1.-bricks(tUV));}else{float steps=VARIANT==2?10.:24.;for(int i=0;i<24;i++){if(z>=1.-bricks(tUV)||float(i)>=steps)break;tUV-=offset/steps;z+=1./steps;}tUV+=offset*(z-(1.-bricks(tUV)))*.32;}float a=bricks(tUV);vec3 base=mix(vec3(.035,.028,.03),vec3(.54,.21,.12)*(.78+.22*noise(tUV*75.)),a);col=base*(.65+.35*a)*lit;`,
  wet: `vec2 a=uv*5.;float eps=.01;vec2 grad=vec2(ring(a+vec2(eps,0),clock)-ring(a-vec2(eps,0),clock),ring(a+vec2(0,eps),clock)-ring(a-vec2(0,eps),clock));vec3 normal=normalize(n+amount*vec3(grad.x,0.,grad.y)*1.8);col=VARIANT==1?normal*.5+.5:vec3(.028,.065,.088)+sky(reflect(-v,normal))*(.44+.6*pow(1.-abs(dot(v,normal)),3.));`,
  flow: `float warp=noise(uv*5.+vec2(0,-clock*.22));float f=noise(uv*vec2(10,2)+vec2(warp*2.,-clock*.8));float m=VARIANT==1?smoothstep(.23,.25,f):1.;if(m<.1)discard;float rim=1.-smoothstep(.24,.38,f);col=mix(vec3(.09,.021,.09),vec3(1.5,.27,.025),f*amount)+rim*vec3(1.6,.34,.02)*amount;`,
  face: `vec2 a=p.xy;float side=sin((amount-.5)*5.+clock*.26);float sdf=clamp(.5+a.x*sign(side)*.55+.20*a.y-.15*exp(-16.*a.y*a.y),0.,1.);float light=smoothstep(abs(side)-.022,abs(side)+.022,sdf);col=mix(vec3(.25,.115,.12),vec3(.94,.60,.41),light);float eyes=length(vec2((abs(a.x)-.295)*1.1,(a.y-.13)*2.8));col=mix(vec3(.05,.032,.044),col,smoothstep(.035,.065,eyes));`,
  sdf: `float d=texture2D(dataMap,uv).r-.5;float edge=(amount-.5)*.18;float mask=smoothstep(edge-fwidth(d),edge+fwidth(d),d);col=VARIANT==0?mix(vec3(.035,.048,.075),vec3(.30,.88,.73),mask):mix(vec3(.05,.18,.32),vec3(.93,.49,.18),step(0.,d))*(.48+.46*cos((d-edge)*97.));col+=vec3(.5)*exp(-220.*abs(d-edge));`,
  aniso: `vec3 tangent=normalize(cross(vec3(0,1,0),n)+vec3(.001,0.,0.));vec3 bitan=cross(n,tangent);float flow=VARIANT==0?sin(uv.y*14.+sin(uv.x*7.))*1.1:.1;vec3 axis=normalize(tangent*cos(flow)+bitan*sin(flow)+.14*n);float th=dot(axis,h);float kk=pow(sqrt(max(0.,1.-th*th)),95.);col=vec3(.16,.073,.048)*lit+vec3(.88,.46,.19)*kk*amount*2.4*max(dot(n,l),0.);if(VARIANT==0){th=dot(normalize(axis-.30*n),h);col+=vec3(.33,.17,.45)*pow(max(0.,1.-th*th),61.)*amount;}`,
  ripple: `vec2 a=VARIANT==0?uv-.5:fract(uv*5.)-.5;float r=length(a);float phase=fract(clock*.45+(VARIANT==2?hash(floor(uv*5.)):0.));float f=VARIANT==1?1.-smoothstep(.20+.12*amount,.22+.12*amount,r):exp(-95.*pow(r-phase*.75,2.))*(.5+.5*cos((r-phase*.75)*70.));col=mix(vec3(.018,.08,.14),vec3(.21,.9,.96),f*amount);`,
  graph: `if(VARIANT==0){
   float coordinate=pow(clamp(dot(n,v),0.,1.),.25+3.5*amount);
   col=mix(vec3(.035,.075,.15),vec3(.20,.47,.49),smoothstep(.05,.44,coordinate));
   col=mix(col,vec3(.97,.70,.39),smoothstep(.57,.83,coordinate));
 }else{
   float a=noise(uv*9.),b=.5+.5*cos(30.*uv.y+12.*noise(uv*3.));
   col=mix(vec3(.18,.30,.40)*a,vec3(.7,.32,.25)*b,pow(1.-abs(dot(n,v)),.5+amount*3.))*lit+vec3(.05);
 }`,
  dither: `vec2 q=mod(floor(gl_FragCoord.xy),4.);vec2 lo=mod(q,2.),hi=floor(q/2.);float a=mod(2.*lo.x+3.*lo.y,4.),b=mod(2.*hi.x+3.*hi.y,4.);if((4.*a+b+.5)/16.>amount)discard;col=vec3(.36,.65,.88)*lit;`,
  dispatch: `vec2 cell=floor(uv*16.),group=floor(cell/2.);vec2 loc=mod(cell,2.);col=mix(vec3(group/8.,.36),vec3(loc*.68,.32),amount*.75);col*=smoothstep(0.,.07,min(fract(uv.x*16.),fract(uv.y*16.)));`,
  gradient: `col=mix(vec3(.026,.034,.05),vec3(.35,.48,.64),smoothstep(0.,1.,uv.y)*amount);`,
};
export function surfaceMaterial(item: UrpEntry, controls: Controls) {
  const body = bodies[item.kernel];
  if (!body) throw Error("No URP surface program: " + item.kernel);
  return new T.ShaderMaterial({
    uniforms: controls,
    defines: { VARIANT: item.variant },
    side: T.DoubleSide,
    vertexShader: `varying vec2 iUV; varying vec3 iW,iN,iP; void main(){iUV=uv;iP=position;iW=(modelMatrix*vec4(position,1.)).xyz;iN=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float amount,clock;uniform sampler2D dataMap;varying vec2 iUV;varying vec3 iW,iN,iP;${shaderLibrary}
 void main(){vec2 uv=iUV;vec3 p=iP,w=iW,n=normalize(iN),v=normalize(cameraPosition-w),l=normalize(vec3(-.58,.78,.5)),h=normalize(l+v);float lit=.32+.78*max(0.,dot(n,l));vec3 col=vec3(0.);${body}gl_FragColor=vec4(max(col,0.),1.);}`,
  });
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
