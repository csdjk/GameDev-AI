export const previewModelOptions = [
  { id: "quinn", zh: "Quinn 角色", en: "Quinn character" },
  { id: "sphere", zh: "球体", en: "Sphere" },
  { id: "cube", zh: "立方体", en: "Cube" },
  { id: "capsule", zh: "胶囊体", en: "Capsule" },
  { id: "plane", zh: "平面", en: "Plane" },
  { id: "cylinder", zh: "圆柱体", en: "Cylinder" },
  { id: "cloth", zh: "褶皱布料", en: "Draped cloth" },
  { id: "gem", zh: "切面晶体", en: "Faceted crystal" },
] as const;

export type BuiltinPreviewModelId = typeof previewModelOptions[number]["id"];
export type PreviewModelId = BuiltinPreviewModelId | "custom";
export const localPreviewModelOption = { id: "custom", zh: "本地模型", en: "Local model" } as const;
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
