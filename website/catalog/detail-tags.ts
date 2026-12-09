import { effectTagIds, effectTagLabels, type EffectTagSource } from "./effect-tags";
import { cardTags, type CardOverride } from "./card-overrides";
import type { Language } from "../language";
import "./detail-tags.css";

export function showDetailTags(container: HTMLElement, source: EffectTagSource, lang: Language, card?: CardOverride) {
  container.setAttribute("aria-label", lang === "zh" ? "效果标签" : "Effect tags");
  container.replaceChildren(...cardTags(effectTagIds(source), source.category, card).map(tag => {
    const link = document.createElement("a");
    const query = new URLSearchParams({ lang, tag });
    link.href = import.meta.env.BASE_URL + "?" + query + "#catalog";
    link.textContent = effectTagLabels[tag][lang];
    return link;
  }));
}
