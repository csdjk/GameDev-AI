import { base, esc, terms, type Term } from "./data";
import { localized, translate, type Locale } from "../language";
import unityExamples from "../content/unity-term-examples.json";
import "../ui/related-terms.css";

const book = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2.5-1.7-5.5-2-9-1v14c3.5-1 6.5-.7 9 1 2.5-1.7 5.5-2 9-1V5c-3.5-1-6.5-.7-9 1v14"/></svg>';
const arrow = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5 11 5M5 5h6v6"/></svg>';

export function relatedTermStrip(items: readonly Term[], lang: Locale, kind: "effect" | "term" = "effect") {
  const unique = [...new Map(items.map(term => [term.slug, term])).values()];
  if (!unique.length) return "";
  const label = kind === "term"
    ? translate("Compare terms", "对照理解", lang)
    : translate("Related terms", "关联术语", lang);
  const cls = kind === "term" ? "source-study-links" : "term-links";
  return '<section class="' + cls + ' related-term-strip" aria-label="' + esc(label) + '">' +
    '<span class="related-term-label">' + book + '<span>' + esc(label) + '</span></span>' +
    '<nav class="related-term-items" aria-label="' + esc(label) + '">' +
    unique.map(term => {
      const name = localized(term.title, lang);
      return '<a class="related-term-chip" href="' + esc(base + "terms/" + term.slug + "/?lang=" + lang) +
        '"><span>' + esc(name) + '</span>' + arrow + '</a>';
    }).join("") + '</nav></section>';
}

const studies: Record<string, { id: string }[]> = unityExamples;

/** Only include curated associations; never infer an unrelated term from a source file name. */
export function relatedEffectTerms(collection: "unity" | "skills", id: string) {
  const key = collection + ":" + id;
  return terms.filter(term => term.examples?.includes(key) ||
    (collection === "unity" ? studies[term.slug]?.some(item => item.id === id) : term.demos.includes(id)));
}
