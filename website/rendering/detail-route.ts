import { selectRoute, type Route } from "./backend.ts";

const pbr = "urp:370fb8acb23259f4caa5be1688c09c93";
export const nodeDetailKeys = new Set([
  "skills:mesh-particles",
  pbr,
  "urp:eb3abc17cec24d04f89f46b1732968cf",
  "urp:311d4afec92843c40b741fde59fb965d",
  "urp:609e5b049b26f504782c421a77a64493",
]);

// Only these settings have a node equivalent. Keep saved lighting rigs, HDRIs,
// authored post passes and custom outputs on the implementation that owns them.
const supported = new Set([
  "model",
  "surfacePreset",
  "grid",
  "stageBrightness",
  "environmentIntensity",
  "post.exposure",
  "post.grading",
  "post.bloom",
  "post.ao",
  "key",
  "fill",
  "bloom",
  "ao",
  "saturation",
  "contrast",
  "exposure",
]);
export function supportsNodeSetting(key: string, name: string) {
  if (name === "studio.environmentRotation") return key === pbr;
  return !name.startsWith("studio.") || supported.has(name.slice(7));
}

export function detailRoute(
  key: string,
  query: URLSearchParams,
  mobile: boolean,
  gpu: boolean,
): Route {
  if (!nodeDetailKeys.has(key)) return "A";
  for (const name of query.keys()) {
    if (!supportsNodeSetting(key, name)) return "A";
  }
  // No automatic promotion before full studio parity and sustained measurements.
  const requested = query.get("pipeline");
  return selectRoute(
    requested === "B" || requested === "C" ? [requested] : [],
    mobile,
    gpu,
  );
}
