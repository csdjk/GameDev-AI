import { effectTagIds, effectTagLabels, isDisplayTag, type EffectTagSource } from "./effect-tags";
import { cardTags, type CardOverride } from "./card-overrides";
import { localized, translate, type Locale } from "../language";
import "./detail-tags.css";

export function detailTags(source: EffectTagSource, card?: CardOverride) {
  return cardTags(effectTagIds(source), source.category, card).filter(isDisplayTag);
}

export function showDetailTags(container: HTMLElement, tags: string[], lang: Locale) {
  container.setAttribute("aria-label", translate("Effect tags", "效果标签", lang));
  container.replaceChildren(...tags.map(tag => {
    const link = document.createElement("a");
    const query = new URLSearchParams({ lang, tag });
    link.href = import.meta.env.BASE_URL + "?" + query + "#catalog";
    link.textContent = localized(effectTagLabels[tag], lang);
    return link;
  }));
}
