import * as T from "three";
import { slider } from "./behaviors/types";
import type { TextureFactory } from "./study-room";

// Place a physical scale behind the glass. The source shader uses two
// precomputed maps, so intersect a refracted ray with that same scale
// separately and retain the original reflected highlight and glass tint.
export function glassRuler(scene:T.Scene, materials:T.ShaderMaterial[], texture:TextureFactory) {
  const stripe = texture(1024,64,(u,v)=>{
    const tick=u*40, x=Math.round(tick);
    if(v<.1 || v>.90) return [.11,.20,.27];
    if(Math.abs(tick-x)<.055 && v<(x%5===0?.83:.51)) return [.06,.14,.24];
    return x%10===0 ? [1,.52,.18] : [.99,.88,.60];
  });
  stripe.colorSpace=T.SRGBColorSpace;
  stripe.wrapS=T.ClampToEdgeWrapping;
  const plate=new T.Mesh(new T.PlaneGeometry(6,.21),new T.MeshBasicMaterial({map:stripe,side:T.DoubleSide}));
  plate.position.set(0,1.24,-1.65);
  plate.userData.studyBackdrop=true;
  scene.add(plate);
  for (const mat of materials) {
    // A half-width of one clamps both Fresnel limits to [0, 1] for
    // every threshold. Leave room for the angle control on both glasses.
    mat.uniforms._RefractSmooth.value=.32;
    mat.uniforms.studyStripe={value:stripe};
    const dispersion=mat.uniforms.glassDispersion={value:.012};
    mat.userData.studyFields=[slider("Color dispersion","色散",.012,0,.05,.001,v=>dispersion.value=v)];
    mat.fragmentShader=mat.fragmentShader.replace("void main()", `
      uniform sampler2D studyStripe;
      uniform highp float glassDispersion;
      uniform vec3 _WorldSpaceCameraPos;
      void main()`)
      .replace("float(1.0) / u_xlat16_2;", "1. / max(u_xlat16_2, .0001);")
      .replace("SV_Target0 = u_xlat0;",`
      vec3 incident=-normalize(vs_TEXCOORD1);
      vec3 origin=_WorldSpaceCameraPos-vs_TEXCOORD1;
      vec3 ray=refract(incident,normalize(vs_NORMAL0),mix(1.,.78,clamp(_RefractIntensity,0.,1.)));
      vec3 normal=normalize(vs_NORMAL0);
      float facing=clamp(dot(-incident,normal),0.,1.);
      float rim=pow(1.-facing,3.);
      float sky=smoothstep(-.3, .83,normal.y);
      float strip=exp(-pow(abs(normal.x+normal.y*.34+.55),2.)*290. - pow(abs(normal.y-.34),2.)*8.);
      u_xlat0.rgb*=.42+.24*sky;
      u_xlat0.rgb+=vec3(.25,.5,.74)*rim + vec3(.94,.98,1.)*strip;
      u_xlat0.a=clamp(.18+.62*u_xlat0.a+.37*rim,0.,1.);
      float t=(1.65-origin.z)/max(ray.z,.001);
      vec2 p=origin.xy+t*ray.xy;
      vec2 st=(p-vec2(0.,1.24))/vec2(6.,.21)+.5;
      float coverage=1.-smoothstep(.5-fwidth(st.y),.5,abs(st.y-.5));
      if (abs(st.x-.5)<.5 && ray.z>0. && t>0.) {
        vec2 shift=vec2(normal.x,normal.y*11.)*glassDispersion*_RefractIntensity;
        vec3 through=vec3(texture(studyStripe,st+shift).r,texture(studyStripe,st).g,texture(studyStripe,st-shift).b);
        through=pow(through,vec3(1./2.2));
        u_xlat0.rgb=mix(u_xlat0.rgb,through*mix(vec3(1.),_RefractColor.rgb,.28),.81*coverage);
        u_xlat0.a=max(.94*coverage,u_xlat0.a);
      }
      SV_Target0 = u_xlat0;`);
  }
  return ()=>{plate.removeFromParent();plate.geometry.dispose();plate.material.dispose();};
}
