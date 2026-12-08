const base = import.meta.env.BASE_URL;
const filters = ["lang", "q", "category", "kind", "group", "shown"] as const;

export function galleryReturnURL() {
  const current = new URL(location.href);
  const url = new URL(base, location.origin);
  for (const key of filters) {
    const value = current.searchParams.get(key);
    if (value) url.searchParams.set(key, value);
  }
  for (const tag of current.searchParams.getAll("tag")) url.searchParams.append("tag", tag);
  const source =
    current.searchParams.get("collection") ??
    (current.pathname.startsWith(base + "unity/") ? "unity" : "");
  if (source) url.searchParams.set("collection", source);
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
  language: "zh" | "en",
) {
  const query = new URLSearchParams({ case: id, collection, lang: language });
  return base + "effects/?" + query;
}
