// The production manifest contains only known local effects. A shader can
// reuse a different scene, whereas a scene's own ID is encoded as true.
import { usesNativePostReferenceImage } from "./preview-inputs";
import { livePreviewMedia } from "./card-media";

declare const __PREVIEW_ASSETS__: Readonly<Record<string, [string, (string | true)?]>>;
const base = import.meta.env.BASE_URL;

export function posterURL(key: string) {
  const version = livePreviewMedia(key)?.poster ?? __PREVIEW_ASSETS__[key]?.[0];
  // Detail panels occupy roughly 90% of the width and 80% of the height.
  // Use one matching source. Widescreen framing adds scenery on both sides.
  const aspect = innerWidth / Math.max(innerHeight, 1);
  const format = aspect < .94 ? "mobile/" : aspect >= 1.55 ? "wide/" : "";
  return version ? base + "effect-posters/" + format + key.replace(":", "/") + ".webp?rev=" + version : "";
}

function inputs(key: string): [string, "fetch" | "image"][] {
  const poster = posterURL(key);
  const files: [string, "fetch" | "image"][] = poster ? [[poster, "image"]] : [];
  if (key.startsWith("skills:") && usesNativePostReferenceImage(key.slice(7)))
    files.push([base + "media/post-process-reference.webp", "image"]);
  if (key.startsWith("unity:")) {
    files.push([base + "unity-index.json", "fetch"]);
    const scene = __PREVIEW_ASSETS__[key]?.[1];
    if (scene) files.push([base + "unity-assets/scenes/" + (scene === true ? key.slice(6) : scene) + ".json", "fetch"]);
  }
  return files;
}

const issued = new Set<string>();
const sourceImage = base + "media/post-process-reference.webp";
export function resourceHint(href: string, as: "fetch" | "image", rel: "prefetch" | "preload", cors = as === "fetch") {
  if (!href || issued.has(href)) return;
  issued.add(href);
  const link = document.createElement("link");
  link.rel = rel;
  link.as = as;
  if (cors) link.crossOrigin = "anonymous";
  link.fetchPriority = rel === "preload" ? "high" : "low";
  link.href = href;
  if (rel === "prefetch") link.onload = () => link.remove();
  link.onerror = () => { issued.delete(href); link.remove(); };
  document.head.append(link);
  return link;
}

/** Hint only the selected route, before its page code and styles arrive. */
export function preloadPreview(key: string) {
  for (const [url, as] of inputs(key)) resourceHint(url, as, "preload", as === "fetch" || url === sourceImage);
}

/** Only a sustained hover should spend bandwidth on the next page. */
export function warmPreview(anchor: HTMLAnchorElement) {
  const target = new URL(anchor.href);
  if (target.origin !== location.origin || !target.pathname.startsWith(base)) return;
  const path = target.pathname.slice(base.length).replace(/\/$/, "");
  const key = path === "effects"
    ? target.searchParams.get("collection") + ":" + target.searchParams.get("case")
    : "skills:" + path;
  for (const [url, as] of inputs(key)) resourceHint(url, as, "prefetch", as === "fetch" || url === sourceImage);
  // Modal viewers load in their own browsing context. A top-level prerender
  // would spend GPU/CPU on a document the modal can never activate.

}
