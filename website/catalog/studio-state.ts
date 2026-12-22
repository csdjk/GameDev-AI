import { defaultBloomIntensity } from "./bloom.ts";

export type Caption = { en: string; zh: string };
export type Spec = Caption & { min: number; max: number; step: number; unit: string; choices?: readonly Caption[] };
const off = { zh: "关闭", en: "Off" };
export const controls = {
  environmentIntensity: { zh: "环境强度", en: "Environment intensity", min: 0, max: 3, step: .05, unit: "×" },
  environmentRotation: { zh: "环境旋转", en: "Environment rotation", min: 0, max: 360, step: 1, unit: "°" },
  environmentBackground: { zh: "天空盒", en: "Skybox", min: 0, max: 1, step: 1, unit: "", choices: [off, { zh: "开启", en: "On" }] },
  skyboxResolution: { zh: "天空盒分辨率", en: "Skybox resolution", min: 0, max: 3, step: 1, unit: "", choices: [
    { zh: "自动 · 2K / 1K", en: "Auto · 2K / 1K" }, { zh: "1K · 节省内存", en: "1K · Low memory" },
    { zh: "2K · 高清", en: "2K · High" }, { zh: "4K · 超清", en: "4K · Ultra" },
  ] },
  skyboxBlur: { zh: "天空盒模糊度", en: "Skybox blur", min: 0, max: 1, step: .01, unit: "" },
  quality: { zh:"渲染质量",en:"Render quality",min:0,max:2,step:1,unit:"",choices:[{zh:"自动",en:"Auto"},{zh:"性能优先",en:"Performance"},{zh:"画质优先",en:"Quality"}] },
  aa: { zh: "抗锯齿", en: "Anti-aliasing", min: 0, max: 6, step: 1, unit: "", choices: [
    off, { zh: "FXAA · 快速近似", en: "FXAA" }, { zh: "MSAA 2×", en: "MSAA 2×" },
    { zh: "MSAA 4×", en: "MSAA 4×" }, { zh: "MSAA 8×", en: "MSAA 8×" },
    { zh: "TAA · 时间抗锯齿", en: "Temporal AA (TAA)" }, { zh: "SMAA · 形态学", en: "SMAA" },
  ] },
  toneMapping: { zh: "色调映射", en: "Tone mapping", min: 0, max: 3, step: 1, unit: "", choices: [
    { zh: "无", en: "None" }, { zh: "中性（Neutral）", en: "Neutral" }, { zh: "ACES 电影色调", en: "ACES Filmic" }, { zh: "Reinhard", en: "Reinhard" },
  ] },
  autoExposure: { zh: "自动曝光", en: "Auto exposure", min: 0, max: 1, step: 1, unit: "", choices: [off, { zh: "开启", en: "On" }] },
  adaptationSpeed: { zh: "曝光适应速度", en: "Adaptation speed", min: .25, max: 8, step: .05, unit: "s⁻¹" },
  exposure: { zh: "曝光补偿", en: "Exposure compensation", min: -3, max: 3, step: .05, unit: "EV" },
  bloom: { zh: "泛光强度", en: "Bloom intensity", min: 0, max: 1, step: .01, unit: "" },
  threshold: { zh: "泛光阈值", en: "Bloom threshold", min: 0, max: 5, step: .01, unit: "" },
  bloomRadius: { zh: "扩散半径", en: "Bloom radius", min: 0, max: 1, step: .01, unit: "" },
  bloomKnee: { zh: "阈值软过渡", en: "Soft knee", min: 0, max: 1, step: .01, unit: "" },
  vignette: { zh: "暗角", en: "Vignette", min: 0, max: 1, step: .01, unit: "" },
  chromaticAberration: { zh: "色差", en: "Chromatic aberration", min: 0, max: 8, step: .1, unit: "px" },
  lensDistortion: { zh: "镜头畸变", en: "Lens distortion", min: -1, max: 1, step: .01, unit: "" },
  lensFlare: { zh: "镜头光斑", en: "Lens flare", min: 0, max: 1, step: .01, unit: "" },
  grain: { zh: "胶片颗粒", en: "Film grain", min: 0, max: 1, step: .01, unit: "" },
  sharpen: { zh: "锐化", en: "Sharpen", min: 0, max: 1, step: .01, unit: "" },
  dof: { zh: "景深强度", en: "Depth of field", min: 0, max: 1, step: .01, unit: "" },
  focusDistance: { zh: "对焦距离（0 自动）", en: "Focus distance (0 = auto)", min: 0, max: 100, step: .05, unit: "" },
  motionBlur: { zh: "镜头运动模糊", en: "Camera motion blur", min: 0, max: 1, step: .01, unit: "" },
  ao: { zh: "环境光遮蔽强度", en: "Ambient occlusion", min: 0, max: 1, step: .01, unit: "" },
  saturation: { zh: "饱和度", en: "Saturation", min: 0, max: 2, step: .01, unit: "" },
  contrast: { zh: "对比度", en: "Contrast", min: .5, max: 1.5, step: .01, unit: "" },
  lut: { zh: "3D 调色 LUT", en: "3D color LUT", min: 0, max: 3, step: 1, unit: "", choices: [off, { zh: "暖调胶片", en: "Warm print" }, { zh: "冷青调", en: "Cool cyan" }, { zh: "原色（Identity）", en: "Identity" }] },
  lutStrength: { zh: "LUT 强度", en: "LUT strength", min: 0, max: 1, step: .01, unit: "" },
  tint: { zh: "绿－洋红偏移", en: "Green–magenta tint", min: -1, max: 1, step: .01, unit: "" },
  temperature: { zh: "色温偏移", en: "Temperature shift", min: -1, max: 1, step: .01, unit: "" },
  key: { zh: "展台主光强度", en: "Studio key light", min: 0, max: 3, step: .05, unit: "×" },
  fill: { zh: "展台补光强度", en: "Studio fill light", min: 0, max: 3, step: .05, unit: "×" },
  stageBrightness: { zh: "展台明度", en: "Stage brightness", min: 0, max: 1.5, step: .01, unit: "×" },
  grid: { zh: "地面格纹不透明度", en: "Floor checker opacity", min: 0, max: 100, step: .5, unit: "%" },
} satisfies Record<string, Spec>;

export type Key = keyof typeof controls;
export type PostFeature = Caption & { id: string; keys: Key[]; neutral: Partial<Record<Key, number>>; seed?: Partial<Record<Key, number>> };
export const postFeatures: PostFeature[] = [
  { id:"tone", en:"Tone mapping", zh:"色调映射", keys:["toneMapping"], neutral:{toneMapping:0}, seed:{toneMapping:2} },
  { id:"exposure", en:"Exposure compensation", zh:"曝光补偿", keys:["exposure"], neutral:{exposure:0}, seed:{exposure:.5} },
  { id:"grading", en:"Color grading", zh:"颜色分级", keys:["saturation","contrast"], neutral:{saturation:1,contrast:1}, seed:{saturation:1.12,contrast:1.06} },
  { id:"whiteBalance", en:"White balance", zh:"白平衡", keys:["temperature","tint"], neutral:{temperature:0,tint:0}, seed:{temperature:.15} },
  { id:"lut", en:"Color LUT", zh:"LUT 调色", keys:["lut","lutStrength"], neutral:{lut:0}, seed:{lut:1} },
  { id:"bloom", en:"Bloom", zh:"泛光", keys:["bloom","threshold","bloomRadius","bloomKnee"], neutral:{bloom:0}, seed:{bloom:defaultBloomIntensity} },
  { id:"ao", en:"Ambient occlusion", zh:"环境光遮蔽", keys:["ao"], neutral:{ao:0}, seed:{ao:.65} },
  { id:"vignette", en:"Vignette", zh:"暗角", keys:["vignette"], neutral:{vignette:0}, seed:{vignette:.3} },
  { id:"chromaticAberration", en:"Chromatic aberration", zh:"色差", keys:["chromaticAberration"], neutral:{chromaticAberration:0}, seed:{chromaticAberration:2} },
  { id:"lensDistortion", en:"Lens distortion", zh:"镜头畸变", keys:["lensDistortion"], neutral:{lensDistortion:0}, seed:{lensDistortion:.2} },
  { id:"dof", en:"Depth of field", zh:"景深", keys:["dof","focusDistance"], neutral:{dof:0}, seed:{dof:.4} },
  { id:"motionBlur", en:"Motion blur", zh:"运动模糊", keys:["motionBlur"], neutral:{motionBlur:0}, seed:{motionBlur:.5} },
  { id:"lensFlare", en:"Lens flare", zh:"镜头光斑", keys:["lensFlare"], neutral:{lensFlare:0}, seed:{lensFlare:.4} },
  { id:"grain", en:"Film grain", zh:"胶片颗粒", keys:["grain"], neutral:{grain:0}, seed:{grain:.25} },
  { id:"sharpen", en:"Sharpening", zh:"锐化", keys:["sharpen"], neutral:{sharpen:0}, seed:{sharpen:.3} },
];
export const postPrefix = "studio.post.";

export const studioStateVersion = 1;
const numericKeys = new Set(Object.keys(controls).map(key=>"studio."+key));
const postKeys = new Set(postFeatures.map(f=>postPrefix+f.id));
const specialKeys = new Set(["studio.environment","studio.model","studio.surfacePreset","studio.referenceImage","studio.lights","studio.msaa","studio.quality"]);
const animationKeys = new Set(["preview.animation","preview.speed","preview.phase"]);
export function isStudioStateKey(key:string) {
  return numericKeys.has(key)||postKeys.has(key)||specialKeys.has(key);
}
export function isPreviewStateKey(key:string) { return isStudioStateKey(key)||animationKeys.has(key); }
/** Keep the legacy route readable, but centralize the precise set of supported keys. */
export function readStudioState(query:URLSearchParams, sceneOnly=false) {
  const values:Record<string,string> = {};
  for(const [key,value] of query){
    if(!(sceneOnly?isStudioStateKey(key):isPreviewStateKey(key)))continue;
    if(sceneOnly && (key==="studio.model"||key==="studio.surfacePreset"))continue;
    if(value.length > (key==="studio.lights"?24000:256))continue;
    if(postKeys.has(key)&&value!=="0"&&value!=="1"&&value!=="auto")continue;
    if(numericKeys.has(key)&&(!value.trim()||!Number.isFinite(Number(value))))continue;
    values[key]=value;
  }
  return {version:studioStateVersion,values};
}
export function replaceStudioState(target:URLSearchParams,source:URLSearchParams,sceneOnly=false) {
  for(const key of [...target.keys()]){
    if(sceneOnly ? isStudioStateKey(key)&&key!=="studio.model"&&key!=="studio.surfacePreset" : isPreviewStateKey(key))target.delete(key);
  }
  for(const [key,value] of Object.entries(readStudioState(source,sceneOnly).values))target.set(key,value);
}
