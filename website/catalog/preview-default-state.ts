import { waterAppearanceKey } from "../unity/water-appearance-labels.ts";

export type PreviewDefaultPair = [string, string];
let defaults: PreviewDefaultPair[] | null = null;
export function setSavedPreviewDefaults(pairs: PreviewDefaultPair[] | null) { defaults = pairs; }
export function savedPreviewQuery() { return new URLSearchParams(defaults ?? []); }
export function hasSavedPreviewDefaults() { return defaults !== null; }
export function editGroup(group: string) {
  if (group === "相机效果") return "Camera effect";
  if (group === "水体质感") return "Water appearance";
  if (group === "提交批次") return "Draw submission";
  if (group === "能量分层") return "Energy layers";
  if (group === "运动") return "Motion";
  return group;
}
export function editKey(group: string, key: string) {
  if (group === "Motion") {
    if (key === "晃动幅度") return "Slosh amplitude";
    if (key === "晃动频率") return "Slosh frequency";
    if (key === "横移距离") return "Travel distance";
    if (key === "残影间隔") return "Echo interval";
  }
  if (group === "Water appearance") return waterAppearanceKey(key);
  if (group === "Energy layers") {
    if (key === "能量球内核") return "Plasma core";
    if (key === "流动外壳") return "Outer shell";
  }
  return key;
}
export function editIdentity(name: string, value: string) {
  if (name !== "edit") return name;
  try {
    const entry = JSON.parse(value);
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const group = editGroup(entry[0]);
    return "edit:" + JSON.stringify([group, typeof entry[1] === "string" ? editKey(group, entry[1]) : entry[1]]);
  } catch { return null; }
}
export function mergePreviewDefaults(query: URLSearchParams, pairs: PreviewDefaultPair[]) {
  const explicit = new Set([...query].map(([key, value]) => editIdentity(key, value)));
  for (const [key, value] of pairs) {
    const id = editIdentity(key, value);
    if (id !== null && !explicit.has(id)) { query.append(key, value); explicit.add(id); }
  }
}
