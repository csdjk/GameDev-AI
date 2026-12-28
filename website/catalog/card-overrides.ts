import { localized, type Locale } from "../language";
import curation from "./curation-state";
import { categories, effectTagLabels } from "./effect-tags";
import { validCardImage } from "./card-image";
import type { Text } from "./data";
import type { GalleryItem } from "./gallery-items";

export type CardOverride = {
  title?: Text;
  summary?: Text;
  category?: string;
  tags?: string[];
  image?: string;
};
export type CardOverrides = Record<string, CardOverride>;

export function savedCard(key: string): CardOverride | undefined {
  return (curation as { cards?: CardOverrides }).cards?.[key];
}

/** Decorate the localized heading only. Search names and editable titles stay unchanged. */
export function effectHeading(title: string, tags: readonly string[], lang: Locale) {
  if (!tags.includes("post-process")) return title;
  const label = localized(categories["post-process"], lang);
  const suffix = lang === "zh" || lang === "ja" ? "（" + label + "）" : " (" + label + ")";
  return title.endsWith(suffix) ? title : title + suffix;
}

export function cardCoverURL(image: string): string {
  if (!validCardImage(image)) return "";
  return new URL(image, new URL(import.meta.env.BASE_URL, location.origin)).href;
}

export function cardTags(original: string[], category: string, card?: CardOverride): string[] {
  if (!card?.category && !card?.tags) return original;
  const primary = card.category && Object.hasOwn(categories, card.category) ? card.category : category;
  const tags = card.tags ?? original.filter(id => id !== category);
  return [...new Set([primary, ...tags.filter(id => Object.hasOwn(effectTagLabels, id))])];
}

export function applyCardOverride(item: GalleryItem, card: CardOverride | undefined): GalleryItem {
  if (!card) return item;
  const tags = cardTags(item.tags, item.category, card);
  const aliases = { ...item.aliases };
  for (const lang of ["en", "zh"] as const) {
    const removed = new Set(item.tags.filter(id => !tags.includes(id)).map(id => effectTagLabels[id]?.[lang]));
    aliases[lang] = [...new Set([...item.aliases[lang].filter(label => !removed.has(label)), item.title[lang],
      ...tags.map(id => effectTagLabels[id]?.[lang] ?? id)])];
  }
  return { ...item, tags, aliases, category: tags[0], title: card.title ?? item.title,
    summary: card.summary ?? item.summary, image: (card.image && cardCoverURL(card.image)) || item.image };
}
