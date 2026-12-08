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
  grass: ["Wind bend", "风力弯曲"],
  tree: ["Wind bend", "风力弯曲"],
  skin: ["Pose amplitude", "动作幅度"],
  vat: ["Motion amplitude", "运动幅度"],
  dither: ["Gradient exponent", "渐变指数"],
  depth: ["Eye-depth frequency", "眼深条带频率"],
  coords: ["Coordinate output blend", "坐标显示混合"],
  outline: ["Outline width", "描边宽度"],
  rim: ["Rim intensity", "边缘光强度"],
  hbao: ["Occlusion", "遮蔽强度"],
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
  blur: ["Filter radius", "滤波半径"],
  chromatic: ["Channel separation", "通道分离"],
};
function defaultStrength(kernel: UrpKernel, variant: number) {
  if (kernel === "volume" && variant === 1) return .5;
  if (kernel === "dither") return 2.2;
  if (kernel === "depth") return .02;
  if (kernel === "sdf" && variant === 0) return .5;
  if (kernel === "outline") return variant === 1 ? .25 : .7;
  return ["coords", "green", "rim", "glint"].includes(kernel) ? 1 : .7;
}
export const urpEntries: UrpEntry[] = inventory.items.map((row) => {
  const kernel = row.kernel as UrpKernel;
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
      max: kernel === "dither" ? 5 : kernel === "depth" ? 0.1 : 1,
      step: kernel === "depth" ? 0.001 : 0.01,
    },
  ];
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
      en: [row.sourcePath.split("/").pop()!, row.title.en],
      zh: [row.title.zh],
    },
    terms: relatedTerms(kernel),
    sourcePaths: [row.sourcePath],
    controls,
    ...variantInstructions(row, recipe, { en, zh }),
    title: { ...row.title, en: effectEnglishName("urp", row.title.en, row.sourcePath) },
  };
});

/** The browser list needs descriptions and links; preview controls and prompt recipes stay in the editor. */
export function urpGalleryIndex() {
  return urpEntries.map(({ id, kind, sourcePath, kernel, category, slug, title, summary, aliases, terms }) =>
    ({ id, kind, sourcePath, kernel, category, slug, title, summary, aliases, terms }));
}
