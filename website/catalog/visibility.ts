import { bloomMobileId, bloomSceneId, bloomStandardId, uiDissolveSceneId, uiDissolveShaderId } from "./bloom";
import { meadowKey, autumnId } from "./field-presets";
import state from "./curation-state";
import removals from "../content/gallery-removals.json";
import duplicates from "../content/gallery-duplicates.json";
import compositions from "../content/gallery-compositions.json";
import { caseURL, clearLegacyUnityView, copyGalleryFilters } from "./study-route";
import { localLanguage } from "../language";
import type { Collection } from "./gallery-items";

const removed = new Set<string>(removals.removed);
const hidden = new Set<string>([...state.hidden, ...removed]);
const composites: Record<string, string[]> = compositions;
// A preset keeps its native inspector and legacy deep links, but discoveries
// (including glossary links) should lead to the shared collection entry.
const autumn = "unity:" + autumnId;
/** Comparison and preset pages retain their native links without duplicate cards. */
export function compositionChildren(key: string): string[] { return composites[key] ?? []; }
export function listed(collection: Collection, id: string) {
  return collection + ":" + id !== autumn && !hidden.has(collection + ":" + id) && !Object.hasOwn(composites, collection + ":" + id);
}
const equivalents: Record<string, string> = duplicates;

export function visibleKey(key: string): string | undefined {
  if (key === autumn) key = meadowKey;
  const children = compositionChildren(key);
  if (children.length) return children.find(child => !hidden.has(child));
  if (!hidden.has(key)) return key;
  const replacement = equivalents[key];
  return replacement && !hidden.has(replacement) ? replacement : undefined;
}

export function effectURL(key: string, lang = localLanguage()) {
  const [source, id] = key.split(":") as [Collection, string];
  if (source === "community") return import.meta.env.BASE_URL + "community/?" + new URLSearchParams({ lang, case: id });
  return source === "skills"
    ? import.meta.env.BASE_URL + id + "/?lang=" + lang
    : caseURL(source, id, lang);
}

export function redirectUnlisted(collection: Collection, id: string | null, beforeViewer = false) {
  // The autumn preset replays its original Unity parameters on old shares.
  if (!id || collection + ":" + id === autumn || !hidden.has(collection + ":" + id)) return false;
  // A local cover recording needs the original model, even when its card is unlisted.
  if (!removed.has(collection + ":" + id) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
      (window as Window & { __recordOriginalGalleryItem?: boolean }).__recordOriginalGalleryItem) return false;
  const replacement = visibleKey(collection + ":" + id);
  if (replacement) {
    const source = replacement.split(":")[0];
    const initial = new URL(location.href);
    // Existing scene edits and custom emblem edits belong to their original
    // inspectors. Keep those links replayable without listing another card.
    if (collection === "unity" && (id === bloomSceneId || id === uiDissolveShaderId)
      && initial.searchParams.has("edit")) return false;
    if (collection === "unity" && id === bloomMobileId && replacement === "unity:" + bloomStandardId) {
      initial.searchParams.set("case", bloomStandardId);
      initial.searchParams.set("studio.surfacePreset", "mobile");
      history.replaceState(history.state, "", initial);
      return false;
    }
    if (collection === "unity") clearLegacyUnityView(initial.searchParams);
    // The legacy UI shader opens the emblem variant, even when its gallery
    // owner is the point-dissolve material.
    const variant = id === uiDissolveShaderId && !hidden.has("unity:" + uiDissolveSceneId)
      ? "unity:" + uiDissolveSceneId : replacement;
    const target = new URL(effectURL(variant), location.origin);
    copyGalleryFilters(initial, target);
    // Comparison and capture are viewer-wide preferences, not effect-specific parameters.
    for (const key of ["compare", "capture"]) {
      const value = initial.searchParams.get(key);
      if (value !== null) target.searchParams.set(key, value);
    }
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
