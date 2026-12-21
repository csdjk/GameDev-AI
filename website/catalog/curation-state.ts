import bundled from "../content/gallery-curation.json";

type PublicCurationState = { hidden: string[]; cards?: Record<string, unknown> };
export type CurationUpdate = { previous: PublicCurationState; next: PublicCurationState };
export const curationUpdateEvent = "gallery-curation-update";

// Resolve the shared catalog before any list, glossary link or deep link is built.
async function publishedState(): Promise<PublicCurationState> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (import.meta.env.DEV || !url) return bundled;
  try {
    const response = await fetch(new URL("/rest/v1/rpc/gallery_catalog", url), {
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    const patches = await response.json();
    if (!patches || typeof patches !== "object" || Array.isArray(patches)) throw Error("Invalid catalog");
    const hidden = new Set(bundled.hidden);
    const cards: Record<string, unknown> = { ...bundled.cards };
    for (const [key, patch] of Object.entries(patches)) {
      if (!patch || typeof patch !== "object" || !("hidden" in patch) || typeof patch.hidden !== "boolean")
        throw Error("Invalid published entry");
      if (patch.hidden) hidden.add(key);
      else hidden.delete(key);
      if (patch.hidden || ("card" in patch && patch.card === null)) delete cards[key];
      else if ("card" in patch) cards[key] = patch.card;
    }
    return { hidden: [...hidden], cards };
  } catch (error) {
    console.warn("Live catalog unavailable, using the Pages snapshot", error);
    return bundled;
  }
}
const state = await publishedState();
export default state;

if (import.meta.hot) {
  let current = state;
  import.meta.hot.accept("../content/gallery-curation.json", updated => {
    // The editor uses a revisioned snapshot and may have a dialog or staged changes open.
    if (document.getElementById("admin-root")) return;
    if (!updated) { location.reload(); return; }
    const event = new CustomEvent<CurationUpdate>(curationUpdateEvent, {
      cancelable: true,
      detail: { previous: current, next: updated.default },
    });
    current = updated.default;
    // Quick card controls keep a visibility review in place; other pages reload.
    if (window.dispatchEvent(event)) location.reload();
  });
}
