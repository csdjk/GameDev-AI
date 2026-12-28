import { cases, kindName, localized as caseText, type Entry } from "../community/cases";
import { lang, type Text } from "./data";
import type { GalleryItem } from "./gallery-items";
import { effectURL } from "./visibility";

// Keep free-form submission tags distinct from the gallery's curated tag IDs.
export const communityLabels = new Map<string, string>();
function submissionTag(value: string) {
  const id = "community:" + value;
  communityLabels.set(id, value);
  return id;
}

function text(value: Entry["title"]): Text {
  return { en: caseText(value, "en"), zh: caseText(value, "zh"), [lang]: caseText(value) };
}

export const communityCards: GalleryItem[] = cases.map(entry => {
  const { slug, kind } = entry;
  communityLabels.set(kind, kindName(kind));
  const tags = [kind, ...entry.tags.map(submissionTag), ...entry.engines.map(submissionTag)];
  if (kind === "shader") tags.push("material");
  return {
    id: slug, slug, collection: "community", kind, category: kind,
    title: text(entry.title), summary: text(entry.summary),
    tags: [...new Set(tags)], aliases: { en: [], zh: [] },
    group: "", groupLabel: "", path: "",
    href: effectURL("community:" + slug, lang), image: entry.coverURL ?? "",
    contribution: {
      byline: [entry.author?.name, entry.licenseLabel].filter(Boolean).join(" · "),
      terms: entry.terms,
    },
  };
});
