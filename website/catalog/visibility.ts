import state from "./curation-state";
import duplicates from "../content/gallery-duplicates.json";
import { caseURL, clearLegacyUnityView, copyGalleryFilters } from "./study-route";
import { localLanguage } from "../language";
import type { Collection } from "./gallery-items";

const hidden = new Set<string>(state.hidden);
export function listed(collection: Collection, id: string) {
  return !hidden.has(collection + ":" + id);
}
const equivalents: Record<string, string> = duplicates;

export function visibleKey(key: string): string | undefined {
  if (!hidden.has(key)) return key;
  const replacement = equivalents[key];
  return replacement && !hidden.has(replacement) ? replacement : undefined;
}

export function effectURL(key: string, lang = localLanguage()) {
  const [source, id] = key.split(":") as [Collection, string];
  return source === "skills"
    ? import.meta.env.BASE_URL + id + "/?lang=" + lang
    : caseURL(source, id, lang);
}

export function redirectUnlisted(collection: Collection, id: string | null, beforeViewer = false) {
  if (!id || listed(collection, id)) return false;
  // A local cover recording needs the original model, even when its card is unlisted.
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
      (window as Window & { __recordOriginalGalleryItem?: boolean }).__recordOriginalGalleryItem) return false;
  const replacement = visibleKey(collection + ":" + id);
  if (replacement) {
    const source = replacement.split(":")[0];
    const initial = new URL(location.href);
    if (collection === "unity") clearLegacyUnityView(initial.searchParams);
    const target = new URL(effectURL(replacement), location.origin);
    copyGalleryFilters(initial, target);
    for (const [key, value] of initial.searchParams) {
      if (key.startsWith("studio.")) target.searchParams.set(key, value);
    }
    target.hash = initial.hash;
    if (source === collection) {
      const keys = source === "urp" ? ["strength", "speed", "tint", "time", "paused", "orbit", "focus"] : ["t"];
      for (const name of keys) {
        const value = initial.searchParams.get(name);
        if (value !== null) target.searchParams.set(name, value);
      }
    }
    // Both imported catalogs enter through the same document. Choose the representative
    // before mounting its viewer; an already mounted viewer may only reuse its own routes.
    if (source !== "skills" && initial.pathname === target.pathname && (beforeViewer || source === collection)) {
      history.replaceState(history.state, "", target);
      return false;
    }
    location.replace(target.href);
    return true;
  }
  const target = new URL(import.meta.env.BASE_URL, location.origin);
  target.searchParams.set("lang", localLanguage());
  target.searchParams.set("unlisted", "1");
  target.hash = "catalog";
  location.replace(target.href);
  return true;
}
