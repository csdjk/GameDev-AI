import { galleryVisitor } from "../catalog/visitor";

async function reportView(item: string) {
  try {
    const visitor = await galleryVisitor();
    const url = new URL("/rest/v1/rpc/gallery_view", import.meta.env.VITE_SUPABASE_URL);
    const response = await fetch(url, {
      method: "POST", credentials: "omit", keepalive: true, referrerPolicy: "strict-origin",
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ item, visitor }), signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    if (typeof await response.json() !== "boolean") throw Error("Invalid view receipt");
  } catch (error) {
    console.warn("Could not record effect view", error);
  }
}

let pending: number | undefined;
/** Embedded viewers reveal only after their first complete render (or explicit fallback). */
export function markPreviewReady(item?: string) {
  document.documentElement.dataset.previewReady = "true";
  if (window.parent !== window && window.name === "gamedev-detail-preview")
    window.parent.postMessage({ type: "gamedev-preview-ready" }, location.origin);
  // Retained frames can switch effects. Only count a successful, visible render.
  if (pending !== undefined) cancelAnimationFrame(pending);
  if (!item || !import.meta.env.VITE_SUPABASE_URL || import.meta.env.DEV ||
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) ||
      new URLSearchParams(location.search).get("capture") === "1") return;
  pending = requestAnimationFrame(() => {
    pending = undefined;
    if (document.hidden || document.documentElement.dataset.previewSuspended === "true" ||
        window.frameElement?.hasAttribute("hidden")) return;
    void reportView(item);
  });
}
