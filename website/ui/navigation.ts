import { changeSiteLanguage, isLocale, localLanguage, type Locale } from "../language";
import { managerLink, renderHeader, type Section } from "./header";
import { motionControl } from "./preferences";
import "./sponsor";

export const localGalleryEditor = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

export function galleryManagerURL(lang: Locale, focus?: string) {
  return managerLink(import.meta.env.BASE_URL, lang, focus);
}

export function siteHeader(
  section: Section,
  lang: Locale,
  languageID: "language" | "lang" = "language",
) {
  return renderHeader(section, lang, {
    base: import.meta.env.BASE_URL,
    location: new URL(location.href),
    admin: localGalleryEditor,
    languageID,
    motionHtml: motionControl(lang),
  });
}

// Delegation survives route-level header replacement and supports native keyboard selection.
document.addEventListener("change", event => {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement) || !select.hasAttribute("data-site-language")) return;
  if (!isLocale(select.value) || !changeSiteLanguage(select.value)) select.value = localLanguage();
});
