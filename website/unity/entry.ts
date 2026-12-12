import { preloadPreview } from "../catalog/preview-load";
import { redirectUnlisted } from "../catalog/visibility";
import { redirectStudyIndex } from "../catalog/study-route";
const address = new URL(location.href);
const requested = address.searchParams;
// Old bookmarks use /unity/ for either collection. The URP detail router uses /effects/.
const legacyPath = import.meta.env.BASE_URL + "unity";
if (requested.has("case") && [legacyPath, legacyPath + "/", legacyPath + "/index.html"].includes(address.pathname)) {
  address.pathname = import.meta.env.BASE_URL + "effects/";
  history.replaceState(history.state, "", address);
}
const redirecting = redirectUnlisted(requested.get("collection") === "urp" ? "urp" : "unity", requested.get("case"), true)
  || redirectStudyIndex();
// An alias may have replaced both the case and its collection without a page reload.
const query = new URLSearchParams(location.search);
if (redirecting) {
  // The gallery owns browsing and filters.
} else if (query.get("collection") === "urp") {
  preloadPreview("urp:" + query.get("case"));
  void import("../catalog/preview-modules").then(m => m.preparePreviewModules(undefined, true)).catch(() => {});
  document.body.className = "";
  const app = document.createElement("div");
  app.id = "app";
  const shell = document.querySelector("[data-site-start]");
  if (shell) app.append(shell);
  document.body.replaceChildren(app);
  await Promise.all([import("../catalog/catalog.css"), import("../catalog/app")]);
} else {
  preloadPreview("unity:" + query.get("case"));
  // Start the renderer in parallel with the panel. main handles a failed import.
  const main = import("./main");
  void import("./viewer").catch(() => {});
  await main;
}

export {};
