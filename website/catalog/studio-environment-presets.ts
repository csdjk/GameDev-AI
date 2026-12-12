// Stable IDs are shared by scene URLs, thumbnails and the lazy HDR loader.
const assetBase = import.meta.env?.BASE_URL ?? "/";
export const defaultPreviewEnvironment = "default";
export const previewEnvironmentQueryKey = "studio.environment";
export const previewEnvironmentPresets = [
  { id: "default", en: "Default studio", zh: "默认摄影棚", thumbnail: assetBase + "environments/default.webp", hdr: undefined, lighting: undefined, sky2k: undefined, sky4k: undefined },
  { id: "studio-soft", en: "Softbox studio", zh: "柔光摄影棚", thumbnail: assetBase + "environments/studio-soft.webp", hdr: assetBase + "environments/studio-soft.hdr", lighting: assetBase + "environments/studio-soft-lighting.hdr", sky2k: assetBase + "environments/studio-soft-sky-2k.hdr.gz", sky4k: assetBase + "environments/studio-soft-sky-4k.hdr.gz" },
  { id: "studio-strip", en: "Strip-light studio", zh: "条形灯摄影棚", thumbnail: assetBase + "environments/studio-strip.webp", hdr: assetBase + "environments/studio-strip.hdr", lighting: assetBase + "environments/studio-strip-lighting.hdr", sky2k: assetBase + "environments/studio-strip-sky-2k.hdr.gz", sky4k: assetBase + "environments/studio-strip-sky-4k.hdr.gz" },
  { id: "interior", en: "Indoor daylight", zh: "室内自然光", thumbnail: assetBase + "environments/interior.webp", hdr: assetBase + "environments/interior.hdr", lighting: assetBase + "environments/interior-lighting.hdr", sky2k: assetBase + "environments/interior-sky-2k.hdr.gz", sky4k: assetBase + "environments/interior-sky-4k.hdr.gz" },
  { id: "daylight", en: "Sunny meadow", zh: "晴天草地", thumbnail: assetBase + "environments/daylight.webp", hdr: assetBase + "environments/daylight.hdr", lighting: assetBase + "environments/daylight-lighting.hdr", sky2k: assetBase + "environments/daylight-sky-2k.hdr.gz", sky4k: assetBase + "environments/daylight-sky-4k.hdr.gz" },
  { id: "overcast", en: "Overcast outdoors", zh: "阴天户外", thumbnail: assetBase + "environments/overcast.webp", hdr: assetBase + "environments/overcast.hdr", lighting: assetBase + "environments/overcast-lighting.hdr", sky2k: assetBase + "environments/overcast-sky-2k.hdr.gz", sky4k: assetBase + "environments/overcast-sky-4k.hdr.gz" },
  { id: "rain-night", en: "Rain scene night sky", zh: "雨景原版夜空", thumbnail: assetBase + "environments/rain-night.webp", hdr: assetBase + "environments/rain-night.hdr", lighting: assetBase + "environments/rain-night-lighting.hdr", sky2k: assetBase + "environments/rain-night-sky-2k.hdr.gz", sky4k: assetBase + "environments/rain-night-sky-4k.hdr.gz" },
] as const;
export type PreviewEnvironmentId = (typeof previewEnvironmentPresets)[number]["id"];
export function isPreviewEnvironmentId(value: unknown): value is PreviewEnvironmentId {
  return previewEnvironmentPresets.some(preset => preset.id === value);
}
export function previewEnvironmentFromQuery(query: URLSearchParams): PreviewEnvironmentId {
  const value = query.get(previewEnvironmentQueryKey);
  return isPreviewEnvironmentId(value) ? value : defaultPreviewEnvironment;
}
