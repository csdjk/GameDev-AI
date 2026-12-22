import { grassTitle } from "../catalog/field-presets.ts";
import { tuningControls } from "./tuning.ts";
import { climates, fieldControls } from "../../skills/instanced-grass/src/field-controls.ts";
import { effectEnglishName } from "../catalog/effect-names";
import type { Control, Entry, Text } from "../catalog/data";
import inventory from "./source-index.json";
import recipes from "./recipes.json";
import { variantInstructions } from "./prompt-variants";
import { relatedTerms } from "./terms";

export const urpRevision = inventory.revision;
export type UrpKernel = keyof typeof recipes;
export type UrpEntry = Entry & {
  id: string;
  kind: "scene" | "shader" | "compute" | "shadergraph";
  sourcePath: string;
  kernel: UrpKernel;
  variant: number;
  method: Text;
  checks: Text;
};
const animated = new Set<UrpKernel>([
  "paintcan",
  "taa",
  "shafts",
  "volume",
  "cloudshell",
  "fire",
  "crack",
  "fur",
  "skin",
  "grass",
  "tree",
  "lightning",
  "rain",
  "wet",
  "sspr",
  "ssr",
  "flow",
  "ripple",
  "vat",
  "face",
]);
const primary: Partial<Record<UrpKernel, [string, string]>> = {
  paintcan: ["Swirl twist", "颜料旋转幅度"],
  workshop: ["Lamp intensity", "施工灯亮度"],
  worley: ["Slice depth", "切片深度"],
  fur: ["Coat length", "毛发长度"],
  parallax: ["Relief depth", "视差深度"],
  stocking: ["Fabric coverage", "织物覆盖率"],
  diamond: ["Dispersion", "色散强度"],
  ice: ["Interior depth", "冰层深度"],
  glint: ["Sparkle intensity", "闪片亮度"],
  volume: ["Cloud density", "云体密度"],
  probe: ["Probe contribution", "探针光照贡献"],
  planar: ["Mirror reflectance", "镜面反射强度"],
  calibrator: ["Patch luminance", "色块亮度"],
  height: ["Height multiplier", "高度倍率"],
  grass: ["Wind bend", "风力弯曲"],
  tree: ["Wind bend", "风力弯曲"],
  skin: ["Pose amplitude", "动作幅度"],
  vat: ["Motion amplitude", "运动幅度"],
  dither: ["Gradient exponent", "渐变指数"],
  depth: ["Eye-depth frequency", "眼深条带频率"],
  coords: ["Coordinate output blend", "坐标显示混合"],
  outline: ["Outline width", "描边宽度"],
  rim: ["Rim intensity", "边缘光强度"],
  hbao: ["Occlusion strength", "遮蔽强度"],
  taa: ["History weight", "历史权重"],
  pbr: ["Metalness", "金属度"],
  cubeblur: ["Roughness", "粗糙度"],
  sdf: ["Contour threshold", "距离阈值"],
  aniso: ["Highlight intensity", "高光强度"],
  face: ["Light direction", "光源方向"],
  bands: ["Ramp levels", "光照色阶"],
  oit: ["Layer opacity", "片层透明度"],
  decal: ["Decal opacity", "贴花透明度"],
  rain: ["Rain density", "雨线密度"],
  wet: ["Ripple strength", "雨滴波纹强度"],
  sspr: ["Reflection strength", "反射强度"],
  ssr: ["Reflection strength", "反射强度"],
  blur: ["Filter radius", "滤波半径"],
  chromatic: ["Channel separation", "通道分离"],
};
function defaultStrength(kernel: UrpKernel, variant: number) {
  if (kernel === "sspr" || (kernel === "ssr" && variant !== 1)) return .98;
  if (kernel === "wet") return 1;
  if (kernel === "volume" && variant === 1) return .5;
  if (kernel === "dither") return 2.2;
  if (kernel === "depth") return .02;
  if (kernel === "sdf" && variant === 0) return .5;
  if (kernel === "outline") return variant === 1 ? .25 : .7;
  return ["coords", "green", "rim", "glint"].includes(kernel) ? 1 : .7;
}
export const urpEntries: UrpEntry[] = inventory.items.map((row) => {
  const kernel = row.kernel as UrpKernel;
  const courtyard = kernel === "ssr" && row.kind === "scene";
  const recipe = recipes[kernel];
  const [en, zh] =
    kernel === "pbr" && row.variant === 1
      ? ["Roughness", "粗糙度"]
      : kernel === "cloudshell" && row.variant < 2 ? ["Shell thickness", "云壳厚度"]
      : (primary[kernel] ?? ["Effect amount", "效果强度"]);
  const controls: Control[] = [
    {
      key: "strength",
      type: "range",
      label: { en, zh },
      default: defaultStrength(kernel, row.variant),
      min: 0,
      max: kernel === "wet" ? 2 : kernel === "dither" ? 5 : kernel === "depth" ? 0.1 : 1,
      step: kernel === "depth" ? 0.001 : 0.01,
    },
  ];
  if (kernel === "ssr" && row.variant !== 1) controls.push(
    {key:"ssrDistance",type:"range",label:{en:"Ray distance",zh:"追踪距离"},default:8,min:2,max:12,step:.1},
    {key:"ssrThickness",type:"range",label:{en:"Depth thickness",zh:"深度厚度"},default:.13,min:.04,max:.4,step:.01},
    {key:"ssrSteps",type:"range",label:{en:"Maximum steps",zh:"最大步数"},default:96,min:24,max:128,step:8},
    {key:"ssrRoughness",type:"range",label:{en:"Reflection roughness",zh:"反射粗糙度"},default:.18,min:0,max:1,step:.01},
    {key:"ssrEdgeFade",type:"range",label:{en:"Screen edge fade",zh:"屏幕边缘衰减"},default:.08,min:.02,max:.25,step:.01},
    {key:"ssrQuality",type:"select",label:{en:"Reflection resolution",zh:"反射分辨率"},default:"high",options:[
      {value:"low",label:{en:"Performance · 50%",zh:"性能 · 50%"}},
      {value:"balanced",label:{en:"Balanced · 75%",zh:"均衡 · 75%"}},
      {value:"high",label:{en:"High · 100%",zh:"高清 · 100%"}},
      {value:"ultra",label:{en:"Ultra · 150%",zh:"超高清 · 150%"}},
    ]},
    {key:"ssrFill",type:"toggle",label:{en:"Fill small holes",zh:"孔洞修复"},default:true},
    {key:"ssrView",type:"select",label:{en:"Reflection output",zh:"反射输出"},default:row.variant===2?"layer":"composite",options:[
      {value:"layer",label:{en:"Isolate reflections",zh:"突出反射层"}},
      {value:"composite",label:{en:"Composite",zh:"合成画面"}},
      {value:"buffer",label:{en:"Reflection buffer",zh:"反射缓冲"}},
      {value:"coverage",label:{en:"Resolved confidence",zh:"修复后置信度"}},
      {value:"rawCoverage",label:{en:"Raw confidence",zh:"原始置信度"}},
    ]},
  );
  if (kernel === "sspr") controls.push(
    {key:"ssprRoughness",type:"range",label:{en:"Reflection roughness",zh:"反射粗糙度"},default:.18,min:0,max:1,step:.01},
    {key:"ssprFresnel",type:"range",label:{en:"Fresnel exponent",zh:"菲涅耳指数"},default:2.5,min:.5,max:6,step:.05},
    {key:"ssprDistanceFade",type:"range",label:{en:"Distance fade",zh:"距离衰减"},default:.15,min:0,max:1,step:.01},
    {key:"ssprEdgeFade",type:"range",label:{en:"Screen edge fade",zh:"屏幕边缘衰减"},default:.09,min:.02,max:.25,step:.01},
    {key:"ssprFill",type:"toggle",label:{en:"Fill small holes",zh:"小孔洞修复"},default:true},
    {key:"ssprQuality",type:"select",label:{en:"Reflection resolution",zh:"反射分辨率"},default:"high",options:[
      {value:"low",label:{en:"Performance · 50%",zh:"性能 · 50%"}},
      {value:"balanced",label:{en:"Balanced · 75%",zh:"均衡 · 75%"}},
      {value:"high",label:{en:"High · 100%",zh:"高清 · 100%"}},
      {value:"ultra",label:{en:"Ultra · 150%",zh:"超高清 · 150%"}},
    ]},
    {key:"ssprView",type:"select",label:{en:"Reflection output",zh:"反射输出"},default:"composite",options:[
      {value:"composite",label:{en:"Composite",zh:"合成画面"}},
      {value:"buffer",label:{en:"Reflection buffer",zh:"反射缓冲"}},
      {value:"coverage",label:{en:"Resolved coverage",zh:"修复后遮罩"}},
      {value:"rawCoverage",label:{en:"Raw coverage",zh:"原始遮罩"}},
    ]},
  );
  if (kernel === "sspr" || (kernel === "ssr" && row.variant !== 1)) controls.push(
    {key:kernel+"FillRadius",type:"range",label:{en:"Hole search radius (px)",zh:"补洞范围 (px)"},default:6,min:1,max:12,step:1},
    {key:kernel+"Temporal",type:"toggle",label:{en:"Temporal stabilization",zh:"时序稳定"},default:true},
    {key:kernel+"Blur",type:"toggle",label:{en:"Gaussian blur",zh:"高斯模糊"},default:true},
    {key:kernel+"BlurRadius",type:"range",label:{en:"Blur radius (px)",zh:"模糊半径 (px)"},default:.85,min:0,max:4,step:.05},
  );
  if (kernel === "wet") controls.push(
    {key:"wetLevel",type:"range",label:{en:"Water level offset",zh:"积水高度偏移"},default:0,min:-1,max:1,step:.01},
    {key:"wetSmoothness",type:"range",label:{en:"Water smoothness",zh:"水面光滑度"},default:1,min:0,max:1,step:.01},
    {key:"wetFlow",type:"range",label:{en:"Flow intensity",zh:"水面流动强度"},default:1,min:0,max:2,step:.01},
    {key:"wetNormal",type:"range",label:{en:"Ground normal strength",zh:"地面法线强度"},default:1,min:0,max:2,step:.01},
  );
  if (kernel === "ice") {
    controls.push(
      { key: "iceTint", type: "color", label: { en: "Color tint", zh: "色调" }, default: "#ffffff" },
      { key: "reflectionStrength", type: "range", label: { en: "Reflection strength", zh: "反射强度" },
        default: 1, min: 0, max: 2, step: .01 },
      { key: "fresnelPower", type: "range", label: { en: "Fresnel exponent", zh: "菲涅耳指数" },
        default: 3, min: .5, max: 8, step: .05 },
      { key: "crackIntensity", type: "range", label: { en: "Crack intensity", zh: "裂纹强度" },
        default: 1, min: 0, max: 2, step: .01 },
      { key: "detailScale", type: "range", label: { en: "Detail scale", zh: "细节缩放" },
        default: 1, min: .25, max: 4, step: .05 },
    );
    if (row.variant > 0) controls.push(
      { key: "normalStrength", type: "range", label: { en: "Normal strength", zh: "法线强度" },
        default: 1, min: 0, max: 2, step: .01 },
      { key: "refractionRatio", type: "range", label: { en: "Refraction ratio", zh: "折射比" },
        default: .75, min: .5, max: 1, step: .01 },
    );
  }
  const isStaticVariant = (kernel === "volume" && row.variant > 0) || (kernel === "ripple" && row.variant === 1);
  if (animated.has(kernel) && !isStaticVariant)
    controls.push({
      key: "speed",
      type: "range",
      label: { en: "Animation speed", zh: "动画速度" },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    });
  controls.push(...tuningControls(kernel, row.variant));
  if (kernel === "cubeblur" || kernel === "pbr" || kernel === "lookdev" || kernel === "fur")
    controls.push({key:"sampleTint", type:"color", label:{en:"Base tint", zh:"底色叠染"}, default:"#ffffff"});
  if (kernel === "grass" || kernel === "tree")
    for (const [key, en, zh, value, min, max, step] of fieldControls) {
      const field: Control = {key, type: "range", label: {en, zh}, default: kernel === "tree" ? climates.grove[key] : value, min, max, step};
      // Preserve legacy control order and share keys in both inspectors.
      const index = controls.findIndex(c => c.key === key);
      if (index < 0) controls.push(field);
      else controls[index] = field;
    }
  if (kernel === "hbao") {
    controls.push(
      { key: "radius", type: "range", label: { en: "Radius (world units)", zh: "半径（世界单位）" },
        default: .48, min: .08, max: 1.2, step: .01 },
      { key: "bias", type: "range", label: { en: "Angle bias (°)", zh: "角度偏置（°）" },
        default: 7, min: 0, max: 25, step: .5 },
      { key: "quality", type: "select", label: { en: "Sampling quality", zh: "采样质量" }, default: "high",
        options: [
          { value: "performance", label: { en: "Performance", zh: "性能优先" } },
          { value: "balanced", label: { en: "Balanced", zh: "均衡" } },
          { value: "high", label: { en: "High", zh: "高质量" } },
        ] },
      { key: "view", type: "select", label: { en: "Output", zh: "显示模式" }, default: "composite",
        options: [
          { value: "composite", label: { en: "Composite", zh: "合成画面" } },
          { value: "occlusion", label: { en: "Occlusion only", zh: "仅遮蔽（AO）" } },
        ] },
    );
  }
  if (kernel === "tint")
    controls.push({
      key: "tint",
      type: "color",
      label: { en: "Filter color", zh: "滤镜颜色" },
      default: "#9cd9b0",
    });
  return {
    ...row,
    kind: row.kind as UrpEntry["kind"],
    kernel,
    ...recipe,
    slug: "urp-" + row.id,
    aliases: {
      en: [row.sourcePath.split("/").pop()!, row.title.en, ...(courtyard ? ["Courtyard Reflections"] : []),
        ...(kernel === "grass" ? ["GPU-Instanced Grass", "Wind-Driven Grass Instances"] : [])],
      zh: [row.title.zh, ...(courtyard ? ["镜面庭院倒影"] : []),
        ...(kernel === "grass" ? ["实例化草地", "风吹实例草丛", "草原"] : [])],
    },
    terms: relatedTerms(kernel),
    sourcePaths: [row.sourcePath],
    controls,
    ...variantInstructions(row, recipe, { en, zh }),
    title: kernel === "grass" ? grassTitle : { ...row.title, en: effectEnglishName("urp", row.title.en, row.sourcePath) },
  };
});

/** The browser list needs descriptions and links; preview controls and prompt recipes stay in the editor. */
export function urpGalleryIndex() {
  return urpEntries.map(({ id, kind, sourcePath, kernel, category, slug, title, summary, aliases, terms }) =>
    ({ id, kind, sourcePath, kernel, category, slug, title, summary, aliases, terms }));
}
