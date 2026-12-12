import { createTranslator, interpolate, translateMarkdown, type Dictionary, type Translator } from "./locales/translation.ts";
import { htmlLanguage, isLocale, localeOptions, normalizeLocale, resolveLocale, sourceLanguage, type Language, type Locale } from "./locales/config.ts";
export { htmlLanguage, isLocale, localeOptions, normalizeLocale, resolveLocale, sourceLanguage };
export type { Language, Locale, Localized, SourceLanguage } from "./locales/config.ts";

let selected: Locale | undefined, selectedSearch: string | undefined;
/** URL > saved choice > supported browser languages > English. */
export function localLanguage(): Locale {
  if (typeof location === "undefined") return "en";
  if (selected && selectedSearch === location.search) return selected;
  const query = new URLSearchParams(location.search).get("lang");
  let stored: string | null = null;
  try { stored = localStorage.getItem("language"); } catch { /* Private browsing. */ }
  const preferred = typeof navigator === "undefined" ? [] : navigator.languages?.length ? [...navigator.languages] : [navigator.language];
  selected = resolveLocale(query, stored, preferred);
  selectedSearch = location.search;
  if (normalizeLocale(query)) {
    try { localStorage.setItem("language", selected); } catch { /* Session-only choice. */ }
  }
  return selected;
}

const loaders: Record<string, () => Promise<Dictionary>> = typeof window === "undefined" ? {} : import.meta.glob<Dictionary>("./locales/messages/*.json", { import: "default" });
const translators = new Map<Locale, Translator>();
const pending = new Map<Locale, Promise<void>>();

/** Language packs are build artifacts. No translation service is called by visitors. */
export async function loadLocale(locale: Locale): Promise<void> {
  if (locale === "en" || locale === "zh" || translators.has(locale)) return;
  const existing = pending.get(locale);
  if (existing) return existing;
  const loader = loaders["./locales/messages/" + locale + ".json"];
  if (!loader) return;
  const request = (async () => {
    try {
      const content = await loader();
      translators.set(locale, createTranslator(content));
    } catch {
      // Keep every page usable in English if an offline/stale deployment misses a pack.
    } finally { pending.delete(locale); }
  })();
  pending.set(locale, request);
  return request;
}
export function translate(en: string, zh?: string, locale: Locale = localLanguage()): string {
  if (locale === "zh") return zh ?? en;
  if (locale === "en" || !en) return en;
  return translators.get(locale)?.(en) ?? en;
}
/** Named placeholders remain data; translation happens before inserting values. */
export function message(en: string, values: Record<string, string | number>, zh?: string, locale: Locale = localLanguage()): string {
  return interpolate(translate(en, zh, locale), values);
}
export function translateContent<T>(value: T, locale: Locale = localLanguage()): T {
  if (typeof value === "string") return translate(value, undefined, locale) as T;
  if (Array.isArray(value)) return value.map(item => translateContent(item, locale)) as T;
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, translateContent(item, locale)]),
  ) as T;
  return value;
}
/** Read existing bilingual source data without requiring twelve copies of each schema. */
export function localized<T>(value: Partial<Record<Locale, T>>, locale: Locale = localLanguage()): T {
  const direct = value[locale];
  if (direct !== undefined && direct !== null && direct !== "") return direct;
  const source = value.en ?? value.zh;
  return source === undefined ? "" as T : translateContent(source, locale);
}
/** Translate prose only; source code fences and their contents stay byte-for-byte intact. */
export function translateDocument(source: string, locale: Locale = localLanguage()): string {
  if (locale === "en" || locale === "zh") return source;
  return translateMarkdown(source, value => translate(value, undefined, locale));
}

export type LanguageChange = { locale: Locale; url: URL };
declare global {
  interface DocumentEventMap { beforelanguagechange: CustomEvent<LanguageChange>; }
}
/** Pages can add their current preview state or save a draft before navigation. */
export function changeSiteLanguage(locale: Locale): boolean {
  if (locale === localLanguage()) return false;
  const detail: LanguageChange = { locale, url: new URL(location.href) };
  const event = new CustomEvent<LanguageChange>("beforelanguagechange", { detail, cancelable: true, bubbles: true });
  document.dispatchEvent(event);
  if (event.defaultPrevented) return false;
  detail.url.searchParams.set("lang", locale);
  try { localStorage.setItem("language", locale); } catch { /* Session-only choice. */ }
  location.assign(detail.url.href);
  return true;
}

const initialLocale = localLanguage();
await loadLocale(initialLocale);
if (typeof document !== "undefined") {
  document.documentElement.lang = htmlLanguage(initialLocale);
  document.documentElement.dataset.locale = initialLocale;
}
