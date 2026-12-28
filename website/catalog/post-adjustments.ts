import type * as T from "three";
import type { Values } from "./data";

// Compile just the active study's extra filter. The comparison and all
// ordinary studio renders keep the unmodified color and lens programs.
const parameters = {
  "color-curves": ["curveBlend", "CURVE_BLEND"],
  "lift-gamma-gain": ["blackProtection", "BLACK_PROTECTION"],
  "color-grading-lut": ["highlightProtection", "LUT_HIGHLIGHTS"],
  "white-balance": ["whiteProtection", "WHITE_PROTECTION"],
  "film-grain": ["grainChroma", "GRAIN_CHROMA"],
  "lens-distortion": ["lensSqueeze", "LENS_SQUEEZE"],
  "image-sharpening": ["detailThreshold", "DETAIL_THRESHOLD"],
  "vignette": ["irisSoftness", "IRIS_SOFTNESS"],
} as const;

export function bindPostAdjustment(scene:T.Scene, material:T.ShaderMaterial, study:string) {
  const pair = parameters[study as keyof typeof parameters];
  if (!pair) return;
  const [name, define] = pair;
  const value = {value:0};
  material.defines[define]=1;
  material.uniforms[name]=value;
  const apply=(values:Values)=>{value.value=Number(values[name]);};
  scene.userData.applyPostAdjustment=apply;
  return ()=>{
    if(scene.userData.applyPostAdjustment===apply)delete scene.userData.applyPostAdjustment;
  };
}
