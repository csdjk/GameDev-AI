import { copyGalleryFilters } from "./study-route";

export const returnKey = "gamedev.gallery.oauth";

// Run before the catalog reads its language. A different tab may have changed
// the saved locale while this tab was at GitHub.
function restoreGallery() {
  const base = import.meta.env.BASE_URL;
  if (!import.meta.env.VITE_SUPABASE_URL || location.pathname !== base) return;
  const query = new URLSearchParams(location.search);
  const code = query.get("code");
  const error = query.get("error") ?? new URLSearchParams(location.hash.slice(1)).get("error");
  if (!code && !error) return;
  const target = new URL(base, location.origin);
  target.hash = "catalog";
  let panel: "stats" | "manage" | undefined;
  try {
    const saved = sessionStorage.getItem(returnKey);
    if (saved) {
      const back = new URL(saved);
      copyGalleryFilters(back, target);
      // Keep the avatar in view after signing in from the header.
      if (!error && back.origin === target.origin && back.pathname === base && !back.hash) target.hash = "";
      const dest = back.searchParams.get("panel");
      if (back.origin === location.origin && back.pathname === base + "admin/" &&
          (dest === "stats" || dest === "manage")) panel = dest;
    }
    sessionStorage.removeItem(returnKey);
  } catch (cause) { console.warn("Gallery return filters unavailable", cause); }
  history.replaceState(history.state, "", target);
  return { code, error, panel, flowId: query.get("sb_flow_id") ?? undefined };
}

export const galleryCallback = restoreGallery();
