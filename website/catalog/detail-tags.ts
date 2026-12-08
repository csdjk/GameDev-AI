import { effectTagIds, effectTagLabels, type EffectTagSource } from "./effect-tags";
import type { Language } from "../language";
import "./detail-tags.css";

export function showDetailTags(container: HTMLElement, source: EffectTagSource, lang: Language) {
  container.setAttribute("aria-label", lang === "zh" ? "效果标签" : "Effect tags");
  container.replaceChildren(...effectTagIds(source).map(tag => {
    const link = document.createElement("a");
    const query = new URLSearchParams({ lang, tag });
    link.href = import.meta.env.BASE_URL + "?" + query + "#catalog";
    link.textContent = effectTagLabels[tag][lang];
    return link;
  }));
}
