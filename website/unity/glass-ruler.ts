import * as T from "three";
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
    mat.uniforms.studyStripe={value:stripe};
    mat.fragmentShader=mat.fragmentShader.replace("void main()", `
      uniform sampler2D studyStripe;
      uniform vec3 _WorldSpaceCameraPos;
      void main()`).replace("SV_Target0 = u_xlat0;",`
      vec3 incident=-normalize(vs_TEXCOORD1);
      vec3 origin=_WorldSpaceCameraPos-vs_TEXCOORD1;
      vec3 ray=refract(incident,normalize(vs_NORMAL0),mix(1.,.78,clamp(_RefractIntensity,0.,1.)));
      float t=(1.65-origin.z)/max(ray.z,.001);
      vec2 p=origin.xy+t*ray.xy;
      vec2 st=(p-vec2(0.,1.24))/vec2(6.,.21)+.5;
      float coverage=1.-smoothstep(.5-fwidth(st.y),.5,abs(st.y-.5));
      if (abs(st.x-.5)<.5 && ray.z>0. && t>0.) {
        vec3 through=pow(texture(studyStripe,st).rgb,vec3(1./2.2));
        u_xlat0.rgb=mix(u_xlat0.rgb,through*mix(vec3(1.),_RefractColor.rgb,.28),.81*coverage);
        u_xlat0.a=max(.88,u_xlat0.a);
      }
      SV_Target0 = u_xlat0;`);
  }
  return ()=>{plate.removeFromParent();plate.geometry.dispose();plate.material.dispose();};
}
