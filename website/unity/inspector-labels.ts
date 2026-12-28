import { studyName } from "../catalog/study-names";
import strings from "./inspector-zh.json";
import { translate, type Language, type Locale } from "../language";

const parameters: Record<string, string> = strings.parameters;
const materials: Record<string, string> = strings.materials;
// Some original inspector captions are ambiguous or share the same English label.
const english: Record<string, string> = {
  _EdgeGlow: "Burn intensity", _EmberTravel: "Ember travel", _EmberAmount: "Ember density",
  _Glaze: "Glaze strength",
  _Relief: "Glaze texture",
  _FresnelPower: "Fresnel exponent", _FresnelScale: "Fresnel scale",
  _TintColor: "Tint", _Cutoff: "Alpha cutoff", _Glossiness: "Smoothness",
  _SpecColor: "Specular", _EmissionColor: "Emission", scanValue: "Scan position",
  scanLineWidth: "Scan band width", scanLightStrength: "Scan intensity", scanLineColor: "Scan color",
  scanTrail: "Trail length", scanGrid: "Grid density",
  scanWidthRatio: "Relative band width", _ScanValue: "Scan position",
};

import { waterAppearanceLabels } from "./water-appearance-labels.ts";
import { isLayerSwitch, poolViews } from "./pool-layers.ts";
export { waterAppearanceLabels };

function sourceParameterLabel(key: string, hint: string | undefined, lang: Language) {
  if (key === "_Angle" && hint === "Page angle") return lang === "zh" ? "翻页角度" : hint;
  if (key === "_PageSpread") return lang === "zh" ? "跨页" : "Spread";
  if (key === "_Tile" && hint === "Ramp cycles") return lang === "zh" ? "色带重复次数" : hint;
  if (waterAppearanceLabels[key]) return lang === "zh" ? waterAppearanceLabels[key] : key;
  if (key === "基础细波强度" || key === "Surface ripple strength") return lang === "zh" ? "基础细波强度" : "Surface ripple strength";
  if (key === "水色吸收" || key === "Water absorption") return lang === "zh" ? "水色吸收" : "Water absorption";
  if (key === "PreviewAnimation") return lang === "zh" ? "动作" : "Animation";
  if (key === "AnimationSpeed") return lang === "zh" ? "播放速度" : "Playback speed";
  if (/^(Instancing \(off:|实例化（关：)/.test(key))
    return lang === "zh" ? "实例化（关：42 次提交；开：1 次提交）" : "Instancing (off: 42 draws, on: 1 draw)";
  if (lang === "zh") {
    if (key === "Forward / LitTest1") return "绘制通道";
    // ShaderLab can reuse a key with different captions in different programs.
    if (hint && /[\u3400-\u9fff]/.test(hint) && /^_(?:SWITCH|group)/.test(key)) return hint;
    if (key === "_MaskCenter" && hint === "Box Mask Center") return "盒形遮罩中心";
    if (key === "_MaskCenter" && hint === "Sphere Mask Center") return "球形遮罩中心";
    if (parameters[key]) return parameters[key];
  } else {
    if (english[key]) return english[key];
    // Some ShaderLab display names are Chinese even in an English-language site.
    if (hint && /[\u3400-\u9fff]/.test(hint)) hint = undefined;
  }
  return hint || key.replace(/^_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
}

export function parameterLabel(key: string, hint: string | undefined, lang: Locale) {
  return translate(sourceParameterLabel(key, hint, "en"), sourceParameterLabel(key, hint, "zh"), lang);
}

export const rgba: Record<string, string> = { r: "红", g: "绿", b: "蓝", a: "透明度" };
export function channelLabel(component: string, lang: Locale) {
  if (lang === "en") return component.toUpperCase();
  if (lang === "zh") return rgba[component] ? rgba[component] + " " + component.toUpperCase() : component.toUpperCase() + " 分量";
  const names: Record<string, string> = { r: "Red", g: "Green", b: "Blue", a: "Opacity" };
  return translate(names[component] ?? "Component", undefined, lang) + " " + component.toUpperCase();
}

export function materialLabel(raw: string, lang: Locale) {
  if (raw === "水体质感" || raw === "Water appearance") return translate("Water appearance", "水体质感", lang);
  if (raw === "相机效果" || raw === "Camera effect") return translate("Camera effect", "相机效果", lang);
  if (raw === "提交批次" || raw === "Draw submission") return translate("Draw submission", "提交批次", lang);
  if (lang === "en") return raw;
  const name = raw.replace(/ · [a-f\d]{6}$/i, "").replace(/(?: \(Instance\))+$/, "");
  return translate(raw, materials[name] || studyName(name, "", ""), lang);
}

const outputNames: Record<string, string> = {
  "Dispatch texture": "计算输出纹理", "Thread group IDs": "线程组编号",
  "Local thread IDs": "组内线程编号", "Light camera shadow map": "光源相机阴影图",
  "Accumulated snow mask": "积雪累积遮罩", "Compute input": "计算着色器输入", "Compute SDF": "计算着色器距离场",
  "Fragment input": "片元着色器输入", "Fragment SDF": "片元着色器距离场",
};
export function outputLabel(name: string, lang: Locale) {
  if (outputNames[name]) return translate(name, outputNames[name], lang);
  const match = name.match(/^(.*) · (UV bake|Expanded edges)$/);
  if (!match) return translate(name, undefined, lang);
  return materialLabel(match[1], lang) + " · " + translate(match[2], match[2] === "UV bake" ? "UV 烘焙" : "边缘扩展", lang);
}

const comparisons = ["禁用", "从不", "小于", "等于", "小于等于", "大于", "不等于", "大于等于", "始终"];
const blend = ["零", "一", "目标颜色", "源颜色", "目标颜色反相", "源透明度", "源颜色反相", "目标透明度", "目标透明度反相", "饱和源透明度", "源透明度反相"];
const stencil = ["保持", "清零", "替换", "递增一（饱和）", "递减一（饱和）", "按位反转", "递增一（循环）", "递减一（循环）"];
const modes: Record<string, string[]> = {
  PreviewAnimation: ["跑步", "行走", "跳舞", "待机"],
  _ColorSpace: ["不转换", "伽马空间", "线性空间"], _TYPE: ["球体", "盒体", "圆柱", "圆锥"],
  _CullMode: ["不剔除", "剔除正面", "剔除背面"], _ZTestMode: comparisons, _StencilComp: comparisons,
  "Planar reflection": ["关闭", "开启"],
  _SrcBlend: blend, _DstBlend: blend, _ZWriteMode: ["关闭", "开启"], _SWITCH: ["关闭", "开启"],
  _StencilPass: stencil, _StencilFail: stencil, _StencilZFail: stencil, _StencilOp: stencil,
  _SamplerState: ["沿用纹理设置","点采样 · 重复","线性 · 重复","点采样 · 钳制","线性 · 钳制","点采样 · 镜像重复","线性 · 镜像重复","点采样 · 镜像一次","线性 · 镜像一次","线性 · U 钳制 / V 重复"],
  "Forward / LitTest1": ["前向光照", "自定义光照测试"],
};
const comparisonsEn = ["Disabled", "Never", "Less", "Equal", "Less or equal", "Greater", "Not equal", "Greater or equal", "Always"];
const stencilEn = ["Keep", "Zero", "Replace", "Increment (clamp)", "Decrement (clamp)", "Invert", "Increment (wrap)", "Decrement (wrap)"];
const blendEn = ["Zero", "One", "Destination color", "Source color", "One minus destination color", "Source alpha", "One minus source color", "Destination alpha", "One minus destination alpha", "Saturated source alpha", "One minus source alpha"];
const modesEn: Record<string, string[]> = {
  "Planar reflection": ["Off", "On"],
  PreviewAnimation: ["Running", "Walking", "Dance", "Idle"],
  _ColorSpace: ["No conversion", "Gamma", "Linear"], _TYPE: ["Sphere", "Box", "Cylinder", "Cone"],
  _CullMode: ["Off", "Cull front", "Cull back"], _ZTestMode: comparisonsEn, _StencilComp: comparisonsEn,
  _SrcBlend: blendEn, _DstBlend: blendEn, _ZWriteMode: ["Off", "On"], _SWITCH: ["Off", "On"],
  _StencilPass: stencilEn, _StencilFail: stencilEn, _StencilZFail: stencilEn, _StencilOp: stencilEn,
  _SamplerState: ["Texture default", "Point · Repeat", "Linear · Repeat", "Point · Clamp", "Linear · Clamp", "Point · Mirror", "Linear · Mirror", "Point · Mirror once", "Linear · Mirror once", "Linear · Clamp U / Repeat V"],
  "Forward / LitTest1": ["Forward lighting", "Custom lighting test"],
};

export function parameterChoices(key: string, lang: Locale) {
  if (key === "Layer view") return poolViews.map(([en, zh]) => translate(en, zh, lang));
  if (isLayerSwitch(key)) return [translate("Off", "关闭", lang), translate("On", "开启", lang)];
  return modesEn[key]?.map((caption, i) => translate(caption, modes[key]?.[i], lang));
}

export function parameterValue(key: string, value: number, lang: Locale) {
  const n = String(Number(value.toPrecision(4)));
  const option = lang !== "en" && Number.isInteger(value) ? parameterChoices(key, lang)?.[value] : undefined;
  return option ? n + " · " + option : n;
}

// Prompts preserve the exact identifier and value so that pasted settings can be used in code.
export function settingNameValue(key: string, value: string | number, lang: Locale, hint?: string) {
  const assignment = key + "=" + value;
  if (lang === "en") return assignment;
  const match = key.match(/^(.+)\.([rgbaxyzw])$/);
  const label = match
    ? parameterLabel(match[1], hint, lang) + " · " + channelLabel(match[2], lang)
    : parameterLabel(key, hint, lang);
  return label === key ? assignment : lang === "zh" ? label + "（" + assignment + "）" : label + " (" + assignment + ")";
}
