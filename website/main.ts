import { preloadPreview, posterURL } from "./catalog/preview-load";
import { isActionIcon, setIconAction } from "./ui/action-icons";
import { redirectUnlisted } from "./catalog/visibility";
import { localLanguage, translate as text, htmlLanguage, type Locale } from "./language";
import { bindInkResources } from "./ink-resources";
import { preparePreviewDefaults, mountPreviewDefaultsAdmin } from "./catalog/preview-defaults";
import { mountStudioPanel } from "./catalog/studio-panel";
import { createParameterHistory, mountParameterActions } from "./ui/parameter-history";
import { markPreviewReady } from "./ui/preview-ready";
import { mountInkWorkbench } from "./ink-slash/layout";
import { galleryReturnURL } from "./catalog/study-route";
import { relatedTermStrip, relatedEffectTerms } from "./catalog/related-terms";
import { bindBrowseBack } from "./catalog/navigation";
import { siteHeader, galleryManagerURL, localGalleryEditor } from "./ui/navigation";

if (!redirectUnlisted("skills", "ink-slash")) startInkPage();

async function startInkPage() {
  await preparePreviewDefaults("skills:ink-slash");
  const el = (id: string) => document.getElementById(id)!;
  let language = localLanguage();
  let headerLanguage: Locale | undefined;
  const key = "skills:ink-slash";
  preloadPreview(key);
  const layout = mountInkWorkbench();
  const viewport = document.querySelector<HTMLElement>("#stage .viewport")!;
  const poster = new Image();
  poster.className = "stage-poster";
  poster.alt = "";
  poster.decoding = "async";
  poster.fetchPriority = "high";
  const src = posterURL(key);
  if (src) {
    poster.onerror = () => poster.remove();
    poster.src = src;
    viewport.append(poster);
  }
  const resources = bindInkResources();
  const manage = document.createElement("a");
  manage.dataset.t = "Manage this effect|管理此效果";
  if (localGalleryEditor) document.querySelector(".ink-links")?.append(manage);

  function translate() {

    manage.href = galleryManagerURL(language, "skills:ink-slash");
    document.documentElement.lang = htmlLanguage(language);
    if (headerLanguage !== language) {
      const header = document.querySelector("[data-site-start]") ?? document.querySelector("header")!;
      header.outerHTML = siteHeader(
        "effects",
        language,
        "lang",
      );
      headerLanguage = language;
    }
    for (const node of document.querySelectorAll<HTMLElement>("[data-t]")) {
      const [en, zh] = node.dataset.t!.split("|");
      const label = text(en, zh, language);
      if (isActionIcon(node.dataset.actionIcon)) setIconAction(node, node.dataset.actionIcon, label);
      else node.textContent = label;
    }
    const back = el("ink-back") as HTMLAnchorElement;
    back.href = galleryReturnURL();
    bindBrowseBack(back, import.meta.env.BASE_URL, language);
    layout.updateGroups(language);
    layout.localizeExplanation(language);
    el("ink-related-terms").innerHTML = relatedTermStrip(relatedEffectTerms("skills", "ink-slash"), language);
    resources.refresh();
  }

  translate();
  import("./demo")
    .then(async (module) => {
      const playback = await module.start();
      const parameterEdits = createParameterHistory(el("ink-material-controls"));
      mountStudioPanel(el("scene-settings"), document.querySelector("#stage canvas"), {
        embedded: true, history: parameterEdits, extraSettings: playback.sceneSettings,
      });
      translate();
      await resources.ready(playback);
      layout.ready();
      playback.bindParameterHistory(parameterEdits);
      parameterEdits.refresh();
      mountParameterActions(el("ink-parameter-categories"), parameterEdits, {
        ...playback.brushSettings, scene: playback.sceneSettings,
      });
      playback.finishInitialFrame();
      viewport.dataset.ready = "true";
      markPreviewReady(key);
      const removeDefaultsAdmin = mountPreviewDefaultsAdmin(document.querySelector<HTMLElement>(".preview-inspector")!, key, language,
        () => new URL(resources.shareURL()), resources.controlKeys(), () => playback.maps.files().length > 0);
      window.addEventListener("pagehide", event => { if (!event.persisted) removeDefaultsAdmin(); });
      window.addEventListener("pagehide", event => {
        if (!event.persisted) parameterEdits.dispose();
      });
    })
    .catch((error) => {
      console.error(error);
      const notice = el("error");
      notice.hidden = false;
      notice.dataset.t =
        "Interactive preview unavailable. Open the preview clip in Resources.|当前设备无法启动实时预览，可在资源面板打开演示短片。";
      resources.unavailable();
      layout.unavailable();
      translate();
      markPreviewReady();
    });
}
