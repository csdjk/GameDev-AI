import type { Entry, Values } from "./data";
import { sourceLanguage, translateDocument, type Locale } from "../language";
import { makeRecipePrompt, renderPromptTemplate } from "./effect-brief";

const prompts = import.meta.glob<string>("../../skills/*/prompts/*.md", {
  eager: true, query: "?raw", import: "default",
});
export function skillPromptTemplate(slug: string, lang: Locale) {
  const direct = prompts[`../../skills/${slug}/prompts/${lang}.md`];
  const source = direct || prompts[`../../skills/${slug}/prompts/${sourceLanguage(lang)}.md`]
    || prompts[`../../skills/${slug}/prompts/en.md`] || prompts[`../../skills/${slug}/prompts/zh.md`] || "";
  return direct ? source : translateDocument(source, lang);
}
export function makeEffectPrompt(entry: Entry, values: Values, lang: Locale) {
  if (entry.method && entry.checks) return makeRecipePrompt({ ...entry, method: entry.method, checks: entry.checks }, values, lang);
  const defaults = Object.fromEntries(entry.controls.map(control => [control.key, control.default]));
  return renderPromptTemplate(skillPromptTemplate(entry.slug, lang), { ...defaults, ...values });
}
