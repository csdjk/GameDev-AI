import * as T from "three";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Values } from "../catalog/data";
import { createReflectionFilter, reflectionDimensions } from "./reflection-filter";
export const ssprDimensions=reflectionDimensions;

/** Adapt LearnURP's compute scatter to WebGL2 rasterization. One visible
 * color/depth sample per reflection texel; mirror its reconstructed world
 * position. Depth testing is a deterministic replacement for racing writes
 * to PosWSyRT: the lower source world height wins the destination pixel. */
const scatterVertex=/* glsl */`
uniform sampler2D sceneColor;
uniform highp sampler2D sceneDepth;
uniform mat4 inverseVP, viewProjection;
uniform vec2 scatterSize,sampleSize,sourceSize;
uniform vec4 floorBounds;
uniform float planeY, edgeFade, maxSplat;
varying vec4 reflectedColor;
vec3 reconstruct(vec2 uv,float d){
  vec4 p=inverseVP*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
vec4 mirrorProject(vec3 p){
  p.y=2.*planeY-p.y;
  return viewProjection*vec4(p,1.);
}
void main(){
  vec2 uv=(floor(position.xy*sourceSize)+.5)/sourceSize;
  float d=texture2D(sceneDepth,uv).r;
  vec3 p=reconstruct(uv,d);
  float height=p.y-planeY;
  vec4 q=mirrorProject(p);
  reflectedColor=vec4(0.);
  // Exclude the studio sweep and the receiving surface. A slightly
  // conservative height epsilon avoids self-scattering at depth resolve
  // precision boundaries (the courtyard is the only reflection source).
  if(d>=.999999||height<.015||height>3.1||
     p.x<floorBounds.x-.1||p.x>floorBounds.y+.1||
     p.z<floorBounds.z-.1||p.z>floorBounds.w+.1||q.w<=.0001){
    gl_Position=vec4(3.,3.,3.,1.);gl_PointSize=1.;return;
  }
  vec2 ndc=q.xy/q.w;
  if(any(greaterThan(abs(ndc),vec2(1.02)))){
    gl_Position=vec4(3.,3.,3.,1.);gl_PointSize=1.;return;
  }
  // Measure the local projection footprint. Reject depth discontinuities
  // rather than stretching a foreground sample across a distant surface.
  float footprint=max(scatterSize.x/sampleSize.x,scatterSize.y/sampleSize.y);
  for(int axis=0;axis<2;axis++){
    vec2 offset=axis==0?vec2(1./sampleSize.x,0.):vec2(0.,1./sampleSize.y);
    vec2 next=(floor(clamp(position.xy+offset,vec2(.00001),vec2(.99999))*sourceSize)+.5)/sourceSize;
    float nd=texture2D(sceneDepth,next).r;
    if(nd>=.999999)continue;
    vec3 n=reconstruct(next,nd);
    vec4 r=mirrorProject(n);
    if(r.w<=.0001||length(n-p)>.13)continue;
    vec2 delta=(r.xy/r.w-ndc)*scatterSize*.5;
    footprint=max(footprint,max(abs(delta.x),abs(delta.y)));
  }
  float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  float fade=smoothstep(0.,max(.001,edgeFade),border);
  reflectedColor=vec4(texture2D(sceneColor,uv).rgb,fade);
  // Preserve original SSPR's smallest-height collision rule, not draw order.
  gl_Position=vec4(q.xy,(height/(height+1.)*2.-1.)*q.w,q.w);
  // A solid coverage splat avoids a partially covered nearer sample
  // erasing the fully covered pixel behind it.
  gl_PointSize=clamp(footprint+0.65,1.5,maxSplat);
}
`;
export function installSspr(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,register:(effect?:StudioPostEffect)=>void) {
  const filter=createReflectionFilter(renderer,camera,"sspr");
  const common=filter.common;
  const uniforms={
    ...common,viewProjection:common.currentVP,scatterSize:{value:new T.Vector2(1,1)},sampleSize:{value:new T.Vector2(1,1)},
    edgeFade:{value:.09},maxSplat:{value:Math.min(6,Number(renderer.getContext().getParameter(renderer.getContext().ALIASED_POINT_SIZE_RANGE)?.[1]??6))},
  };
  const geometry=new T.BufferGeometry();
  const material=new T.ShaderMaterial({
    uniforms,vertexShader:scatterVertex,
    fragmentShader:"varying vec4 reflectedColor;void main(){float a=reflectedColor.a;if(a<=.005)discard;gl_FragColor=vec4(reflectedColor.rgb*a,a);}",
    depthTest:true,depthWrite:true,blending:T.NoBlending,toneMapped:false,
  });
  const scatter=new T.Points(geometry,material);scatter.frustumCulled=false;
  const scene=new T.Scene(),screenCamera=new T.Camera();scene.add(scatter);
  let sw=0,sh=0,disposed=false;
  register((color,depth,w,h,captureVP)=>filter.render(color,depth,w,h,captureVP,(_target,width,height)=>{
    // Supersample the destination without pretending repeated camera
    // depth texels contain new geometry.
    const x=Math.min(w,width),y=Math.min(h,height);
    if(x!==sw||y!==sh){
      sw=x;sh=y;const positions=new Float32Array(x*y*3);
      for(let j=0,i=0;j<y;j++)for(let k=0;k<x;k++,i+=3){positions[i]=(k+.5)/x;positions[i+1]=(j+.5)/y;}
      geometry.dispose();geometry.setAttribute("position",new T.BufferAttribute(positions,3));
      uniforms.sampleSize.value.set(x,y);
    }
    uniforms.scatterSize.value.set(width,height);
    renderer.render(scene,screenCamera);
  }));
  return {
    set(values:Values){
      filter.set(values);
      uniforms.edgeFade.value=typeof values.ssprEdgeFade==="number"&&Number.isFinite(values.ssprEdgeFade)?T.MathUtils.clamp(values.ssprEdgeFade,.02,.25):.09;
    },
    dispose(){if(disposed)return;disposed=true;register();geometry.dispose();material.dispose();filter.dispose();}
  };
}
