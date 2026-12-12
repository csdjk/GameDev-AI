/** Source documents remain bilingual; display locales are independent. */
export type Language = "en" | "zh";
export type SourceLanguage = Language;

export const localeOptions = [
  { id: "en", nativeName: "English", htmlLang: "en", shortName: "EN" },
  { id: "zh", nativeName: "简体中文", htmlLang: "zh-CN", shortName: "中文" },
  { id: "ja", nativeName: "日本語", htmlLang: "ja", shortName: "日本語" },
  { id: "ko", nativeName: "한국어", htmlLang: "ko", shortName: "한국어" },
  { id: "fr", nativeName: "Français", htmlLang: "fr", shortName: "FR" },
  { id: "de", nativeName: "Deutsch", htmlLang: "de", shortName: "DE" },
  { id: "es", nativeName: "Español", htmlLang: "es", shortName: "ES" },
  { id: "pt-BR", nativeName: "Português (Brasil)", htmlLang: "pt-BR", shortName: "PT-BR" },
  { id: "pl", nativeName: "Polski", htmlLang: "pl", shortName: "PL" },
  { id: "ru", nativeName: "Русский", htmlLang: "ru", shortName: "РУ" },
  { id: "sv", nativeName: "Svenska", htmlLang: "sv", shortName: "SV" },
  { id: "fi", nativeName: "Suomi", htmlLang: "fi", shortName: "FI" },
] as const;
export type Locale = typeof localeOptions[number]["id"];
export type Localized<T = string> = Record<Language, T> & Partial<Record<Locale, T>>;

export function isLocale(value: unknown): value is Locale {
  return localeOptions.some(option => option.id === value);
}
export function normalizeLocale(value: unknown): Locale | undefined {
  if (typeof value !== "string") return;
  const normalized = value.trim().replace(/_/g, "-").toLowerCase();
  const exact = localeOptions.find(option => option.id.toLowerCase() === normalized);
  if (exact) return exact.id;
  const primary = normalized.split("-")[0];
  if (primary === "pt") return "pt-BR";
  return localeOptions.find(option => option.id === primary)?.id;
}
export function sourceLanguage(locale: Locale): Language {
  return locale === "zh" ? "zh" : "en";
}
export function htmlLanguage(locale: Locale): string {
  return localeOptions.find(option => option.id === locale)?.htmlLang ?? "en";
}
export function resolveLocale(query: unknown, stored: unknown, preferred: readonly string[] = []): Locale {
  return normalizeLocale(query) ?? normalizeLocale(stored) ??
    preferred.map(normalizeLocale).find((value): value is Locale => value !== undefined) ?? "en";
}
