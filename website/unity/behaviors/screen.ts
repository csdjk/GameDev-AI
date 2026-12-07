import * as THREE from "three";
import type { Edit } from "../material-inputs";
import { CameraPasses, type PassUniforms } from "./renderer";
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
    return mix(vec3(.5),mix(vec3(sourceLuma(c)),c*brightness,saturation),contrast);`,
  EdgeDetection: `float x=0.,y=0.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      float l=sourceLuma(sampleInput(uv+vec2(float(i),float(j))*texel));
      x+=float(i)*(j==0?2.:1.)*l; y+=float(j)*(i==0?2.:1.)*l;
    }
    float e=1.-abs(x)-abs(y);
    return mix(mix(edgeColor,sampleInput(uv),e),mix(edgeColor,backgroundColor,e),edgesOnly);`,
  GlitchArt: `float t=time*.05;
    float jitter=fract(sin(dot(vec2(uv.y,t),vec2(12.9898,78.233)))*43758.5453)*2.-1.;
    jitter*=step(clamp(1.-scanLineJitter*1.2,0.,1.),abs(jitter))*(.002+pow(scanLineJitter,3.)*.05);
    float jump=mix(uv.y,fract(uv.y+time*verticalJump*11.3),verticalJump);
    float shake=(fract(sin(dot(vec2(t,2.),vec2(12.9898,78.233)))*43758.5453)-.5)*horizontalShake*.2;
    float drift=sin(jump+time*606.11)*colorDrift*.04;
    vec2 p=vec2(uv.x+jitter+shake,jump);
    return vec3(sampleInput(fract(p)).r,sampleInput(fract(p+vec2(drift,0.))).g,sampleInput(fract(p)).b);`,
  Mask: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.));
    return sampleInput(uv)*(1.-smoothstep(size,size+edgeBlurLength,d));`,
  Mask1: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.)); float m=1.-smoothstep(size,size+edgeBlurLength,d); vec3 base=texture2D(baseTex,uv).rgb*(1.-m); return base+mix(base,sampleInput(uv),m)*m;`,
  Zoom: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.));
    return sampleInput(uv+(pointer-uv)*zoomFactor*(1.-smoothstep(size,size+edgeFactor,d)));`,
  WaterWaveEffect_L: `float d=length((uv-pointer)*vec2(viewport.x/viewport.y,1.)); float r=sincePress*waveSpeed;
    float shift=(d>r && d<=r+_waveWidth)?sin(d*_waveLength)*_waveHeight*.05:0.;
    return sampleInput(uv+vec2(shift,0.));`,
  RadialBlur: `vec3 c=vec3(0.); for(int j=0;j<5;j++)
    c+=sampleInput(uv+(blurCenter-uv)*blurFactor*float(j)); return c*.2;`,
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
    slider("scanLineWidth", 0, .1, .0001);
    slider("scanLightStrength", 0, 10, .01);
    tint("scanLineColor");
  } else if (effect === "BrightnessSaturationAndContrast") {
    for (const name of ["brightness", "saturation", "contrast"]) slider(name, 0, 3, .01);
  } else if (effect === "EdgeDetection") {
    slider("edgesOnly", 0, 1, .001);
    tint("edgeColor");
    tint("backgroundColor");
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
  const depth = /^(Depth|Reconstruct)/.test(effect);
  const baseRef = vectorValue(data, "baseTex");
  const texture = ctx.textures?.get(
    String(baseRef.guid) + "_" + baseRef.fileID,
  );
  if (effect === "Mask1" && !texture) return null;
  const program = new CameraPasses(ctx, depth, true);
  const properties = params(data);
  const baseTexture = effect === "Mask1" ? texture?.clone() : undefined;
  if (baseTexture) {
    baseTexture.colorSpace = THREE.NoColorSpace;
    baseTexture.needsUpdate = true;
    properties.baseTex = { value: baseTexture };
  }
  const base = {
    implemented: [data.script],
    controls: screenControls(effect, properties),
    timeDependent: ["GlitchArt", "MotionBlur", "WaterWaveEffect_L"].includes(effect),
    update: (time: number) => program.update(time),
    resize: () => program.resize(),
    dispose: () => {
      baseTexture?.dispose();
      program.dispose();
    },
  };
  if (effect in effects) {
    const pass = program.pass(effects[effect], properties, true);
    return {
      ...base,
      render() {
        const target = program.capture();
        program.draw(pass, program.original, target);
      },
    };
  }
  const copyPass = program.pass(copy);
  const output = program.pass(
    effect === "Bloom"
      ? "return texture2D(tOriginal,uv).rgb+sampleInput(uv)*bloomColor;"
      : copy,
    properties,
    true,
  );
  if (effect === "MotionBlur") {
    let history = program.buffer(),
      next = program.buffer(),
      valid = false;
    const mixPass = program.pass(
      "return mix(texture2D(tOriginal,uv).rgb,sampleInput(uv),blurAmount);",
      properties,
    );
    return {
      ...base,
      resize() {
        valid = false;
        program.resize();
      },
      render() {
        const target = program.capture();
        if (valid) program.draw(mixPass, history, next);
        else program.draw(copyPass, program.original, next);
        [history, next] = [next, history];
        valid = true;
        program.draw(output, history, target);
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
  const iterations = numberValue(
    data,
    "iterations",
    numberValue(data, "iteration", numberValue(data, "BlurIterations", 1)),
  );
  return {
    ...base,
    render() {
      const target = program.capture();
      program.draw(threshold, program.original, first);
      for (let i = 0; i < iterations; i++) {
        const step = qianmo
          ? numberValue(data, "BlurSpreadSize", 1) / ratio + i
          : numberValue(data, "BlurRadius", 1) +
            i * numberValue(data, "blurSpread", 0);
        program.uniforms.direction.value.set(0, step);
        program.draw(blur, first, second);
        program.uniforms.direction.value.set(step, 0);
        program.draw(blur, second, first);
      }
      program.draw(output, first, target);
    },
  };
}
