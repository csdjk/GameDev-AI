import type { Control, Text, Values } from "./data";
import { localized, translate, type Locale } from "../language";

type Lines = string | readonly string[];
export interface EffectBrief {
  goal: string;
  method: Lines;
  parameters: Lines;
  checks: Lines;
  stage?: string;
}

export const briefHeadings = {
  en: [
    "Effect goal",
    "Preview setup",
    "Implementation",
    "Current settings",
    "Acceptance checks",
    "Deliverables",
  ],
  zh: ["效果目标", "预览场景", "实现方法", "当前参数", "验收标准", "交付内容"],
};
export const standardStage = {
  en: "Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.",
  zh: "在深灰摄影棚里用透视镜头完整框住主体，配置柔和主光、补光、接触阴影和低对比度的半透明棋盘格地面。支持拖动环绕、滚轮或双指缩放及镜头复位。屏幕空间效果先渲染展台，再处理其颜色或深度缓冲。界面和数据图保持清晰。",
};
export const standardDelivery = {
  en: "Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.",
  zh: "交付可直接运行的 TypeScript、Three.js 和 Vite 示例，包含完整源文件、依赖与启动命令。用程序生成所需素材或附带可分发素材。将效果封装为可复用函数，适配窗口变化，并在退出时释放监听器和 GPU 资源。",
};

export function formatEffectBrief(lang: Locale, brief: EffectBrief) {
  const sections: Lines[] = [
    brief.goal,
    brief.stage ?? localized(standardStage, lang),
    brief.method,
    brief.parameters,
    brief.checks,
    localized(standardDelivery, lang),
  ];
  return sections
    .map((section, i) => {
      const body =
        typeof section === "string"
          ? section
          : section.map((line) => "- " + line).join("\n");
      return "## " + localized(briefHeadings, lang)[i] + "\n" + body;
    })
    .join("\n\n");
}

export function renderPromptTemplate(template: string, values: Values) {
  return template
    .trim()
    .replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, key: string) => {
      if (!Object.hasOwn(values, key))
        throw new Error("Missing effect setting: " + key);
      return String(values[key]);
    });
}

export interface EffectRecipe {
  title: Text;
  summary: Text;
  method: Text;
  checks: Text;
  controls: Control[];
}
export function makeRecipePrompt(
  entry: EffectRecipe,
  values: Values,
  lang: Locale,
) {
  const params = entry.controls.map((control) => {
    const value = values[control.key] ?? control.default;
    const bounds =
      control.min !== undefined && control.max !== undefined
        ? ` [${control.min}, ${control.max}]`
        : "";
    const option = control.options?.find((item) => item.value === value);
    return (
      localized(control.label, lang) +
      " (" +
      control.key +
      ") = " +
      value +
      bounds +
      (option ? " · " + localized(option.label, lang) : "")
    );
  });
  return formatEffectBrief(lang, {
    goal: localized(entry.title, lang) + " — " + localized(entry.summary, lang),
    method: localized(entry.method, lang),
    parameters: params.length
      ? params
      : translate("Use the fixed inputs and output described above.", "固定示例，保留上述输入和输出。", lang),
    checks: localized(entry.checks, lang),
  });
}
