const base = import.meta.env.BASE_URL;
const filters = ["lang", "q", "category", "skill", "favorites", "kind", "group", "shown", "sort", "dir"] as const;

export function clearLegacyUnityView(query: URLSearchParams) {
  if (!query.has("ref") && !query.has("scene")) return false;
  const phase = query.get("ref");
  const captured = phase === "edit" ? 0 : phase === "play" ? 8 / 30 : undefined;
  const time = query.get("t");
  // Old camera-sync links paused the viewer at the recorded frame.
  if (captured !== undefined && time !== null && Math.abs(Number(time) - captured) < .001)
    query.delete("t");
  query.delete("ref");
  query.delete("scene");
  return true;
}

export function copyGalleryFilters(source: URL, target: URL) {
  for (const key of filters) {
    const value = source.searchParams.get(key);
    if (value) target.searchParams.set(key, value);
  }
  for (const tag of source.searchParams.getAll("tag")) target.searchParams.append("tag", tag);
}

export function galleryReturnURL() {
  const current = new URL(location.href);
  const url = new URL(base, location.origin);
  copyGalleryFilters(current, url);
  // On a detail link, collection selects the viewer. Only index links use it as a browse filter.
  if (!current.searchParams.has("case")) {
    const source = current.searchParams.get("collection") ??
      (current.pathname.startsWith(base + "unity/") ? "unity" : "");
    if (source) url.searchParams.set("collection", source);
  }
  url.hash = "catalog";
  return url.href;
}

export function redirectStudyIndex() {
  if (new URLSearchParams(location.search).has("case")) return false;
  location.replace(galleryReturnURL());
  return true;
}

export function caseURL(
  collection: "unity" | "urp",
  id: string,
  language: import("../language").Locale,
) {
  const query = new URLSearchParams({ case: id, collection, lang: language });
  return base + "effects/?" + query;
}
