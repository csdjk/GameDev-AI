import { localeOptions } from "../website/locales/config.ts";
import { motionPreferenceKey, readMotionPause } from "../website/ui/motion-preference.ts";
import { renderHeader } from "../website/ui/header.ts";

const sectionNames = {
  effects: "Effect library", palettes: "Game art palettes", terms: "Game development glossary",
  community: "Community library", contribute: "Contribute a case", admin: "Gallery management",
};

function bootstrapLocale(options) {
  function normalize(value) {
    if (typeof value !== "string") return;
    const normalized = value.trim().replace(/_/g, "-").toLowerCase();
    const exact = options.find(option => option.id.toLowerCase() === normalized);
    if (exact) return exact.id;
    const primary = normalized.split("-")[0];
    return primary === "pt" ? "pt-BR" : options.find(option => option.id === primary)?.id;
  }
  let light = false;
  try { light = localStorage.getItem("gamedev-theme") === "light"; } catch {}
  document.documentElement.dataset.theme = light ? "light" : "dark";
  const query = new URLSearchParams(location.search).get("lang");
  let stored;
  try { stored = localStorage.getItem("language"); } catch {}
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  const locale = normalize(query) ?? normalize(stored) ?? preferred.map(normalize).find(Boolean) ?? "en";
  if (normalize(query)) try { localStorage.setItem("language", locale); } catch {}
  document.documentElement.lang = options.find(option => option.id === locale).htmlLang;
  document.documentElement.dataset.locale = locale;
}

const markupPattern = /<!--site-start-->[\s\S]*?<!--site-start:end-->/;

// Choose the language before the browser can paint a partially parsed document.
// The same resolver is used by the hydrated pages.
export function pageStartHead() {
  return `<meta name="color-scheme" content="dark light"><meta name="theme-color" content="#060709"><style>html{color-scheme:dark;background:#060709}html[data-theme=light]{color-scheme:light;background:#f4f6f8}body{margin:0}html:lang(zh) [data-start-lang=en],html:not(:lang(zh)) [data-start-lang=zh]{display:none}</style><script>(${bootstrapLocale.toString()})(${JSON.stringify(localeOptions)});document.documentElement.dataset.uiMotion=matchMedia("(prefers-reduced-motion: reduce)").matches||(${readMotionPause.toString()})("${motionPreferenceKey}")?"off":"on"</script>`;
}

// Inlined after the navigation. Keep this independent of external modules.
function activateStart(localAdmin) {
  const shell = document.currentScript.previousElementSibling;
  const zh = document.documentElement.lang === "zh-CN";
  shell.querySelector(zh ? "[data-start-lang=en]" : "[data-start-lang=zh]").remove();
  if (localAdmin &&
      !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    shell.querySelector('.gd-links a[href*="/admin/"]')?.remove();
  }
  shell.querySelector(".gd-theme")?.setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "light"));
  const alternate = new URL(location.href);
  const locale = document.documentElement.dataset.locale || (zh ? "zh" : "en");
  const selector = shell.querySelector("[data-site-language]");
  if (selector) {
    selector.value = locale;
    const short = selector.selectedOptions[0]?.dataset.short;
    if (short) selector.closest(".gd-lang").querySelector("span").textContent = short;
    selector.addEventListener("change", event => {
      event.stopPropagation();
      const url = new URL(location.href);
      url.searchParams.set("lang", selector.value);
      try { localStorage.setItem("language", selector.value); } catch {}
      location.assign(url.href);
    });
  }
  shell.querySelectorAll("a[href]").forEach(link => {
    const url = new URL(link.href);
    if (url.origin === location.origin && url.searchParams.has("lang")) {
      url.searchParams.set("lang", locale);
      link.href = url.href;
    }
  });
  const loadingCopy = ({
    en: ["Loading…", "Reload", "The page could not load."],
    zh: ["正在加载…", "重新加载", "页面加载失败。"],
    ja: ["読み込み中…", "再読み込み", "ページを読み込めませんでした。"],
    ko: ["불러오는 중…", "새로고침", "페이지를 불러올 수 없습니다."],
    fr: ["Chargement…", "Recharger", "Impossible de charger la page."],
    de: ["Wird geladen…", "Neu laden", "Die Seite konnte nicht geladen werden."],
    es: ["Cargando…", "Volver a cargar", "No se pudo cargar la página."],
    "pt-BR": ["Carregando…", "Recarregar", "Não foi possível carregar a página."],
    pl: ["Wczytywanie…", "Wczytaj ponownie", "Nie udało się wczytać strony."],
    ru: ["Загрузка…", "Перезагрузить", "Не удалось загрузить страницу."],
    sv: ["Läser in…", "Ladda om", "Sidan kunde inte läsas in."],
    fi: ["Ladataan…", "Lataa uudelleen", "Sivua ei voitu ladata."],
  })[locale];
  const active = shell.querySelector("[aria-current=page]");
  const section = shell.dataset.siteStart;
  const indexPath = value => value.replace(/\/(?:index\.html)?$/, "");
  const sameIndex = active && indexPath(new URL(active.href).pathname) === indexPath(location.pathname);
  if (sameIndex && !(section === "community" && alternate.searchParams.has("case"))) {
    active.href = section === "effects" ? "#catalog" : "#main-content";
  }
  const status = shell.querySelector("[role=status]");
  status.hidden = false;
  status.firstElementChild.textContent = loadingCopy[0];
  const retry = status.querySelector("a");
  retry.textContent = loadingCopy[1];
  retry.href = location.href;
  retry.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    location.reload();
  });
  function failed() {
    if (!shell.isConnected) return;
    status.firstElementChild.textContent = loadingCopy[2];
    status.dataset.failed = "";
    retry.hidden = false;
  }
  // Preserve keyboard position when the route replaces the rendered header.
  const listeners = new AbortController();
  const signal = listeners.signal;
  const navControls = ".gd-header a, .gd-header button:not(.gd-motion), .gd-header select";
  let focusIndex = -1;
  document.addEventListener("focusin", event => {
    if (shell.isConnected) focusIndex = [...shell.querySelectorAll(navControls)].indexOf(event.target);
  }, { signal });
  document.addEventListener("pointerdown", event => {
    if (!event.target.closest?.(navControls)) focusIndex = -1;
  }, { signal });
  const mounted = new MutationObserver(() => {
    if (shell.isConnected) return;
    mounted.disconnect();
    listeners.abort();
    if (focusIndex >= 0 && document.activeElement === document.body) {
      document.querySelectorAll(navControls)[focusIndex]?.focus({ preventScroll: true });
    }
  });
  mounted.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("error", event => {
    if (event.target?.tagName === "SCRIPT" || event instanceof ErrorEvent) failed();
  }, { capture: true, signal });
  window.addEventListener("unhandledrejection", failed, { signal });
  window.addEventListener("vite:preloadError", failed, { signal });
}

export function pageStart(html, base, path, { title, description, dev = false, brandSrc } = {}) {
  const clean = path.replace(/^\/+|\/+$/g, "").replace(/(?:^|\/)index\.html$/, "");
  const part = clean.split("/")[0];
  const section = Object.hasOwn(sectionNames, part) ? part : "effects";
  const header = lang => {
    const zh = lang === "zh";
    const headerHtml = renderHeader(section, lang, {
      base, brandSrc, admin: dev, languageHref: zh ? "?lang=en" : "?lang=zh",
      motionHtml: `<button type="button" class="gd-motion gd-start-motion" disabled aria-hidden="true"><i></i><span>${zh ? "动效" : "Motion"}</span></button>`,
    });
    return headerHtml.replace("<header ", `<header data-start-lang="${lang}" lang="${lang}" `)
      .replace('href="#main-content"', 'href="#page-start-status"');
  };
  const repo = "https://github.com/csdjk/GameDev-AI";
  const links = section === "contribute"
    ? `<a href="${repo}/issues/new?template=submit-case.yml">Suggest a project · 推荐项目</a> · <a href="${repo}/blob/main/CONTRIBUTING.md">Contribution guide · 投稿指南</a>`
    : `<a href="${repo}">Browse the repository · 浏览项目仓库</a>`;
  // Generated detail titles and descriptions have already been escaped by withMetadata.
  const markup = `<!--site-start--><div data-site-start="${section}">
    ${header("en")}${header("zh")}
    <div id="page-start-status" tabindex="-1"><p class="gd-start-status" role="status" hidden><span></span> <a hidden></a></p>
    <noscript><section class="gd-no-script"><h1>${title || (clean ? sectionNames[section] : "AI Game Dev Lab")}</h1>${description ? `<p>${description}</p>` : ""}
    <p>Enable JavaScript for interactive features. 启用 JavaScript 可使用交互功能。</p>${links}</section></noscript></div>
  </div><script>(${activateStart.toString()})(${dev});</script><!--site-start:end-->`;
  return html.replace(markupPattern, () => markup);
}
