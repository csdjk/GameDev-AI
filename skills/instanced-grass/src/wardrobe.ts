import * as T from "three";

type Part = "Body"|"Hair"|"Dress"|"Face";
type Params = {part:Part; floats:{name:string;value:number}[]; colors:{name:string;value:{r:number;g:number;b:number}}[]};
export interface Sunlight {
  fireCenter:T.IUniform<T.Vector4>; bladeLight:T.IUniform<T.Vector4>;
  emberColor:T.IUniform<T.Color>; fireLight:T.IUniform<number>;
  sun:T.IUniform<T.Vector3>; solarTint:T.IUniform<T.Color>; daylight:T.IUniform<T.Vector2>;
}
const vertexShader = `
#include <common>
#include <skinning_pars_vertex>
varying vec2 atlas;
varying vec3 n,v;
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 p=modelViewMatrix*vec4(transformed,1.);
  n=normalize(normalMatrix*objectNormal); v=-p.xyz; atlas=uv;
  gl_Position=projectionMatrix*p;
}`;
// Data channels follow YaeMikoBake, ToonBody and ToonFace. Do not treat
// diffuse alpha as transparency, or use the 512px ID mask as the face SDF.
const fragmentShader = `
uniform sampler2D pigment,packedLight,ramp,metalMap,faceSdf;
uniform vec3 sun,solarTint,faceForward,warmShade,coolShade;
uniform vec2 daylight;
uniform vec4 useBands;
uniform float metalPower,metalScale,matcapGain,lightArea,rampWidth,emission;
uniform vec3 emissionColor;
uniform float powers[5], specGain[5];
const float exposureEV=-.06, jewelryGain=.85, faceSoftness=.035;
const float shadowDepth=.78, silkSheen=.8, rimGain=.65;
varying vec2 atlas;
varying vec3 n,v;
void main(){
  vec4 paint=texture2D(pigment,atlas), mask=texture2D(packedLight,atlas);
  vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.),V=normalize(v);
  vec3 L=normalize(mat3(viewMatrix)*sun);
  // Keep the sky fill distinct from the sun. A brighter sky should not
  // multiply every texel (including unlit eyes and hair) by the sun intensity.
  float warmth=clamp(.5+(solarTint.r-1.)*1.25,0.,1.);
  float nv=clamp(dot(N,V),0.,1.);
  float sky=1.65*daylight.y/(.65+daylight.y);
  float direct=1.8*daylight.x/(.8+daylight.x);
  vec3 key=mix(vec3(1.),solarTint,.62)*direct;
  vec3 col;
  #ifdef FACE
    vec2 horizontal=normalize(sun.xz);
    float side=dot(horizontal,vec2(faceForward.z,-faceForward.x));
    vec2 uv=vec2(side<0.?1.-atlas.x:atlas.x,atlas.y);
    float threshold=acos(clamp(dot(horizontal,faceForward.xz),-1.,1.))*.31830989;
    float dist=texture2D(faceSdf,uv).a-(threshold-.055);
    float edge=max(faceSoftness,.56*fwidth(dist));
    float lit=smoothstep(-edge,edge,dist);
    vec3 shade=mix(coolShade,warmShade,warmth);
    // The face ID mask protects eyebrows and eye whites from cheek shading.
    float skin=smoothstep(.12,.85,mask.r);
    vec3 pigmentShadow=mix(vec3(1.),shade,skin*shadowDepth*(1.-lit));
    vec3 radiance=sky*vec3(.59,.58,.59)+key*(.22+.18*lit);
    col=paint.rgb*pigmentShadow*mix(vec3(.8*sky+.12*direct),radiance,skin);
    col*=mix(vec3(1.,.89,.88),vec3(1.),smoothstep(.02,.75,nv));
  #else
    // Keep the original material ID order: 2 / 5 / 3 / 4 / 1.
    int row=int(mask.a>=.8?useBands.x:mask.a>=.6?4.*useBands.w:mask.a>=.4?2.*useBands.y:mask.a>=.2?3.*useBands.z:0.);
    float diffuse=dot(N,L)*.5+.5;
    float value=mask.g<.05?0.:mask.g>.95?1.:.5*(diffuse+mask.g);
    #ifdef DRESS
      if(!gl_FrontFacing)value=0.;
    #endif
    float width=max(.018,min(.055,.65*fwidth(value)));
    float lit=smoothstep(lightArea-width,lightArea+width,value);
    float x=clamp(1.-(lightArea-value)/max(.001,lightArea*rampWidth),.003,.997);
    float y=.95-float(row)*.1;
    vec3 tint=mix(texture2D(ramp,vec2(x,y-.5)).rgb,texture2D(ramp,vec2(x,y)).rgb,warmth);
    vec3 shade=mix(vec3(1.),tint*vec3(.94,.89,.96),shadowDepth*(1.-lit));
    vec3 radiance=sky*vec3(.56,.57,.61)+key*(.23+.23*lit);
    col=paint.rgb*max(shade,vec3(.08))*radiance*(.8+.2*clamp(mask.g*2.,0.,1.));
    vec3 H=normalize(L+V);
    float nh=max(dot(N,H),0.);
    float metal=step(.9,mask.r);
    float gloss=pow(nh,powers[row]);
    vec3 spec=paint.rgb*mask.r*smoothstep(1.-mask.b,1.045-mask.b,gloss)*specGain[row];
    #ifdef HAIR
      // Reconstruct the direction of the locks on the deformed surface.
      vec3 strand=dFdx(v)*dFdy(atlas.x)-dFdy(v)*dFdx(atlas.x);
      strand*=inversesqrt(max(1.e-18,dot(strand,strand)));
      float th=dot(strand,H);
      float band=pow(max(0.,1.-th*th),11.);
      spec+=vec3(.29,.145,.16)*band*(.52+mask.b)*smoothstep(.08,.55,nh);
      col*=vec3(1.05,.91,.97);
    #else
      float cloth=smoothstep(.025,.21,mask.r);
      #ifdef DRESS
        cloth=1.;
      #endif
      float thread=pow(nh,20.)*.15+pow(1.-nv,3.)*.085;
      vec3 luster=mix(paint.rgb,vec3(1.,.83,.91),.24);
      col+=silkSheen*cloth*(1.-metal)*thread*luster*(.48*sky+.52*key);
    #endif
    float cap=texture2D(metalMap,N.xy*.5+.5).r*matcapGain;
    vec3 jewelry=paint.rgb*(cap/(.75+cap))+vec3(1.,.84,.63)*mask.b*min(1.,pow(nh,metalPower)*metalScale);
    col+=mix(spec,jewelryGain*jewelry,metal)*(.21+.79*lit)*key;
    col+=paint.rgb*paint.a*emission*emissionColor*.26;
    float rim=pow(1.-nv,3.)*smoothstep(-.35,.5,dot(N,L));
    col+=rimGain*rim*key*vec3(.23,.145,.12);
  #endif
  col*=exp2(exposureEV);
  // Roll off hot jewelry in luminance order rather than clipping RGB channels.
  float peak=max(col.r,max(col.g,col.b));
  col/=1.+.55*max(peak-.78,0.);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function wardrobe(base:string, light:Sunlight, load:(url:string,color:boolean)=>Promise<T.Texture>) {
  const response=await fetch(base+"MaterialParams.json");
  if (!response.ok) throw Error("Missing wardrobe parameters: "+response.status);
  const {parts}:{parts:Params[]}=await response.json();
  const maps=new Map<string,T.Texture>();
  const materials=new Map<string,T.ShaderMaterial>();
  const facing=new T.Vector3(0,0,1);
  const dispose=()=>{maps.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());};
  try {
    const textures=["Body_Diffuse","Face_Diffuse","Hair_Diffuse","Body_Ramp","Hair_Ramp",
      "Body_LightMap","Hair_LightMap","FaceMap","MetalMap","Face_LightMap"];
    // Decode two at a time to bound transient memory on integrated GPUs.
    for (let i=0;i<textures.length;i+=2) {
      const loaded=await Promise.allSettled(textures.slice(i,i+2).map(async name=>{
        maps.set(name,await load(base+name+".png",/Diffuse|Ramp/.test(name)));
      }));
      for (const result of loaded) if (result.status==="rejected") throw result.reason;
    }
    for (const {part,floats,colors} of parts) {
      const number=(key:string)=>{
        const f=floats.find(k=>k.name===key);
        if (!f) throw Error("Missing "+part+"."+key);
        return f.value;
      };
      const color=(key:string)=>{
        const {r,g,b}=colors.find(k=>k.name===key)!.value;
        return new T.Color(r,g,b);
      };
      const slot=part==="Dress"?"Body":part;
      materials.set(part,new T.ShaderMaterial({
        name:"Yae / "+part, side:T.DoubleSide, vertexShader, fragmentShader,
        defines:{[part.toUpperCase()]:1},
        uniforms:{...light,faceForward:{value:facing},pigment:{value:maps.get(slot+"_Diffuse")},
          packedLight:{value:maps.get(part==="Face"?"FaceMap":slot+"_LightMap")},
          ramp:{value:maps.get(slot+"_Ramp")},metalMap:{value:maps.get("MetalMap")},faceSdf:{value:maps.get("Face_LightMap")},
          powers:{value:["",2,3,4,5].map(i=>number("_Shininess"+i))},
          specGain:{value:["",2,3,4,5].map(i=>number("_SpecMulti"+i))},
          rampWidth:{value:number("_ShadowRampWidth")},emission:{value:number("_EmissionScaler")},
          emissionColor:{value:color("_EmissionColor_MHY")},
          metalPower:{value:number("_MTShininess")},
          metalScale:{value:number("_MTSpecularScale")},matcapGain:{value:number("_MTMapBrightness")},
          lightArea:{value:number("_LightArea")},useBands:{value:[2,3,4,5].map(i=>number("_UseMaterial"+i))},
          coolShade:{value:color("_CoolShadowMultColor")},warmShade:{value:color("_FirstShadowMultColor")},
        },
      }));
    }
    const viewport = new T.Vector2();
    const ink = new T.ShaderMaterial({
      name:"Yae / silhouette", side:T.BackSide, depthWrite:false,
      uniforms:{viewport:{value:viewport}},
      vertexShader: vertexShader.replace("void main()", "uniform vec2 viewport;void main()")
        .replace("gl_Position=projectionMatrix*p;", `
          gl_Position=projectionMatrix*p;
          float taper=clamp(3.4/max(.01,-p.z),.35,1.45);
          gl_Position.xy+=n.xy*gl_Position.w*2.*.85*taper/viewport;
          gl_Position.z+=.000035*gl_Position.w;
        `),
      fragmentShader:`
        void main(){
          gl_FragColor=vec4(.073,.021,.037,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    ink.onBeforeRender=renderer=>{ renderer.getDrawingBufferSize(viewport); };
    function outline(mesh:T.SkinnedMesh) {
      const hull=new T.SkinnedMesh(mesh.geometry,ink);
      hull.name="Ink / "+mesh.name;
      hull.frustumCulled=false;
      hull.bind(mesh.skeleton,mesh.bindMatrix);
      hull.renderOrder=mesh.renderOrder+1;
      mesh.add(hull);
    }
    return {materials,facing,outline,dispose(){ink.dispose();dispose();}};
  } catch(error) {dispose();throw error;}
}
