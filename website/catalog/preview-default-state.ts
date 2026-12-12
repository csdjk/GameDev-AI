import { waterAppearanceKey } from "../unity/water-appearance-labels.ts";

export type PreviewDefaultPair = [string, string];
let defaults: PreviewDefaultPair[] | null = null;
export function setSavedPreviewDefaults(pairs: PreviewDefaultPair[] | null) { defaults = pairs; }
export function savedPreviewQuery() { return new URLSearchParams(defaults ?? []); }
export function hasSavedPreviewDefaults() { return defaults !== null; }
export function editIdentity(name: string, value: string) {
  if (name !== "edit") return name;
  try {
    const entry = JSON.parse(value);
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const group = ({ "相机效果": "Camera effect", "水体质感": "Water appearance", "提交批次": "Draw submission" } as Record<string,string>)[entry[0]] ?? entry[0];
    return "edit:" + JSON.stringify([group, group === "Water appearance" && typeof entry[1] === "string" ? waterAppearanceKey(entry[1]) : entry[1]]);
  } catch { return null; }
}
export function mergePreviewDefaults(query: URLSearchParams, pairs: PreviewDefaultPair[]) {
  const explicit = new Set([...query].map(([key, value]) => editIdentity(key, value)));
  for (const [key, value] of pairs) {
    const id = editIdentity(key, value);
    if (id !== null && !explicit.has(id)) { query.append(key, value); explicit.add(id); }
  }
}
