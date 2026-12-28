import * as THREE from "three";
import { defaultBloomIntensity } from "../../catalog/bloom";
import { parameterSweep, visibleScanRange } from "../post-playback";
import { bindScreenFocus, type ScreenFocus } from "../screen-focus";
import type { Edit } from "../material-inputs";
import { CameraPasses, type PassUniforms } from "./renderer";
import { slider as control } from "./types";
import { cityWave } from "./city-scan";
import { droneMotion, shutterPass } from "./drone-motion";
import { sampleNight } from "../post-layer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehavior,
  type UnityBehaviorContext,
} from "./types";

const effects: Record<string, string> = {
  DepthTexture: "return vec3(-viewPosition(uv).z/cameraFar);",
  DepthScan: `float z=-viewPosition(uv).z/cameraFar; vec3 base=sampleInput(uv);
    float threshold=min(.95,1.-scanValue);
    if(threshold<.0005) threshold=1.;
    return (z>threshold && z<threshold+scanLineWidth) ? base*scanLightStrength*scanLineColor : base;`,
  ReconstructPositionViewPortRay:
    "return (cameraWorld*vec4(viewPosition(uv),1.)).xyz*vec3(1.,1.,-1.);",
  ReconstructPositionViewPortRay2:
    "return (cameraWorld*vec4(viewPosition(uv),1.)).xyz*vec3(1.,1.,-1.);",
  BrightnessSaturationAndContrast: `vec3 c=sampleInput(uv);
    vec3 grade=mix(vec3(contrastPivot),mix(vec3(sourceLuma(c)),c,saturation)*brightness,contrast);
    return max(grade,vec3(0.));`,
  EdgeDetection: `float x=0.,y=0.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      float l=sourceLuma(sampleInput(uv+vec2(float(i),float(j))*texel*edgeRadius));
      x+=float(i)*(j==0?2.:1.)*l; y+=float(j)*(i==0?2.:1.)*l;
    }
    float e=1.-smoothstep(.24,1.12,abs(x)+abs(y));
    return mix(mix(edgeColor,texture2D(tOriginal,uv).rgb,e),mix(edgeColor,backgroundColor,e),edgesOnly);`,
  GlitchArt: `float t=time*.05;
    float jitter=fract(sin(dot(vec2(uv.y,t),vec2(12.9898,78.233)))*43758.5453)*2.-1.;
    jitter*=step(clamp(1.-scanLineJitter*1.2,0.,1.),abs(jitter))*(.002+pow(scanLineJitter,3.)*.05);
    float jump=mix(uv.y,fract(uv.y+time*verticalJump*11.3),verticalJump);
    float shake=(fract(sin(dot(vec2(t,2.),vec2(12.9898,78.233)))*43758.5453)-.5)*horizontalShake*.2;
    float drift=sin(jump+time*606.11)*colorDrift*.04;
    float burst=.1+.9*smoothstep(.80,.99,cos(time*2.4));
    float line=floor(uv.y*31.+floor(time*8.)*.37);
    float offset=fract(sin(line*45.282+floor(time*12.))*817.29)-.5;
    float block=blockShift*smoothstep(.24,.49,abs(offset))*offset;
    vec2 p=vec2(uv.x+(jitter+shake+.37*block)*burst,mix(uv.y,jump,burst));
    drift*=burst;
    vec3 c=vec3(sampleInput(fract(p-vec2(.38*drift,0.))).r,sampleInput(fract(p+vec2(drift,0.))).g,sampleInput(fract(p)).b);
    return c*(1.+block*burst*.47);`,
  Mask: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.));
    return sampleInput(uv)*(1.-smoothstep(size,size+edgeBlurLength,d));`,
  Mask1: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.)); float m=1.-smoothstep(size,size+edgeBlurLength,d); vec3 base=texture2D(baseTex,uv).rgb*(1.-m); return base+mix(base,sampleInput(uv),m)*m;`,
  Zoom: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.));
    float edge=1.-smoothstep(size,size+edgeFactor,d);
    vec2 p=uv+(pointer-uv)*zoomFactor*edge;
    vec3 c=sampleInput(p);
    float rim=1.-smoothstep(.0,.005+fwidth(d),abs(d-size));
    float angle=dot((uv-pointer)/max(d,.001),vec2(-.58,.78));
    float crescent=exp(-67.*abs(d-size+.014))*smoothstep(.24,.92,angle);
    c*=1.-.25*lensRim*smoothstep(size,size+.012,d)*(1.-smoothstep(size+.012,size+.041,d));
    return mix(c,vec3(.82,.952,1.),lensRim*(rim*.76+crescent*.36));`,
  WaterWaveEffect_L: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.)); float r=waveDistance;
    float phase=clamp((d-r)/max(.0001,_waveWidth),0.,1.);
    float envelope=sin(3.14159265*phase);
    float crest=sin(d*_waveLength)*envelope;
    float trailing=sin((d-r)*_waveLength-1.1)*smoothstep(r-.21,r,d)*(1.-smoothstep(r,r+.044,d));
    float bend=_waveHeight*(crest+.36*trailing)*.064;
    vec2 radial=(uv-pointer)/max(d,.0001);
    vec3 water=sampleInput(uv+mix(vec2(1.,0.),radial,radialBend)*bend);
    return water+radialBend*_waveHeight*vec3(.22,.33,.39)*max(0.,crest);`,
  WaterWaveEffect: `vec2 dv=(pointer-uv)*vec2(viewport.x/viewport.y,1.);float d=length(dv);
    float band=max(0.,1.-abs(waveDistance-d)/max(.0001,waveWidth));
    float shift=sin(d*distanceFactor+time*timeFactor)*totalFactor*.01;
    return sampleInput(uv+dv/max(d,.0001)*shift*band);`,
  RadialBlur: `vec2 ray=blurCenter-uv;
    float r=length(ray*vec2(viewport.x/viewport.y,1.));
    float scale=blurFactor*smoothstep(sharpRadius,sharpRadius+.28,r);
    vec3 c=vec3(0.);
    for(int j=0;j<13;j++){
      float tap=float(j)/12.;
      c+=sampleInput(uv+ray*scale*tap*4.)*(1.4-.8*tap);
    }
    return c/13.;`,
};

const gaussian = `vec2 d=direction*texel;
return sampleInput(uv)*.4026+(sampleInput(uv+d)+sampleInput(uv-d))*.2442+
  (sampleInput(uv+d*2.)+sampleInput(uv-d*2.))*.0545;`;
const gaussianSeven = `vec2 d=direction*texel;
return sampleInput(uv)*.324+(sampleInput(uv+d)+sampleInput(uv-d))*.232+
  (sampleInput(uv+d*2.)+sampleInput(uv-d*2.))*.0855+
  (sampleInput(uv+d*3.)+sampleInput(uv-d*3.))*.0205;`;
const box = `vec3 c=vec3(0.);
for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++)
  c+=sampleInput(uv+vec2(float(i),float(j))*texel*BlurRadius);
return c/9.;`;
const copy = "return sampleInput(uv);";
const blurTypes = [
  "Bloom",
  "BoxBlur",
  "GaussBlur",
  "GaussianBlur_cat",
  "GaussianBlur_qianmo",
];

function params(source: SerializedBehavior): PassUniforms {
  const uniforms: PassUniforms = {};
  for (const [name, value] of Object.entries(source.values)) {
    if (typeof value === "number") uniforms[name] = { value };
    else if (value && typeof value === "object") {
      const v = vectorValue(source, name);
      if (typeof v.r === "number")
        uniforms[name] = { value: new THREE.Vector3(v.r, v.g, v.b) };
      else if (typeof v.x === "number")
        uniforms[name] = { value: new THREE.Vector2(v.x, v.y) };
    }
  }
  return uniforms;
}

// Public controls on the original camera MonoBehaviours. Keep edits on the actual
// uniforms read by the post pass, including when its clock is paused.
function screenControls(effect: string, uniforms: PassUniforms): Edit[] {
  const controls: Edit[] = [];
  function slider(name: string, min: number, max: number, step: number) {
    const uniform = uniforms[name];
    if (!uniform || typeof uniform.value !== "number") return;
    controls.push({
      label: name, min, max, step, value: uniform.value,
      read: () => uniform.value,
      set(value) { uniform.value = this.value = value; },
    });
  }
  function tint(name: string) {
    const value = uniforms[name]?.value;
    if (!(value instanceof THREE.Vector3)) return;
    ["r","g","b"].forEach((channel, axis) => {
      controls.push({
        label: name + "." + channel, min: 0, max: 1, step: .001,
        value: value.getComponent(axis), read: () => value.getComponent(axis),
        set(next) { value.setComponent(axis, next); this.value = next; },
      });
    });
  }
  if (effect === "DepthScan") {
    slider("scanValue", 0, 1, .0001);
    slider("scanLineWidth", 0, uniforms.scanTrail ? .016 : .1, .0001);
    slider("scanLightStrength", 0, 10, .01);
    tint("scanLineColor");
    slider("scanTrail", .1, 10, .1);
    slider("scanGrid", .5, 6, .1);
  } else if (effect === "BrightnessSaturationAndContrast") {
    for (const name of ["brightness", "saturation", "contrast"]) slider(name, 0, 3, .01);
  } else if (effect === "EdgeDetection") {
    slider("edgesOnly", 0, 1, .001);
    slider("edgeRadius", .25, 4, .05);
    tint("edgeColor");
    tint("backgroundColor");
  }
  if (effect === "RadialBlur") slider("blurFactor", 0, .2, .001);
  if (/^(Mask1?|Zoom)$/.test(effect)) {
    slider("size", .01, Math.max(1, Number(uniforms.size?.value) || 0), .001);
    slider("zoomFactor", 0, 1, .001);
    slider("edgeFactor", .001, .5, .001);
    slider("edgeBlurLength", .001, .5, .001);
  }
  if (effect === "GlitchArt")
    for (const name of ["scanLineJitter","verticalJump","horizontalShake","colorDrift"]) slider(name, 0, 1, .001);
  if (effect === "Bloom") {
    slider("luminanceThreshold", -1, 1, .001);
    tint("bloomColor");
  }
  if (blurTypes.includes(effect)) {
    slider("BlurRadius", 0, 8, .01);
    slider("blurSpread", 0, 4, .01);
    slider("BlurSpreadSize", 0, 6, .01);
    for (const name of ["iterations", "iteration", "BlurIterations"]) slider(name, 1, 8, 1);
  }
  if (effect === "MotionBlur") slider("blurAmount", 0, .99, .001);
  if (effect.startsWith("WaterWaveEffect")) {
    slider("waveSpeed", .05, 2, .01);
    slider("_waveLength", 1, 100, .1);
    slider("_waveWidth", .01, .4, .001);
    slider("_waveHeight", 0, 2, .01);
    slider("distanceFactor", 1, 50, .1);
    slider("timeFactor", -30, 30, .1);
    slider("totalFactor", 0, 10, .01);
    slider("waveWidth", .01, .4, .001);
  }
  return controls;
}

export function installScreen(
  ctx: UnityBehaviorContext,
  effect: string,
  data: SerializedBehavior,
): UnityBehavior | null {
  if (!(
    effect in effects ||
    blurTypes.includes(effect) ||
    effect === "MotionBlur"
  ))
    return null;
  const drone = ctx.galleryPreview && effect === "MotionBlur" && ctx.scene.userData.motionDrone;
  const depth = !!drone || /^(Depth|Reconstruct)/.test(effect);
  const baseRef = vectorValue(data, "baseTex");
  const texture = ctx.textures?.get(
    String(baseRef.guid) + "_" + baseRef.fileID,
  );
  if (effect === "Mask1" && !texture) return null;
  const program = new CameraPasses(ctx, depth, true);
  program.enableStudioMSAA();
  const properties = params(data);
  if (ctx.galleryPreview && effect === "BrightnessSaturationAndContrast") {
    properties.brightness.value = 1.025;
    properties.saturation.value = 1.17;
    properties.contrast.value = 1.14;
  }
  const lineOverlay = ctx.sourcePath?.includes("OutLine_EdgeDetection");
  if (effect === "EdgeDetection") {
    properties.edgeRadius = { value: ctx.galleryPreview ? (lineOverlay ? 1.25 : 1.5) : 1 };
    if (ctx.galleryPreview) {
      properties.edgesOnly.value = lineOverlay ? 0 : 1;
      if (lineOverlay) properties.edgeColor.value.set(.09,.52,.85);
      else properties.edgeColor.value.set(.04,.11,.24);
      properties.backgroundColor.value.set(.93,.89,.78);
    }
  }
  if (ctx.galleryPreview && effect === "WaterWaveEffect_L") {
    properties._waveWidth.value = .138;
    properties._waveHeight.value = .54;
    properties._waveLength.value = 57;
    properties.waveSpeed.value = .51;
  }
  if (ctx.galleryPreview && effect === "Bloom") {
    properties.luminanceThreshold.value = .70;
    properties.blurSpread.value = 1.65;
  }
  const cityScan = effect === "DepthScan" && !!ctx.scene.userData.scanCity;
  if (cityScan) {
    properties.scanLineColor.value.set(.055, .83, 1);
    properties.scanLineWidth.value = .0036;
    properties.scanLightStrength.value = 2.4;
    properties.scanTrail = { value: 4.5 };
    properties.scanGrid = { value: 2.4 };
  }
  const baseTexture = effect === "Mask1" ? texture?.clone() : undefined;
  if (baseTexture) {
    baseTexture.colorSpace = THREE.NoColorSpace;
    baseTexture.needsUpdate = true;
    properties.baseTex = { value: baseTexture };
  }
  const focusKind: ScreenFocus | undefined =
    effect.startsWith("WaterWaveEffect") ? "wave" :
    effect === "RadialBlur" ? "blur" :
    effect === "Zoom" ? "zoom" :
    /^Mask1?$/.test(effect) ? "mask" : undefined;
  const cover = data.script.endsWith("/CoverDissolve.cs");
  const transition = cover && ctx.scene.userData.transitionPlate;
  if (transition) properties.nightPlate = { value: transition };
  if (ctx.galleryPreview && effect==="RadialBlur") properties.blurFactor.value=.022;
  if (ctx.galleryPreview && effect==="GlitchArt") {
    properties.scanLineJitter.value=.48;
    properties.colorDrift.value=.285;
  }
  if (ctx.galleryPreview && effect==="BoxBlur") properties.BlurRadius.value=1.25;
  if (ctx.galleryPreview && effect==="GaussianBlur_qianmo") properties.BlurSpreadSize.value=2.3;
  const controls = screenControls(effect, properties);
  function accent(name:string,en:string,zh:string,value:number,max=1) {
    const prop=properties[name]={value};
    controls.push(control(en,zh,value,0,max,.01,v=>{prop.value=v;}));
  }
  if (effect==="BrightnessSaturationAndContrast") accent("contrastPivot","Contrast pivot","对比度中点",.41);
  if (effect==="GlitchArt") accent("blockShift","Block displacement","分块错位",.34);
  if (transition) accent("apertureRim","Iris rim light","圆窗边光",.73,1.5);
  if (effect==="Zoom") accent("lensRim","Lens rim","透镜边光",.77);
  if (effect==="WaterWaveEffect_L") accent("radialBend","Radial refraction","径向折射",.91);
  if (effect==="RadialBlur") accent("sharpRadius","In-focus radius","清晰区半径",.10,.5);
  if (effect==="BoxBlur" || effect==="GaussianBlur_qianmo")
    accent("blurMix","Blur mix","模糊混合",effect==="BoxBlur"?.92:.87);
  if (effect === "Bloom") {
    properties.bloomGain = {value:ctx.galleryPreview ? defaultBloomIntensity : 1};
    controls.push(control("Bloom strength","泛光强度",properties.bloomGain.value,0,10,.05,v=>{ properties.bloomGain.value=v; }));
  }
  const readTime = () => Number(program.uniforms.time.value);
  const range = effect === "DepthScan" && !cityScan ? visibleScanRange(ctx.scene, ctx.camera) : undefined;
  const playbackField = ctx.galleryPreview && (cover || cityScan || range) ?
    controls.find(field => field.label === (cover ? "size" : "scanValue")) : undefined;
  const sweep = playbackField && parameterSweep(playbackField, value => {
    properties[playbackField.label].value = cityScan ? Math.round(value * 10000) / 10000 : value;
  }, (): [number, number] => {
    if (cityScan) return [0, 1];
    if (range) {
      const [near, far] = range();
      return [1 - near, 1 - far];
    }
    const {x, y} = program.uniforms.pointer.value;
    const aspect = program.dimensions.x / Math.max(1, program.dimensions.y);
    return [.18, Math.hypot(Math.max(x, 1-x) * aspect, Math.max(y, 1-y))];
  }, readTime, cover ? "aperture" : "scan");
  const focus = focusKind && bindScreenFocus(ctx.element, focusKind, readTime, (x, y) => {
    const center = effect === "RadialBlur" ? properties.blurCenter : program.uniforms.pointer;
    center.value.set(x, y);
    if (cover) sweep?.restart();
  });
  if (focusKind === "wave") properties.waveDistance = { value: 0 };
  const base = {
    drawOriginal: program.drawOriginal,
    implemented: [data.script],
    controls,
    playbackField,
    resumePlayback: sweep?.resume,
    interactionHint: focus?.interactionHint,
    timeDependent: !!sweep || focusKind === "wave" || effect === "GlitchArt" || effect === "MotionBlur",
    update(time: number) { program.update(time); sweep?.update(); },
    resize: () => program.resize(),
    dispose: () => {
      focus?.dispose();
      baseTexture?.dispose();
      program.dispose();
    },
  };
  if (effect in effects) {
    const aperture = `float a=viewport.x/viewport.y;
      float d=length((uv-pointer)*vec2(a,1.));
      vec3 night=pow(nightColor(nightPlate,uv,a),vec3(1./2.2));
      float feather=smoothstep(size,size+edgeBlurLength,d);
      vec3 image=mix(sampleInput(uv),night,feather);
      // A reflected crescent follows the circular boundary, fading at the
      // outermost corners. Distances stay in screen-height units.
      float center=d-size-.5*edgeBlurLength;
      vec2 dir=(uv-pointer)*vec2(a,1.)/max(.0001,d);
      float spec=pow(max(0.,dot(dir,vec2(-.6,.8))),6.);
      float ring=1.-smoothstep(.0006,.0021+fwidth(d),abs(center));
      float halo=exp(-abs(center)*70.);
      vec3 rim=mix(vec3(.16,.54,.88),vec3(1.,.82,.46),.5+.5*dir.y);
      return image+apertureRim*rim*(.40+spec)*(.57*ring+.19*halo);`;
    const pass = program.pass(transition ? aperture : cityScan ? cityWave : effects[effect],
      properties,true,transition ? sampleNight : "");
    const prefilter = effect === "EdgeDetection" && !lineOverlay ? program.buffer(2) : null;
    const reduce = prefilter && program.pass(copy);
    return {
      ...base,
      render() {
        if (properties.waveDistance && focus) {
          const { x: w, y: h } = program.dimensions;
          const width = properties._waveWidth ?? properties.waveWidth;
          properties.waveDistance.value = focus.waveDistance(w / Math.max(1, h), properties.waveSpeed.value, width.value);
        }
        const target = program.capture();
        if (prefilter && reduce) program.draw(reduce, program.original, prefilter);
        program.draw(pass, prefilter ?? program.original, target);
      },
    };
  }
  const copyPass = program.pass(copy);
  const output = program.pass(
    effect === "Bloom"
      ? "return texture2D(tOriginal,uv).rgb+sampleInput(uv)*bloomColor*bloomGain;"
      : properties.blurMix ? "return mix(texture2D(tOriginal,uv).rgb,sampleInput(uv),blurMix);" : copy,
    properties,
    true,
  );
  if (effect === "MotionBlur") {
    let current = program.buffer(), previous = program.buffer();
    let lastTime: number | undefined;
    const motion = drone ? droneMotion(ctx,drone,properties.blurAmount) : undefined;
    const mixPass = program.pass(
      motion ? shutterPass : "return mix(texture2D(tOriginal,uv).rgb,sampleInput(uv),blurAmount);",
      { ...properties, ...motion?.uniforms },
    );
    return {
      ...base,
      prepareRender: motion?.prepare,
      reset: motion?.reset,
      dispose() {
        motion?.dispose();
        base.dispose();
      },
      resize() {
        lastTime = undefined;
        program.resize();
      },
      render() {
        const time = readTime();
        if (!motion && (lastTime === undefined || time < lastTime)) {
          // Seed the first exposure with a real preceding pose. This also
          // produces a representative still when paused on the opening frame.
          const previousTime=ctx.scene.userData.unityTime;
          const outputTarget=ctx.renderer.getRenderTarget();
          try {
            ctx.scene.userData.unityTime=time-.095;
            program.capture();
            program.draw(copyPass,program.original,previous);
          } finally {
            ctx.scene.userData.unityTime=previousTime;
            ctx.renderer.setRenderTarget(outputTarget);
          }
        }
        else if (time !== lastTime) {
          [previous, current] = [current, previous];
        }
        const target = program.capture();
        motion?.accumulate(lastTime === undefined ? -1 : time-lastTime);
        program.draw(mixPass, previous, current);
        lastTime = time;
        program.draw(output, current, target);
      },
    };
  }
  const ratio =
    effect === "GaussianBlur_cat"
      ? numberValue(data, "downSample", 2)
      : 2 **
        numberValue(data, "DownSampleNum", numberValue(data, "downSample", 1));
  const first = program.buffer(ratio),
    second = program.buffer(effect === "BoxBlur" ? 1 : ratio);
  const qianmo = effect === "GaussianBlur_qianmo";
  const threshold = program.pass(
    effect === "Bloom"
      ? "vec3 c=sampleInput(uv);return c*clamp(sourceLuma(c)-luminanceThreshold,0.,1.);"
      : qianmo
        ? "vec2 h=texel*.5;return (sampleInput(uv+h)+sampleInput(uv-h)+sampleInput(uv+vec2(h.x,-h.y))+sampleInput(uv+vec2(-h.x,h.y)))*.25;"
        : copy,
    properties,
  );
  const blur = program.pass(
    effect === "BoxBlur" ? box : qianmo ? gaussianSeven : gaussian,
    properties,
  );
  const iterations = properties.iterations ?? properties.iteration ?? properties.BlurIterations;
  return {
    ...base,
    render() {
      const target = program.capture();
      program.draw(threshold, program.original, first);
      for (let i = 0; i < (iterations?.value ?? 1); i++) {
        const step = qianmo
          ? (properties.BlurSpreadSize?.value ?? 1) / ratio + i
          : (properties.BlurRadius?.value ?? 1) + i * (properties.blurSpread?.value ?? 0);
        program.uniforms.direction.value.set(0, step);
        program.draw(blur, first, second);
        program.uniforms.direction.value.set(step, 0);
        program.draw(blur, second, first);
      }
      program.draw(output, first, target);
    },
  };
}
