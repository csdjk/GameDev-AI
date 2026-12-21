import { changeSiteLanguage, isLocale, localLanguage, type Locale } from "../language";
import { managerLink, renderHeader, type Section } from "./header";
import { motionControl } from "./preferences";
import { isAccountPage } from "../catalog/oauth-return";
import { siteAccount } from "./account";
import "./sponsor";
import "./control-motion";

export const localGalleryEditor = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

export function galleryManagerURL(lang: Locale, focus?: string) {
  return managerLink(import.meta.env.BASE_URL, lang, focus);
}

export function siteHeader(
  section: Section,
  lang: Locale,
  languageID: "language" | "lang" = "language",
) {
  if (import.meta.env.VITE_SUPABASE_URL && isAccountPage(location.pathname)) {
    // Attach after the caller inserts the header, reusing the same menu on redraw.
    queueMicrotask(() => document.querySelector(".gd-header .gd-actions")?.append(siteAccount(lang).element));
  }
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
function setTheme(light: boolean) {
  document.documentElement.dataset.theme = light ? "light" : "dark";
  document.querySelector(".gd-theme")?.setAttribute("aria-pressed", String(light));
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = light ? "#f4f6f8" : "#060709";
}

document.addEventListener("click", event => {
  if (!(event.target instanceof Element && event.target.closest(".gd-theme"))) return;
  setTheme(document.documentElement.dataset.theme !== "light");
  try { localStorage.setItem("gamedev-theme", document.documentElement.dataset.theme!); } catch {}
});
window.addEventListener("storage", event => {
  if (event.key === "gamedev-theme" || event.key === null) setTheme(event.newValue === "light");
});
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    try { setTheme(localStorage.getItem("gamedev-theme") === "light"); } catch {}
  }
});
setTheme(document.documentElement.dataset.theme === "light");
