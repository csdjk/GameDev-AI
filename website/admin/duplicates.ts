import type { GalleryItem } from "../catalog/gallery-items";

export const effectKey = (item: GalleryItem) => item.collection + ":" + item.id;

// Match normalized effect titles and authored file stems. Numbered variants are
// review candidates; the owner chooses entries after inspecting their previews.
function names(item: GalleryItem) {
  const stem =
    item.path
      .split("/")
      .pop()
      ?.replace(/\.[^.]+$/, "") ?? "";
  const values = [
    item.title.en,
    item.title.zh,
    stem,
    item.collection === "skills" ? item.slug : "",
  ];
  const keys: string[] = [];
  for (const value of values) {
    const normalized = value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "");
    if (normalized.length < 2) continue;
    keys.push(normalized);
    const variant = normalized.replace(
      /(?:variant|version|pass|v)?\d{1,2}$/,
      "",
    );
    if (variant !== normalized && variant.length >= 3) keys.push(variant);
  }
  return new Set(keys);
}

export function nearDuplicates(items: GalleryItem[]) {
  const buckets = new Map<string, Set<GalleryItem>>();
  const source = new Map<GalleryItem, Set<string>>();
  for (const item of items) {
    const keys = names(item);
    source.set(item, keys);
    for (const key of keys) {
      const bucket = buckets.get(key) ?? new Set<GalleryItem>();
      bucket.add(item);
      buckets.set(key, bucket);
    }
  }
  const peers = new Map<string, Set<string>>();
  for (const [item, keys] of source) {
    const group = new Set<string>();
    for (const key of keys)
      for (const peer of buckets.get(key)!) {
        if (peer !== item) group.add(effectKey(peer));
      }
    if (group.size) peers.set(effectKey(item), group);
  }
  return peers;
}
