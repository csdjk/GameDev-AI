import { localLanguage } from "./language";
import { bindInkResources } from "./ink-resources";
import { bindBrowseBack } from "./catalog/navigation";

const el = (id: string) => document.getElementById(id)!;
let language = localLanguage();
const resources = bindInkResources();
function translate() {
  const zh = language === "zh";
  document.documentElement.lang = zh ? "zh-CN" : "en";
  el("lang").textContent = zh ? "English" : "中文";
  for (const node of document.querySelectorAll<HTMLElement>("[data-t]"))
    node.textContent = node.dataset.t!.split("|")[Number(zh)];
  bindBrowseBack(el("ink-back") as HTMLAnchorElement, import.meta.env.BASE_URL, language);
  resources.refresh();
}
el("lang").onclick = () => {
  language = language === "zh" ? "en" : "zh";
  try { localStorage.setItem("language", language); } catch { /* Session-only preference. */ }
  const url = new URL(location.href);
  url.searchParams.set("lang", language);
  history.replaceState(history.state, "", url);
  translate();
};
translate();
import("./demo")
  .then(async (module) => {
    await module.start();
    translate();
    resources.ready();
  })
  .catch((error) => {
    console.error(error);
    const notice = el("error");
    notice.hidden = false;
    notice.dataset.t = "Preview unavailable. Watch the clip below or copy the prompt.|当前设备无法启动实时预览，可在下方观看短片或复制提示词。";
    translate();
  });
