import state from "../content/gallery-curation.json";
import duplicates from "../content/gallery-duplicates.json";
import { caseURL } from "./study-route";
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

export function mergedSkillPackages(collection: Collection, id: string): string[] {
  const target = collection + ":" + id;
  return Object.entries(equivalents)
    .filter(([source, keep]) => keep === target && source.startsWith("skills:") && hidden.has(source))
    .map(([source]) => source.slice("skills:".length));
}

export function effectURL(key: string, lang = localLanguage()) {
  const [source, id] = key.split(":") as [Collection, string];
  return source === "skills"
    ? import.meta.env.BASE_URL + id + "/?lang=" + lang
    : caseURL(source, id, lang);
}

export function redirectUnlisted(collection: Collection, id: string | null, controlKeys: readonly string[] = []) {
  if (!id || listed(collection, id)) return false;
  // A local cover recording needs the original model, even when its card is unlisted.
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
      (window as Window & { __recordOriginalGalleryItem?: boolean }).__recordOriginalGalleryItem) return false;
  const replacement = visibleKey(collection + ":" + id);
  if (replacement) {
    const source = replacement.split(":")[0];
    const initial = new URL(location.href);
    if (collection === "skills") {
      if (initial.searchParams.get("lesson") === "1") return false;
      const savedControls = [...controlKeys, "paused", "time", "orbit", "focus", "mode"];
      if (savedControls.some(key => initial.searchParams.has(key))) {
        initial.searchParams.set("lesson", "1");
        location.replace(initial.href);
        return true;
      }
    }
    const target = new URL(effectURL(replacement), location.origin);
    if (source === collection) {
      const keys = source === "urp" ? ["strength", "speed", "tint", "time", "paused", "orbit", "focus"] : ["t", "ref"];
      for (const name of keys) {
        const value = initial.searchParams.get(name);
        if (value !== null) target.searchParams.set(name, value);
      }
      // A Unity or URP representative uses the same viewer. Resolve the old
      // bookmark before mounting it instead of loading a second document.
      if (source !== "skills" && initial.pathname === target.pathname) {
        history.replaceState(history.state, "", target);
        return false;
      }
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
