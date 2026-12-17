import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Values } from "../catalog/data";
import { createReflectionFilter, reflectionVertex, reflectionReceiver } from "./reflection-filter";

/** LearnURP SSR: trace each visible receiver's reflected view ray against
 * camera depth. Unlike SSPR there is no mirrored world scatter pass. */
const fragment=/* glsl */`
varying vec2 vUv;
uniform sampler2D sceneColor;
${reflectionReceiver}
uniform mat4 vp,view;
uniform float maxDistance,thickness,edgeFade;
uniform int steps;
float sceneGap(vec2 uv,float rayDepth,out vec3 world) {
  // Depth is point sampled. Reconstruct from the actual texel center so
  // the ray doesn't disagree with the sampled pixel at subpixel edges.
  vec2 pixelUV=(floor(uv*sourceSize)+.5)/sourceSize;
  float d=texture2D(sceneDepth,pixelUV).r;
  if(d>=.999999){world=vec3(0.);return -1.e4;}
  world=reconstruct(pixelUV,d);
  if(world.y<planeY+.018||world.y>planeY+3.2||
     world.x<floorBounds.x-.12||world.x>floorBounds.y+.12||
     world.z<floorBounds.z-.12||world.z>floorBounds.w+.12)return -1.e4;
  return rayDepth+(view*vec4(world,1.)).z;
}
vec4 trace(vec3 origin,vec3 direction,out float hitHeight) {
  hitHeight=1.;
  vec3 start=origin+vec3(0.,.018,0.)+direction*.025;
  vec3 end=start+direction*maxDistance;
  float startDepth=-(view*vec4(start,1.)).z;
  float endDepth=-(view*vec4(end,1.)).z;
  if(startDepth<=.001)return vec4(0.);
  if(endDepth<.08){
    end=mix(start,end,clamp((startDepth-.08)/max(startDepth-endDepth,.0001),0.,1.));
    endDepth=-(view*vec4(end,1.)).z;
  }
  vec4 a=vp*vec4(start,1.),b=vp*vec4(end,1.);
  if(a.w<=0.||b.w<=0.)return vec4(0.);
  vec2 uv0=a.xy/a.w*.5+.5,uv1=b.xy/b.w*.5+.5;
  vec2 delta=uv1-uv0;
  float nPixels=max(abs(delta.x*sourceSize.x),abs(delta.y*sourceSize.y));
  if(nPixels<1.)return vec4(0.);
  // Limit the walk to the portion of the ray that stays on screen.
  float limit=1.;
  for(int axis=0;axis<2;axis++){
    float v=axis==0?delta.x:delta.y,p=axis==0?uv0.x:uv0.y;
    if(v>.000001)limit=min(limit,(.999-p)/v);
    else if(v<-.000001)limit=min(limit,(.001-p)/v);
  }
  if(limit<=0.)return vec4(0.);
  int count=int(clamp(ceil(nPixels*limit/2.),1.,float(steps)));
  float prev=0.;
  for(int i=1;i<=128;i++){
    if(i>count)break;
    float s=limit*float(i)/float(count);
    vec2 uv=mix(uv0,uv1,s);
    // Perspective-correct depth along the projected line.
    float rd=1./mix(1./startDepth,1./endDepth,s);
    vec3 world;float gap=sceneGap(uv,rd,world);
    if(gap>=0.){
      float lo=prev,hi=s;
      // A depth crossing is refined before checking thickness; a distant
      // silhouette is not an automatic hit.
      for(int j=0;j<5;j++){
        float m=(lo+hi)*.5;
        vec3 ignored;
        float g=sceneGap(mix(uv0,uv1,m),1./mix(1./startDepth,1./endDepth,m),ignored);
        if(g>=0.)hi=m;else lo=m;
      }
      uv=mix(uv0,uv1,hi);
      rd=1./mix(1./startDepth,1./endDepth,hi);
      gap=sceneGap(uv,rd,world);
      if(gap>=0.&&gap<thickness){
        vec3 offset=world-start;float traveled=dot(offset,direction);
        // Reject unrelated surfaces behind an edge or near the ray origin.
        float perpendicular=length(offset-direction*traveled);
        float tolerance=max(thickness,.035);
        if(traveled>.025&&traveled<=maxDistance&&perpendicular<tolerance){
          float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
          float coverage=smoothstep(0.,edgeFade,border)*(1.-smoothstep(thickness*.45,thickness,gap))*
            (1.-smoothstep(maxDistance*.75,maxDistance,traveled))*(1.-smoothstep(tolerance*.4,tolerance,perpendicular));
          hitHeight=heightCode(max(0.,world.y-planeY));
          return vec4(texture2D(sceneColor,uv).rgb,coverage);
        }
      }
    }
    prev=s;
  }
  return vec4(0.);
}
void main(){
  vec3 world;
  if(!receiverAt(vUv,world)){gl_FragColor=vec4(0.);gl_FragDepth=1.;return;}
  vec3 ray=reflect(normalize(world-eye),vec3(0.,1.,0.));
  float hitHeight;vec4 hit=trace(world,ray,hitHeight);
  gl_FragColor=vec4(hit.rgb*hit.a,hit.a);
  gl_FragDepth=hit.a>.003?hitHeight:1.;
}
`;
export function installSsr(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,register:(effect?:StudioPostEffect)=>void) {
  const filter=createReflectionFilter(renderer,camera,"ssr");
  const uniforms={...filter.common,vp:filter.common.currentVP,view:{value:new T.Matrix4()},
    maxDistance:{value:8},thickness:{value:.13},edgeFade:{value:.08},steps:{value:96}};
  const material=new T.ShaderMaterial({
    uniforms,vertexShader:reflectionVertex,fragmentShader:fragment,
    depthTest:true,depthWrite:true,depthFunc:T.AlwaysDepth,blending:T.NoBlending,toneMapped:false,
  });
  const quad=new FullScreenQuad(material);
  const canvas=renderer.domElement;
  const mobile=typeof matchMedia==="function"&&matchMedia("(pointer:coarse)").matches;
  let disposed=false;
  register((color,depth,w,h,captureVP)=>filter.render(color,depth,w,h,captureVP,()=>{
    uniforms.view.value.copy(camera.matrixWorldInverse);
    quad.render(renderer);
  }));
  const num=(v:unknown,f:number,min:number,max:number)=>typeof v==="number"&&Number.isFinite(v)?T.MathUtils.clamp(v,min,max):f;
  return {
    set(values:Values){
      filter.set(values);
      uniforms.maxDistance.value=num(values.ssrDistance,8,2,12);
      uniforms.thickness.value=num(values.ssrThickness,.13,.04,.4);
      uniforms.edgeFade.value=num(values.ssrEdgeFade,.08,.02,.25);
      uniforms.steps.value=mobile?Math.min(64,Math.round(num(values.ssrSteps,96,24,128))):Math.round(num(values.ssrSteps,96,24,128));
      canvas.dataset.ssrSteps=String(uniforms.steps.value);
    },
    dispose(){if(disposed)return;disposed=true;register();material.dispose();quad.dispose();filter.dispose();delete canvas.dataset.ssrSteps;}
  };
}
