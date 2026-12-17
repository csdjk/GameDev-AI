import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { Values } from "../catalog/data";
import { ssprFloorY, ssprFloorBounds } from "./sspr-courtyard";

export type ReflectionKind = "ssr" | "sspr";
export type ReflectionQuality = "low" | "balanced" | "high" | "ultra";

// Relative to the actual camera color/depth buffer, not the CSS viewport.
// Keep the allocation of both raw history slots and all filter targets bounded.
export function reflectionDimensions(w:number,h:number,quality:ReflectionQuality,mobile=false) {
  const fraction=quality==="ultra"?1.5:quality==="high"?1:quality==="balanced"?.75:.5;
  const maxSide=mobile?960:2560, maxPixels=mobile?640000:2600000;
  const ratio=Math.min(fraction,maxSide/Math.max(w,h),Math.sqrt(maxPixels/Math.max(1,w*h)));
  return [Math.max(1,Math.floor(w*ratio)),Math.max(1,Math.floor(h*ratio))] as const;
}

export const reflectionVertex="varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
/** Both algorithms encode reflected source height in the depth attachment.
 * It is NOT camera depth. The receiver test always uses the actual camera
 * depth, sampled at the texel center, even when the reflection is supersampled. */
export const reflectionReceiver=/* glsl */`
uniform highp sampler2D sceneDepth;
uniform mat4 inverseVP;
uniform vec2 sourceSize;
uniform vec3 eye;
uniform vec4 floorBounds;
uniform float planeY;
vec3 reconstruct(vec2 uv,float d){
  vec4 p=inverseVP*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
bool onScreen(vec2 uv){return all(greaterThanEqual(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)));}
bool withinFloor(vec3 w){
  return w.x>=floorBounds.x&&w.x<=floorBounds.y&&w.z>=floorBounds.z&&w.z<=floorBounds.w;
}
bool receiverAt(vec2 uv,out vec3 w) {
  w=vec3(0.);
  if(!onScreen(uv))return false;
  vec2 center=(floor(uv*sourceSize)+.5)/sourceSize;
  float d=texture2D(sceneDepth,center).r;
  if(d>=.999999)return false;
  vec3 samplePoint=reconstruct(center,d);
  if(abs(samplePoint.y-planeY)>.015||!withinFloor(samplePoint))return false;
  // Intersect the true subpixel ray with the plane. Sampling one camera
  // depth pixel twice is not the same as inventing two different depths.
  vec3 direction=reconstruct(uv,.9)-eye;
  if(abs(direction.y)<.00001)return false;
  float t=(planeY-eye.y)/direction.y;
  if(t<=0.)return false;
  w=eye+direction*t;
  return withinFloor(w);
}
float sourceHeight(float encoded){return encoded/max(1.-encoded,.0001);}
float heightCode(float h){return h/(h+1.);}
`;

const resolveFragment=/* glsl */`
varying vec2 vUv;
${reflectionReceiver}
uniform sampler2D rawColor, oldColor;
uniform highp sampler2D rawHeight,oldHeight;
uniform mat4 currentVP,oldVP;
uniform vec2 reflectionPixel;
uniform float fillRadius;
uniform bool fillEnabled,historyReady;
vec4 rawAt(vec2 uv){return onScreen(uv)?texture2D(rawColor,uv):vec4(0.);}
float agreement(float a,float b,float distance){
  if(max(a,b)>=.995)return 0.;
  float tolerance=.10+distance*.025;
  return 1.-smoothstep(tolerance,tolerance*2.5,abs(sourceHeight(a)-sourceHeight(b)));
}
vec3 rgbOf(vec4 p){return p.rgb/max(p.a,.0001);}
void writeSample(vec4 p,float h){gl_FragColor=p;gl_FragDepth=h;}
bool oldSample(vec2 uv,float code,out vec4 history) {
  history=vec4(0.);
  if(!historyReady||code>=.995)return false;
  vec3 ray=reconstruct(uv,.9)-eye;
  if(abs(ray.y)<.00001)return false;
  float y=planeY-sourceHeight(code);
  float t=(y-eye.y)/ray.y;
  if(t<=0.)return false;
  vec3 reflected=eye+ray*t;
  vec4 prev=oldVP*vec4(reflected,1.);
  if(prev.w<=.0001)return false;
  vec2 oldUV=prev.xy/prev.w*.5+.5;
  if(!onScreen(oldUV))return false;
  float oldCode=texture2D(oldHeight,oldUV).r;
  if(agreement(code,oldCode,0.)<.8)return false;
  // The source must still be inside the current camera, and either
  // currently visible or behind a real opaque occluder. Never revive an
  // off-screen source, sky pixel, or a sample from an unrelated far plane.
  vec3 source=reflected;source.y=2.*planeY-reflected.y;
  if(!withinFloor(source)||source.y<planeY+.015||source.y>planeY+3.2)return false;
  vec4 clip=currentVP*vec4(source,1.);
  if(clip.w<=.0001)return false;
  vec2 currentUV=clip.xy/clip.w*.5+.5;
  if(!onScreen(currentUV))return false;
  vec2 pixelUV=(floor(currentUV*sourceSize)+.5)/sourceSize;
  float actualDepth=texture2D(sceneDepth,pixelUV).r;
  if(actualDepth>=.999999)return false;
  vec3 actual=reconstruct(pixelUV,actualDepth);
  if(actual.y<planeY+.012||!withinFloor(actual)||length(actual-eye)>length(source-eye)+.10)return false;
  history=texture2D(oldColor,oldUV);
  return history.a>.2;
}
void main(){
  vec2 uv=vUv;vec3 receiver;
  if(!receiverAt(uv,receiver)){writeSample(vec4(0.),1.);return;}
  vec4 center=rawAt(uv);
  float code=texture2D(rawHeight,uv).r;
  float confidence=0.,support=0.,estimated=0.;
  vec3 total=vec3(0.),lo=vec3(1.e4),hi=vec3(0.);
  // Search independently in opposite directions. A small asymmetric
  // missing strip can be bridged without expanding a single silhouette.
  if(fillEnabled&&center.a<.94){
    for(int axis=0;axis<4;axis++){
      vec2 direction=axis==0?vec2(1.,0.):axis==1?vec2(0.,1.):axis==2?vec2(.7071,.7071):vec2(.7071,-.7071);
      vec4 a=vec4(0.),b=vec4(0.);
      vec2 aUV=uv,bUV=uv;
      float da=0.,db=0.;
      for(int i=1;i<=6;i++){
        float r=max(1.,fillRadius*float(i)/6.);
        vec2 offset=direction*r/sourceSize;
        if(a.a<.13){aUV=uv-offset;a=rawAt(aUV);da=r;}
        if(b.a<.13){bUV=uv+offset;b=rawAt(bUV);db=r;}
        if(a.a>=.13&&b.a>=.13)break;
      }
      if(min(a.a,b.a)<.13)continue;
      float ha=texture2D(rawHeight,aUV).r,hb=texture2D(rawHeight,bUV).r;
      float same=agreement(ha,hb,da+db);
      if(center.a>.15&&code<.995)same*=max(agreement(code,ha,da),agreement(code,hb,db));
      vec3 ca=rgbOf(a),cb=rgbOf(b);
      float colorDelta=length(ca-cb)/max(.25,max(length(ca),length(cb)));
      same*=1.-smoothstep(.22,.85,colorDelta);
      float weight=min(a.a,b.a)*same*(1.-.40*clamp((da+db)/(2.*max(fillRadius,1.)),0.,1.));
      if(weight<.001)continue;
      float f=da/(da+db);
      total+=mix(ca,cb,f)*weight;
      estimated+=mix(sourceHeight(ha),sourceHeight(hb),f)*weight;
      support+=weight;confidence=max(confidence,weight);
      lo=min(lo,min(ca,cb));hi=max(hi,max(ca,cb));
    }
  }
  vec3 currentColor=rgbOf(center);
  if(center.a>.12){lo=min(lo,currentColor);hi=max(hi,currentColor);}
  if(support>.001) {
    float fill=(1.-center.a)*confidence*.93;
    center=vec4(center.rgb+total/support*fill,center.a+fill);
    if(code>=.995||center.a-fill<.13)code=heightCode(estimated/support);
  }
  if(historyReady&&center.a>.10&&code<.995) {
    vec4 previous;
    if(oldSample(uv,code,previous)){
      // Clamp previous color to compatible local source colors. With no
      // local support it cannot create an isolated ghost.
      if(support<.001){
        lo=hi=rgbOf(center);
        for(int i=0;i<4;i++){
          vec2 axis=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.);
          vec2 tap=uv+axis*reflectionPixel;
          vec4 n=rawAt(tap);
          if(n.a>.2&&agreement(code,texture2D(rawHeight,tap).r,1.)>.5){
            lo=min(lo,rgbOf(n));hi=max(hi,rgbOf(n));
          }
        }
      }
      vec3 prior=clamp(rgbOf(previous),lo,hi);
      // One previous raw frame, no recursive history: even moving actors
      // cannot leave a persistent reflection trail. Only supported holes
      // may gain confidence; a currently valid sample simply stabilizes.
      float gain=fillEnabled&&support>.001?(1.-center.a)*min(previous.a,confidence)*.55:0.;
      float alpha=clamp(center.a+gain,0.,1.);
      vec3 blended=mix(rgbOf(center),prior,.43*smoothstep(.2,.75,previous.a));
      center=vec4(blended*alpha,alpha);
    }
  }
  writeSample(center,center.a>.003?code:1.);
}
`;

const gaussianFragment=/* glsl */`
varying vec2 vUv;
${reflectionReceiver}
uniform sampler2D inputColor;
uniform highp sampler2D guideHeight;
uniform vec2 axis;
uniform float sigma;
void main(){
  vec3 w;
  if(!receiverAt(vUv,w)){gl_FragColor=vec4(0.);return;}
  float center=texture2D(guideHeight,vUv).r;
  vec4 sum=vec4(0.);float weights=0.;
  // Separable nine-tap Gaussian. Keep color and confidence premultiplied
  // throughout, rather than filtering RGB into black invalid texels.
  for(int i=-4;i<=4;i++){
    float x=float(i);
    float weight=exp(-.5*x*x/2.25);
    vec2 tap=vUv+axis*x*sigma/sourceSize;
    vec4 value=onScreen(tap)?texture2D(inputColor,tap):vec4(0.);
    float height=texture2D(guideHeight,tap).r;
    if(center<.995&&height<.995)
      weight*=1.-smoothstep(.10,.36,abs(sourceHeight(center)-sourceHeight(height)));
    sum+=value*weight;weights+=weight;
  }
  gl_FragColor=sum/max(weights,.0001);
}
`;
const compositeFragment=/* glsl */`
varying vec2 vUv;
${reflectionReceiver}
uniform sampler2D sceneColor,rawColor,filteredColor;
uniform float strength,fresnel,distanceFade;
uniform int outputMode;
void main(){
  vec3 base=texture2D(sceneColor,vUv).rgb,w;
  if(outputMode==4){
    // Keep the scene as a dim neutral reference around the coloured layer.
    vec3 context=vec3(dot(base,vec3(.2126,.7152,.0722))*.31);
    vec3 layer=receiverAt(vUv,w)?texture2D(filteredColor,vUv).rgb:vec3(0.);
    gl_FragColor=vec4(context+layer*strength,1.);return;
  }
  if(!receiverAt(vUv,w)){gl_FragColor=vec4(outputMode==0?base:vec3(0.),1.);return;}
  if(outputMode==3){gl_FragColor=vec4(vec3(texture2D(rawColor,vUv).a),1.);return;}
  vec4 reflected=texture2D(filteredColor,vUv);
  if(outputMode==1){gl_FragColor=vec4(reflected.rgb,1.);return;}
  if(outputMode==2){gl_FragColor=vec4(vec3(reflected.a),1.);return;}
  float cosView=abs(normalize(eye-w).y);
  float f=mix(.50,1.,pow(1.-clamp(cosView,0.,1.),fresnel));
  float distanceWeight=mix(1.,1.-smoothstep(2.,10.,length(eye-w)),distanceFade);
  float weight=clamp(reflected.a*strength*f*distanceWeight,0.,1.);
  gl_FragColor=vec4(mix(base,reflected.rgb/max(reflected.a,.0001),weight),1.);
}
`;

export function createReflectionFilter(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,kind:ReflectionKind) {
  const type=renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType;
  const make=(withHeight=false)=>{
    const depth=withHeight?new T.DepthTexture(1,1,T.UnsignedIntType):null;
    if(depth)depth.minFilter=depth.magFilter=T.NearestFilter;
    return new T.WebGLRenderTarget(1,1,{type,depthBuffer:withHeight,depthTexture:depth,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  };
  const raw=[make(true),make(true)],resolved=make(true),horizontal=make(),filtered=make(),result=make();
  const canvas=renderer.domElement;
  const mobile=typeof matchMedia==="function"&&matchMedia("(pointer:coarse)").matches;
  const common={
    sceneDepth:{value:null as T.Texture|null},sceneColor:{value:null as T.Texture|null},
    inverseVP:{value:new T.Matrix4()},currentVP:{value:new T.Matrix4()},
    eye:{value:new T.Vector3()},sourceSize:{value:new T.Vector2(1,1)},
    planeY:{value:ssprFloorY},floorBounds:{value:new T.Vector4(...ssprFloorBounds)},
  };
  const uniforms={...common,
    rawColor:{value:raw[0].texture},rawHeight:{value:raw[0].depthTexture},
    oldColor:{value:raw[1].texture},oldHeight:{value:raw[1].depthTexture},oldVP:{value:new T.Matrix4()},
    reflectionPixel:{value:new T.Vector2(1,1)},fillRadius:{value:6},fillEnabled:{value:true},historyReady:{value:false},
    inputColor:{value:resolved.texture},guideHeight:{value:resolved.depthTexture},axis:{value:new T.Vector2(1,0)},sigma:{value:1},
    filteredColor:{value:filtered.texture},strength:{value:.98},fresnel:{value:2.5},distanceFade:{value:kind==="sspr"?.15:0},outputMode:{value:0},
  };
  function pass(fragmentShader:string,depthWrite=false) {
    return new FullScreenQuad(new T.ShaderMaterial({uniforms,vertexShader:reflectionVertex,fragmentShader,
      depthTest:depthWrite,depthWrite,depthFunc:T.AlwaysDepth,blending:T.NoBlending,toneMapped:false}));
  }
  const resolve=pass(resolveFragment,true),gaussian=pass(gaussianFragment),composite=pass(compositeFragment);
  let quality:ReflectionQuality="high",blur=true,temporal=true,history=false,index=0,width=0,height=0;
  let stateSignature="",disposed=false;
  const previousEye=new T.Vector3(),previousDirection=new T.Vector3(),direction=new T.Vector3();
  const invalidate=()=>{history=false;};
  // Settings events may bubble from the inspector rather than canvas.
  const workspace=canvas.closest(".preview-workspace")??canvas;
  workspace.addEventListener("studiosettingschange",invalidate);
  workspace.addEventListener("studiolightchange",invalidate);
  canvas.addEventListener("studioenvironmentchange",invalidate);
  const savedClear=new T.Color();
  function draw(quad:FullScreenQuad,target:T.WebGLRenderTarget){renderer.setRenderTarget(target);quad.render(renderer);}
  return {common,
    get bypass(){return uniforms.strength.value===0&&uniforms.outputMode.value===0;},
    invalidate,
    set(values:Values){
      const n=(key:string,f:number,min:number,max:number)=>typeof values[key]==="number"&&Number.isFinite(values[key])?T.MathUtils.clamp(values[key] as number,min,max):f;
      const key=(suffix:string)=>kind+suffix;
      uniforms.strength.value=n("strength",.98,0,1);
      uniforms.fresnel.value=n(key("Fresnel"),kind==="sspr"?2.5:3,.5,6);
      uniforms.distanceFade.value=n(key("DistanceFade"),kind==="sspr"?.15:0,0,1);
      uniforms.fillEnabled.value=values[key("Fill")]!==false;
      uniforms.fillRadius.value=n(key("FillRadius"),6,1,12);
      blur=values[key("Blur")]!==false;
      temporal=values[key("Temporal")]!==false;
      uniforms.sigma.value=n(key("BlurRadius"),.85,0,4)*(.8+1.6*n(key("Roughness"),.18,0,1));
      const q=values[key("Quality")];
      quality=q==="low"||q==="balanced"||q==="ultra"?q:"high";
      const mode=values[key("View")];
      uniforms.outputMode.value=mode==="buffer"?1:mode==="coverage"?2:mode==="rawCoverage"?3:mode==="layer"?4:0;
      const signature=JSON.stringify(values);
      if(signature!==stateSignature){history=false;stateSignature=signature;}
    },
    render(color:T.Texture,depth:T.DepthTexture,w:number,h:number,captureVP:T.Matrix4|undefined,
        project:(target:T.WebGLRenderTarget,width:number,height:number)=>void) {
      if(disposed||this.bypass){history=false;return color;}
      const dims=reflectionDimensions(w,h,quality,mobile);
      if(width!==dims[0]||height!==dims[1]){
        [width,height]=dims;
        for(const target of [...raw,resolved,horizontal,filtered])target.setSize(width,height);
        uniforms.reflectionPixel.value.set(1/width,1/height);
        canvas.dataset[kind+"Resolution"]=width+"x"+height;
        history=false;
      }
      if(result.width!==w||result.height!==h){result.setSize(w,h);history=false;}
      common.sceneColor.value=color;common.sceneDepth.value=depth;common.sourceSize.value.set(w,h);
      if(captureVP)common.currentVP.value.copy(captureVP);else common.currentVP.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      common.inverseVP.value.copy(common.currentVP.value).invert();
      camera.getWorldPosition(common.eye.value);camera.getWorldDirection(direction);
      // On resize setSize disposes both buffers. Binding the unrendered
      // history depth texture here would allocate it at its previous size,
      // leaving the next frame with mismatched color/depth attachments.
      const target=raw[index],previous=history ? raw[1-index] : target;
      uniforms.rawColor.value=target.texture;uniforms.rawHeight.value=target.depthTexture;
      uniforms.oldColor.value=previous.texture;uniforms.oldHeight.value=previous.depthTexture;
      uniforms.historyReady.value=temporal&&history&&previousEye.distanceTo(common.eye.value)<.85&&previousDirection.dot(direction)>.97;
      const before=renderer.getRenderTarget(),auto=renderer.autoClear,alpha=renderer.getClearAlpha();
      renderer.getClearColor(savedClear);
      try{
        renderer.autoClear=false;renderer.setClearColor(0,0);
        renderer.setRenderTarget(target);renderer.clear(true,true,false);
        project(target,width,height);
        const rawOnly=uniforms.outputMode.value===3;
        if(!rawOnly)draw(resolve,resolved);
        const blurActive=!rawOnly&&blur&&uniforms.sigma.value>.001;
        if(blurActive){
          uniforms.inputColor.value=resolved.texture;uniforms.axis.value.set(1,0);draw(gaussian,horizontal);
          uniforms.inputColor.value=horizontal.texture;uniforms.axis.value.set(0,1);draw(gaussian,filtered);
        }
        uniforms.filteredColor.value=rawOnly?target.texture:blurActive?filtered.texture:resolved.texture;
        const passes=blurActive?"2":"0";
        if(canvas.dataset[kind+"FilterPasses"]!==passes)canvas.dataset[kind+"FilterPasses"]=passes;
        draw(composite,result);
      }finally{renderer.setRenderTarget(before);renderer.setClearColor(savedClear,alpha);renderer.autoClear=auto;}
      uniforms.oldVP.value.copy(common.currentVP.value);previousEye.copy(common.eye.value);previousDirection.copy(direction);
      history=true;index=1-index;
      const active=String(uniforms.historyReady.value);
      if(canvas.dataset[kind+"History"]!==active)canvas.dataset[kind+"History"]=active;
      return uniforms.outputMode.value===2||uniforms.outputMode.value===3?{diagnostic:result.texture}:result.texture;
    },
    dispose(){
      if(disposed)return;disposed=true;
      workspace.removeEventListener("studiosettingschange",invalidate);workspace.removeEventListener("studiolightchange",invalidate);
      canvas.removeEventListener("studioenvironmentchange",invalidate);
      for(const quad of [resolve,gaussian,composite]){quad.material.dispose();quad.dispose();}
      for(const target of [...raw,resolved,horizontal,filtered,result]){target.dispose();}
      for(const key of ["Resolution","FilterPasses","History"])delete canvas.dataset[kind+key];
    }
  };
}
