import { copyGalleryFilters } from "./study-route";

export const returnKey = "gamedev.gallery.oauth";

const base = import.meta.env.BASE_URL;
export function isAccountPage(path: string) {
  return ["", "palettes/", "terms/", "community/", "contribute/"].some(route =>
    path === base + route || path === base + route + "index.html");
}

// Run before the catalog reads its language. A different tab may have changed
// the saved locale while this tab was at GitHub.
function restoreGallery() {
  if (!import.meta.env.VITE_SUPABASE_URL || location.pathname !== base) return;
  const query = new URLSearchParams(location.search);
  const code = query.get("code");
  const error = query.get("error") ?? new URLSearchParams(location.hash.slice(1)).get("error");
  if (!code && !error) return;
  const target = new URL(base, location.origin);
  target.hash = "catalog";
  let panel: "stats" | "manage" | undefined;
  let page: string | undefined;
  try {
    const saved = sessionStorage.getItem(returnKey);
    if (saved) {
      const back = new URL(saved);
      if (back.origin === target.origin && !back.username && !back.password) {
        copyGalleryFilters(back, target);
        const dest = back.searchParams.get("panel");
        if (back.pathname === base + "admin/" && (dest === "stats" || dest === "manage")) panel = dest;
        if (!error && isAccountPage(back.pathname)) {
          if (back.pathname === base || back.pathname === base + "index.html") target.hash = back.hash;
          else page = back.href;
        }
      }
    }
    sessionStorage.removeItem(returnKey);
  } catch (cause) { console.warn("Gallery return filters unavailable", cause); }
  history.replaceState(history.state, "", target);
  return { code, error, panel, page, flowId: query.get("sb_flow_id") ?? undefined };
}

export const galleryCallback = restoreGallery();
