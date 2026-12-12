import type { Collection } from "../catalog/gallery-items";
import { effectSkillPackages, hasEffectPrompt } from "../catalog/effect-delivery";
import { translate, type Locale } from "../language";
import { setIconAction } from "./action-icons";
import { clearCopyFeedback } from "./feedback";
import "./effect-actions.css";

export function showEffectActions(host: HTMLElement, collection: Collection, id: string, lang: Locale) {
  const copy = host.querySelector<HTMLButtonElement>("button")!;
  clearCopyFeedback(copy);
  copy.classList.add("prompt-copy-action");
  setIconAction(copy, "copy", translate("Copy prompt", "复制提示词", lang));
  copy.hidden = !hasEffectPrompt(collection, id, lang);
  const packages = effectSkillPackages(collection, id);
  const links = packages.map(slug => {
    const link = document.createElement("a");
    const label = translate("Download Skill", "下载 Skill", lang);
    link.className = "package-download";
    link.download = slug + ".zip";
    link.href = import.meta.env.BASE_URL + encodeURIComponent(slug) + ".zip";
    link.textContent = packages.length > 1 ? label + " · " + slug : label;
    link.title = link.textContent + " (" + link.download + ")";
    return link;
  });
  // Ink localizes its actions after the replay controls have mounted.
  const replay = host.querySelector<HTMLButtonElement>(".replay-quick");
  host.replaceChildren(copy, ...(replay ? [replay] : []), ...links);
  host.hidden = copy.hidden && !links.length;
}
