import articles from "../content/native-explanations.json";
import { localized, sourceLanguage, type Language, type Locale } from "../language";
import type { LearningCopy } from "../ui/learning-note";

type NativeArticle = LearningCopy & {
  what: string;
  tryIt: string;
  controls: { key: string; label: string }[];
};
const bySlug: Record<string, Record<Language, NativeArticle>> = articles;

export function nativeExplanation(slug: string, lang: Locale) {
  const article = bySlug[slug];
  const source = article[sourceLanguage(lang)];
  const translated = localized(article, lang);
  return { ...translated, controls: translated.controls.map((control, index) =>
    ({ ...control, key: source.controls[index].key })) };
}
