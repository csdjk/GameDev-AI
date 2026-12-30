import type { Control, Entry, Text, Values } from "./data";
import { localized, sourceLanguage, translate, type Locale } from "../language";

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
const wetFloorStage = {
  en: "Look down at a puddle on a street corner at night. Frame the far edge with a curb, a streetlamp and shop windows. Reflect the actual buildings and lights in the water with a mirrored camera. Let each drop send out fading rings that break up the warm and cool reflections. Support orbit, zoom, reset and tapping the surface. Switch between dark paving, rain rings and light cobblestones without moving the camera or restarting the rain.",
  zh: "低机位斜看雨夜街角的积水，画面上沿留出路沿石、街灯和橱窗。用镜像相机捕捉建筑与灯光的倒影。雨滴落下时，波纹向外扩散，打散水中的冷暖倒影，再逐渐消退。支持环绕、缩放、复位和点按地面。切换深色石砖、雨滴涟漪和浅色石块时保持镜头位置和雨滴的播放进度。",
};
export const meadowStage = {
  en: "Look across rolling grassland toward hazy mountain ridges, with low sunlight, cool skylight and moving cloud shadows. Use world-anchored tiles and blend into low-poly tufts without exposing bare slopes. Propagate gusts through the blades and treetops, pin the roots and let tips lag and settle. Walk with WASD or arrows and run with Shift. Use SKM_Quinn_Simple (Quinn.glb) and optional RobotExpressive when available. Otherwise use redistributable animated equivalents. Blend idle/walk/run, follow the terrain, leave a recovering trail and cast the animated mesh’s shadow onto the terrain and wind-bent blades in the sun’s direction. Hide the cursor on the first movement key or canvas click. Look around with mouse motion alone, release with Esc and click to resume. Keep touch drag, zoom and camera reset.",
  zh: "沿起伏的草坡望向远山，用低角度阳光、冷色天光和移动的云影区分层次。分块铺草，保持草根的世界坐标稳定，远景用简化草簇保持草坡和山脊连续覆盖。让阵风沿草地和树冠推进，根部固定，叶尖稍后跟上并回弹。用 WASD 或方向键行走、Shift 奔跑，默认使用 SKM_Quinn_Simple（Quinn.glb），可切换到 RobotExpressive。缺少模型时选用可分发、动作相近的角色。角色贴地移动并混合待机与走跑动作，身后草叶逐渐回弹。用太阳光的阴影贴图把角色动作投射到起伏地面和随风弯曲的草叶上。首次按移动键或点击画面后隐藏光标，移鼠即可环视，按 Esc 释放，点击恢复。保留触屏拖动、镜头跟随、缩放和复位。",
};
export const meadowSources = [
  ...["meadow.ts", "landscape.ts", "wind.ts", "grove.ts", "roam.ts", "roam.css", "mouse-look.ts", "traveler.ts", "companions.ts", "quinn-rig.ts", "quinn-maps.ts", "quinn-npr.ts", "quinn-style.ts", "armor.ts", "quinn.ts", "wardrobe.ts", "field-controls.ts",
    "cloud-regalia.ts", "flame-arc.ts", "blade-fire.ts"]
    .map(name => "skills/instanced-grass/src/" + name),
  "skills/instanced-grass/assets/eclipse.glb",
  "website/catalog/meadow.ts", "website/catalog/meadow-models.ts", "website/catalog/field-presets.ts",
  "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md",
  "website/public/models/RobotExpressive.glb", "website/public/models/RobotExpressive-LICENSE.md",
];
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
  kernel?: string;
  credit?: Entry["credit"];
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
  let goal = localized(entry.title, lang) + " — " + localized(entry.summary, lang);
  if (entry.credit) {
    const { role, work, author, handle, license } = entry.credit;
    goal += "\n\n" + [localized(role, lang), work[sourceLanguage(lang)], `${author} (${handle})`, license].filter(Boolean).join(" · ");
  }
  return formatEffectBrief(lang, {
    goal,
    stage: entry.kernel === "grass" || entry.kernel === "tree" ? localized(meadowStage, lang)
      : entry.kernel === "wet" ? localized(wetFloorStage, lang) : undefined,
    method: localized(entry.method, lang),
    parameters: params.length
      ? params
      : translate("Use the fixed inputs and output described above.", "固定示例，保留上述输入和输出。", lang),
    checks: localized(entry.checks, lang),
  });
}
