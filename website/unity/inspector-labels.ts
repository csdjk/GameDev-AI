import { studyName } from "../catalog/study-names";
import strings from "./inspector-zh.json";
import type { Language } from "../language";

const parameters: Record<string, string> = strings.parameters;
const materials: Record<string, string> = strings.materials;
// Some original inspector captions are ambiguous or share the same English label.
const english: Record<string, string> = {
  _FresnelPower: "Fresnel exponent", _FresnelScale: "Fresnel scale",
  _TintColor: "Tint", _Cutoff: "Alpha cutoff", _Glossiness: "Smoothness",
  _SpecColor: "Specular", _EmissionColor: "Emission", scanValue: "Scan position",
  scanLineWidth: "Scan band width", scanLightStrength: "Scan intensity", scanLineColor: "Scan color",
};

export function parameterLabel(key: string, hint: string | undefined, lang: Language) {
  if (lang === "zh") {
    if (key === "Forward / LitTest1") return "绘制通道";
    // ShaderLab can reuse a key with different captions in different programs.
    if (hint && /[\u3400-\u9fff]/.test(hint) && /^_(?:SWITCH|group)/.test(key)) return hint;
    if (key === "_MaskCenter" && hint === "Box Mask Center") return "盒形遮罩中心";
    if (key === "_MaskCenter" && hint === "Sphere Mask Center") return "球形遮罩中心";
    if (parameters[key]) return parameters[key];
  } else if (english[key]) return english[key];
  return hint || key.replace(/^_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

export const rgba: Record<string, string> = { r: "红", g: "绿", b: "蓝", a: "透明度" };
export function channelLabel(component: string, lang: Language) {
  if (lang === "en") return component.toUpperCase();
  return rgba[component] ? rgba[component] + " " + component.toUpperCase() : component.toUpperCase() + " 分量";
}

export function materialLabel(raw: string, lang: Language) {
  if (lang === "en") return raw;
  const name = raw.replace(/ · [a-f\d]{6}$/i, "").replace(/(?: \(Instance\))+$/, "");
  return materials[name] || studyName(name, "", "");
}

const outputNames: Record<string, string> = {
  "Dispatch texture": "计算输出纹理", "Thread group IDs": "线程组编号",
  "Local thread IDs": "组内线程编号", "Light camera shadow map": "光源相机阴影图",
  "Accumulated snow mask": "积雪累积遮罩", "Compute input": "计算着色器输入", "Compute SDF": "计算着色器距离场",
  "Fragment input": "片元着色器输入", "Fragment SDF": "片元着色器距离场",
};
export function outputLabel(name: string, lang: Language) {
  if (lang === "en") return name;
  if (outputNames[name]) return outputNames[name];
  const match = name.match(/^(.*) · (UV bake|Expanded edges)$/);
  if (!match) return name;
  return materialLabel(match[1], lang) + " · " + (match[2] === "UV bake" ? "UV 烘焙" : "边缘扩展");
}

const comparisons = ["禁用", "从不", "小于", "等于", "小于等于", "大于", "不等于", "大于等于", "始终"];
const blend = ["零", "一", "目标颜色", "源颜色", "目标颜色反相", "源透明度", "源颜色反相", "目标透明度", "目标透明度反相", "饱和源透明度", "源透明度反相"];
const stencil = ["保持", "清零", "替换", "递增一（饱和）", "递减一（饱和）", "按位反转", "递增一（循环）", "递减一（循环）"];
const modes: Record<string, string[]> = {
  _ColorSpace: ["不转换", "伽马空间", "线性空间"], _TYPE: ["球体", "盒体", "圆柱", "圆锥"],
  _CullMode: ["不剔除", "剔除正面", "剔除背面"], _ZTestMode: comparisons, _StencilComp: comparisons,
  _SrcBlend: blend, _DstBlend: blend, _ZWriteMode: ["关闭", "开启"], _SWITCH: ["关闭", "开启"],
  _StencilPass: stencil, _StencilFail: stencil, _StencilZFail: stencil, _StencilOp: stencil,
  _SamplerState: ["沿用纹理设置","点采样 · 重复","线性 · 重复","点采样 · 钳制","线性 · 钳制","点采样 · 镜像重复","线性 · 镜像重复","点采样 · 镜像一次","线性 · 镜像一次","线性 · U 钳制 / V 重复"],
  "Forward / LitTest1": ["前向光照", "自定义光照测试"],
};
const comparisonsEn = ["Disabled", "Never", "Less", "Equal", "Less or equal", "Greater", "Not equal", "Greater or equal", "Always"];
const stencilEn = ["Keep", "Zero", "Replace", "Increment (clamp)", "Decrement (clamp)", "Invert", "Increment (wrap)", "Decrement (wrap)"];
const blendEn = ["Zero", "One", "Destination color", "Source color", "One minus destination color", "Source alpha", "One minus source color", "Destination alpha", "One minus destination alpha", "Saturated source alpha", "One minus source alpha"];
const modesEn: Record<string, string[]> = {
  _ColorSpace: ["No conversion", "Gamma", "Linear"], _TYPE: ["Sphere", "Box", "Cylinder", "Cone"],
  _CullMode: ["Off", "Cull front", "Cull back"], _ZTestMode: comparisonsEn, _StencilComp: comparisonsEn,
  _SrcBlend: blendEn, _DstBlend: blendEn, _ZWriteMode: ["Off", "On"], _SWITCH: ["Off", "On"],
  _StencilPass: stencilEn, _StencilFail: stencilEn, _StencilZFail: stencilEn, _StencilOp: stencilEn,
  _SamplerState: ["Texture default", "Point · Repeat", "Linear · Repeat", "Point · Clamp", "Linear · Clamp", "Point · Mirror", "Linear · Mirror", "Point · Mirror once", "Linear · Mirror once", "Linear · Clamp U / Repeat V"],
  "Forward / LitTest1": ["Forward lighting", "Custom lighting test"],
};

export function parameterChoices(key: string, lang: Language) {
  return (lang === "zh" ? modes : modesEn)[key];
}

export function parameterValue(key: string, value: number, lang: Language) {
  const n = String(Number(value.toPrecision(4)));
  const option = lang === "zh" && Number.isInteger(value) ? modes[key]?.[value] : undefined;
  return option ? n + " · " + option : n;
}

// Prompts preserve the exact identifier and value so that pasted settings can be used in code.
export function settingNameValue(key: string, value: string | number, lang: Language, hint?: string) {
  const assignment = key + "=" + value;
  if (lang === "en") return assignment;
  const match = key.match(/^(.+)\.([rgbaxyzw])$/);
  const label = match
    ? parameterLabel(match[1], hint, lang) + " · " + channelLabel(match[2], lang)
    : parameterLabel(key, hint, lang);
  return label === key ? assignment : label + "（" + assignment + "）";
}
