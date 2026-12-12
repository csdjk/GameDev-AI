import { localLanguage, localeOptions, normalizeLocale, loadLocale, translate, type Locale } from "../language";
import "./parameter-language.css";

const storageKey = "gamedev.parameterLanguage";
let preference: Locale | undefined;
try { preference = normalizeLocale(localStorage.getItem(storageKey)); }
catch { /* The switch also works without storage. */ }
if (preference) {
  try { await loadLocale(preference); }
  catch { /* Missing language resources use the English fallback. */ }
}

export function parameterLanguage(site?: Locale): Locale {
  return preference ?? site ?? localLanguage();
}

const localizers = new WeakMap<HTMLElement, (locale: Locale) => void>();
/** Keep controls and values intact while refreshing their captions and accessibility text. */
export function parameterLocalizer(node: HTMLElement, update: (locale: Locale) => void) {
  localizers.set(node, update);
  node.dataset.parameterLocalizer = "";
}

/** Label a leaf element without changing its associated input or its current value. */
export function parameterText(node: HTMLElement, en: string, zh: string, lang = parameterLanguage()) {
  node.dataset.parameterEn = en;
  node.dataset.parameterZh = zh;
  node.textContent = translate(en, zh, lang);
}

export function refreshParameterText(lang: Locale, root: ParentNode = document) {
  for (const node of root.querySelectorAll<HTMLElement>("[data-parameter-en]"))
    node.textContent = translate(node.dataset.parameterEn ?? "", node.dataset.parameterZh, lang);
  for (const node of root.querySelectorAll<HTMLElement>("[data-parameter-localizer]"))
    localizers.get(node)?.(lang);
}

export function parameterLanguageSwitch(site: Locale, onChange: (lang: Locale) => void) {
  const select = document.createElement("select");
  select.className = "parameter-language";
  select.id = "parameter-language";
  select.add(new Option(translate("Follow website", "跟随网站", site), "auto"));
  for (const locale of localeOptions) {
    const option = new Option(locale.nativeName, locale.id);
    option.lang = locale.htmlLang;
    select.add(option);
  }
  const caption = translate("Parameter language", "参数语言", site);
  select.title = caption;
  select.setAttribute("aria-label", caption);
  select.value = preference ?? "auto";
  select.dataset.current = parameterLanguage(site);
  let request = 0;
  select.onchange = async () => {
    const current = ++request;
    const chosen = select.value === "auto" ? undefined : normalizeLocale(select.value);
    const next = chosen ?? site;
    try { await loadLocale(next); }
    catch { /* Keep the selected locale usable with English fallback text. */ }
    if (request !== current || !select.isConnected) return;
    preference = chosen;
    select.dataset.current = next;
    try {
      if (chosen) localStorage.setItem(storageKey, chosen);
      else localStorage.removeItem(storageKey);
    } catch { /* Session-only preference. */ }
    refreshParameterText(next);
    onChange(next);
  };
  return select;
}
