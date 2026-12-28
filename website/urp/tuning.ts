import type { Control } from "../catalog/data";
import type { UrpKernel } from "./catalog";

type Slider = [string, string, string, number, number, number, number?];
const weave: Slider = ["weaveScale","Weave density","织纹密度",1,.25,2];
const pattern: Slider = ["patternScale","Pattern scale","纹样缩放",1,.25,3];
const surface: Slider = ["surfaceLight","Surface brightness","表面亮度",1,.1,2];
const wave: Slider = ["waveSpread","Wave width","波纹宽度",1,.25,3];
const band: Slider = ["stripeDensity","Stripe density","条纹密度",1,.2,3];
const scatter: Slider = ["scatterGain","Cloud brightness","云层亮度",1,.2,2];
const settings: Partial<Record<UrpKernel, Slider[]>> = {
  probe: [["probeOffset","Probe boundary","探针交界位置",0,-1,1],["probeSpan","Interpolation span","探针过渡宽度",1,.15,3]],
  planar: [["mirrorSize","Reflector radius","反射面半径",1.55,.5,2.2],["mirrorElevation","Mirror elevation","反射面高度",-.66,-1,-.42]],
  calibrator: [["patchRoughness","Swatch roughness","色卡粗糙度",1,.05,1],["patchSize","Patch size","色块大小",1,.45,1.08]],
  blur: [["blurAspect","Horizontal spread","横向扩散",1,0,3],["blurVertical","Vertical spread","纵向扩散",1,0,3]],
  chromatic: [["fringeFalloff","Edge falloff","边缘衰减",1,.2,3],
    ["fringeSoftness","Spectral spread","光谱扩散",.43,0,1]],
  shafts: [["rayDecay","Ray decay","光束衰减",.95,.7,1,.005],["rayThreshold","Light threshold","亮部阈值",.58,0,2]],
  decal: [["decalScale","Decal size","贴花尺寸",1,.3,1.8],
    ["stampRotation","Stamp angle (°)","贴花旋转 (°)",-17,-180,180,1],band],
  gamma: [["gammaPower","Gamma exponent","伽马指数",2.2,1,3]],
  taa: [["clipMargin","History clamp margin","历史限幅余量",0,0,.25,.005],
    ["taaRejection","Motion rejection","拖影抑制",.76,0,1]],
  rim: [["rimGain","Rim brightness","边缘亮度",1,0,2],
    ["rimFalloff","Edge falloff","边缘衰减",.42,0,1]],
  tint: [["filterGain","Filter brightness","滤镜亮度",1,.2,2],
    ["preserveLuma","Preserve luminance","保留亮度",.71,0,1]],
  fur: [
    ["furComb","Pile lean","绒毛倒伏",1,0,2],
    ["furClump","Tuft definition","毛束聚拢",1,0,1.5],
    ["furPattern","Stripe intensity","斑纹强度",1,0,1],
    ["furDensity","Coat density","毛发密度",1,.3,1.6],
    ["furTaper","Tip taper","毛尖收细",.72,.1,.95],
    ["furOcclusion","Root shadow","毛根遮蔽",.72,0,1],
    ["furSheen","Fiber sheen","毛发光泽",1,0,2],
    ["furSag","Fur droop","毛发下垂",1,0,3],["furSway","Sway","摆动幅度",1,0,3]],
  rain: [["splashGain","Rain splash brightness","落雨溅光",.86,0,2],["rainDrift","Rain slant","雨线倾斜",.11,-.4,.4],["rainLength","Streak length","雨线长度",1,.25,2.5]],
  lightning: [["boltForks","Branch count","分叉数",5,0,8,1],["boltWidth","Bolt thickness","闪电宽度",1,.25,3],["boltRate","Pulses per second","闪动频率",7,1,16,1]],
  fire: [["emberDensity","Ember density","余烬密度",.74,0,1],["heatWarp","Heat distortion","热扭曲",1,0,3],["flameGain","Flame brightness","火焰亮度",1,.1,3],["rainbowRamp","Rainbow ramp","彩虹色带",0,0,1,1]],
  crack: [["ringScale","Ring radius","光环半径",1,.42,1.48],["parallaxDepth","Parallax depth","星空视差",1,0,2],
    ["edgeWidth","Edge width","裂隙边宽",1,.1,3],["starGain","Star brightness","星光亮度",1,0,3]],
  cloudshell: [scatter,["silverLining","Silver lining","云边亮度",.84,0,2]],
  volume: [scatter,["cloudCurl","Erosion scale","云缘侵蚀",.71,0,1.5]],
  vat:[band,surface],skin:[band,surface],
  outline: [["fillLight","Fill brightness","填充亮度",1,.2,2],
    ["strokeFade","Stroke variation","描边渐变",.86,0,1]],
  bake: [pattern], oit: [["layerSpacing","Layer spacing","层间距",1,.5,1.4]],
  hex: [pattern,["hexGlow","Seam emission","接缝发光",1.18,0,3],surface],
  stocking: [weave,["silkLuster","Fiber luster","纤维光泽",.82,0,1.8],surface],
  aniso: [weave,["brushTilt","Brushing angle (°)","拉丝倾角 (°)",6,-45,45,1],surface],
  parallax: [pattern,["reliefShadow","Mortar shadow","砖缝投影",.81,0,1],surface],
  graph: [pattern,["veinGold","Metal inlay","金属嵌线",.82,0,1.5],surface], bands: [["bandRim","Rim light","轮廓补光",.78,0,1.5],surface],
  polar: [pattern,surface], flow: [pattern,surface], glint: [pattern,["glintSpread","Glint spread","闪光范围",.76,0,1.5],surface],
  diamond: [["gemIOR","Index of refraction","折射率",2.34,1.1,2.7],surface],
  face: [["faceSoftness","Shadow softness","阴影柔度",.009,.001,.12,.001]],
  sdf: [["sdfSoftness","Contour softness","轮廓柔度",1,.25,4]],
  dither: [["ditherStep","Dither cell size","抖动单元尺寸",1,1,8,1],
    ["grayLevels","Gray levels","灰阶数",8,2,32,1]],
  ripple: [wave,["poolDepth","Tile depth","池砖深度",.63,0,1],surface],
  pbr:[surface,["roughnessBias","Roughness bias","粗糙度偏移",0,-.6,.6]],
  lookdev:[surface,["metalBias","Metallic bias","金属度偏移",0,-1,1]],
  cubeblur:[surface],
  paintcan: [band,["paintGloss","Wet sheen","湿漆光泽",.74,0,1.6]], workshop:[["lampHeight","Lamp height","灯光高度",.84,.45,1.6]],
  worley: [["cellCount","Cell frequency","胞元频率",5,1,16,.25]],
};
export function tuningControls(kernel: UrpKernel, variant:number): Control[] {
  let sliders: Slider[] = kernel === "ripple" && variant === 1
    ? [["waveSpread","Edge softness","边缘柔度",1,.25,3],surface]
    : kernel === "aniso" && variant === 0
      ? [weave, ["fiberAngle","Fiber angle (°)","纤维方向 (°)",0,-90,90,1],
         ["fiberRoughness","Fiber roughness","纤维粗糙度",.42,.12,1],
         ["clothSheen","Fabric sheen","绒面光泽",1,0,2], ["silkHem","Woven border","织边",.78,0,1], surface]
      : settings[kernel] ?? [];
  if (kernel === "flow" && variant === 1) sliders = [
    pattern, ["burnCutoff","Dissolve threshold","溶解阈值",.24,0,.78],
    ["burnWidth","Ember width","灼边宽度",1,.1,2.5], surface,
  ];
  if (kernel === "blur") {
    sliders=[...sliders,["blurSigma","Gaussian width","高斯宽度",1.38,.55,2.5]];
    if (variant===1) sliders.push(["colorTolerance","Color tolerance","颜色容差",.15,.02,.6]);
  }
  if (kernel === "rim") {
    sliders = [...sliders, ["rimMask", "Show edge mask", "单看边缘遮罩", 0, 0, 1, 1]];
    if (variant === 1) sliders.push(["rimAngle", "Light angle (°)", "光照方向 (°)", 22, -180, 180, 1]);
  }
  return sliders.map(([key,en,zh,value,min,max,step=.01])=>({
    key,type:"range",label:{en,zh},default:value,min,max,step,
  }));
}
