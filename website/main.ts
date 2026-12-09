import { redirectUnlisted } from "./catalog/visibility";
import { localLanguage, type Language } from "./language";
import { bindInkResources } from "./ink-resources";
import { mountStudioPanel } from "./catalog/studio-panel";
import { mountInkWorkbench } from "./ink-slash/layout";
import { bindBrowseBack } from "./catalog/navigation";
import { galleryReturnURL } from "./catalog/study-route";
import { siteHeader, galleryManagerURL, localGalleryEditor } from "./ui/navigation";

if (!redirectUnlisted("skills", "ink-slash")) startInkPage();

function startInkPage() {
  const icon = document.createElement("link");
  icon.rel = "icon";
  icon.href = import.meta.env.BASE_URL + "brand.svg";
  document.head.append(icon);

  const el = (id: string) => document.getElementById(id)!;
  let language = localLanguage();
  let headerLanguage: Language | undefined;
  const layout = mountInkWorkbench();
  const resources = bindInkResources();
  const manage = document.createElement("a");
  manage.dataset.t = "Manage this effect|管理此效果";
  if (localGalleryEditor) document.querySelector(".ink-links")?.append(manage);

  function switchLanguage() {
    language = language === "zh" ? "en" : "zh";
    try {
      localStorage.setItem("language", language);
    } catch {
      /* Session-only preference. */
    }
    const url = new URL(location.href);
    url.searchParams.set("lang", language);
    history.replaceState(history.state, "", url);
    translate();
    el("lang").focus();
  }

  function translate() {
    const zh = language === "zh";
    manage.href = galleryManagerURL(language, "skills:ink-slash");
    document.documentElement.lang = zh ? "zh-CN" : "en";
    if (headerLanguage !== language) {
      const header = document.querySelector("[data-site-start]") ?? document.querySelector("header")!;
      header.outerHTML = siteHeader(
        "effects",
        language,
        "lang",
      );
      el("lang").onclick = switchLanguage;
      headerLanguage = language;
    }
    for (const node of document.querySelectorAll<HTMLElement>("[data-t]"))
      node.textContent = node.dataset.t!.split("|")[Number(zh)];
    const back = el("ink-back") as HTMLAnchorElement;
    back.href = galleryReturnURL();
    bindBrowseBack(back, import.meta.env.BASE_URL, language);
    layout.updateGroups(language);
    resources.refresh();
  }

  translate();
  import("./demo")
    .then(async (module) => {
      await module.start();
      mountStudioPanel(el("scene-settings"), document.querySelector("#stage canvas"), { embedded: true });
      translate();
      resources.ready();
      layout.ready();
    })
    .catch((error) => {
      console.error(error);
      const notice = el("error");
      notice.hidden = false;
      notice.dataset.t =
        "Interactive preview unavailable. Open the preview clip in Resources.|当前设备无法启动实时预览，可在资源面板打开演示短片。";
      layout.unavailable();
      translate();
    });
}
