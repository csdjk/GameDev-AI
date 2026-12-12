/** Embedded viewers reveal only after their first complete render (or explicit fallback). */
export function markPreviewReady() {
  document.documentElement.dataset.previewReady = "true";
  if (window.parent !== window && window.name === "gamedev-detail-preview")
    window.parent.postMessage({ type: "gamedev-preview-ready" }, location.origin);
}
