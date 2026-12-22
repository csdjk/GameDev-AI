export const previewModelOptions = [
  { id: "quinn", zh: "Quinn 角色", en: "Quinn character" },
  { id: "sphere", zh: "球体", en: "Sphere" },
  { id: "cube", zh: "立方体", en: "Cube" },
  { id: "capsule", zh: "胶囊体", en: "Capsule" },
  { id: "plane", zh: "平面", en: "Plane" },
  { id: "cylinder", zh: "圆柱体", en: "Cylinder" },
  { id: "cloth", zh: "褶皱布料", en: "Draped cloth" },
  { id: "gem", zh: "切面晶体", en: "Faceted crystal" },
  { id: "vessel", zh: "莲瓣盏", en: "Lotus bowl" },
  { id: "knot", zh: "环形结", en: "Torus knot" },
] as const;

export type BuiltinPreviewModelId = typeof previewModelOptions[number]["id"];
export type PreviewModelId = BuiltinPreviewModelId | "custom";
export const localPreviewModelOption = { id: "custom", zh: "本地模型", en: "Local model" } as const;
export const clothSetup = {
  en: "Drape an 80 by 80 quad grid over a low, uneven support. Use a 2.4 by 2.23 footprint, a 0.66 peak and a flared hem resting on the floor. Keep the flat UVs, recompute smooth normals and tangents, then view from about 42 degrees above the floor. A generated drape will differ in the exact folds.",
  zh: "用 80 × 80 格网布面覆盖低矮起伏的支撑物，铺开约 2.4 × 2.23，最高处约 0.66，四周下摆自然落地。保留展开时的 UV，重算法线和切线，初始俯角约 42°。程序生成的褶皱位置会有差异。",
};
export const previewModelQueryKey = "studio.model";

export function isPreviewModelId(value: unknown): value is PreviewModelId {
  return value === "custom" || previewModelOptions.some(option => option.id === value);
}

export function previewModelFromQuery(query: URLSearchParams, fallback: BuiltinPreviewModelId = "quinn"): PreviewModelId {
  const value = query.get(previewModelQueryKey);
  return isPreviewModelId(value) ? value : fallback;
}

// Animation indices are part of existing shared URLs; keep their order stable.
export const previewAnimationNames = ["Running", "Walking", "Dance", "Idle"] as const;
export const defaultPreviewAnimation = previewAnimationNames.indexOf("Idle");
