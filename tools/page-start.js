import { localLanguage } from "../website/language.ts";
import { motionPreferenceKey, readMotionPause } from "../website/ui/motion-preference.ts";
import { renderHeader } from "../website/ui/header.ts";

const sectionNames = {
  effects: "Effect library", terms: "Game development glossary",
  community: "Community library", contribute: "Contribute a case", admin: "Gallery management",
};

const markupPattern = /<!--site-start-->[\s\S]*?<!--site-start:end-->/;

// Choose the language before the browser can paint a partially parsed document.
// The same resolver is used by the hydrated pages.
export function pageStartHead() {
  return `<meta name="color-scheme" content="dark light"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#f6f6f8" media="(prefers-color-scheme: light)"><style>html{color-scheme:dark;background:#000}@media(prefers-color-scheme:light){html{color-scheme:light;background:#f6f6f8}}body{margin:0}html:lang(zh) [data-start-lang=en],html:not(:lang(zh)) [data-start-lang=zh]{display:none}</style><script>document.documentElement.lang=(${localLanguage.toString()})()==="zh"?"zh-CN":"en";document.documentElement.dataset.uiMotion=matchMedia("(prefers-reduced-motion: reduce)").matches||(${readMotionPause.toString()})("${motionPreferenceKey}")?"off":"on"</script>`;
}

// Inlined after the navigation. Keep this independent of external modules.
function activateStart(localAdmin) {
  const shell = document.currentScript.previousElementSibling;
  const zh = document.documentElement.lang === "zh-CN";
  shell.querySelector(zh ? "[data-start-lang=en]" : "[data-start-lang=zh]").remove();
  if (localAdmin && shell.dataset.siteStart !== "admin" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    shell.querySelector('.gd-links a[href*="/admin/"]')?.remove();
  }
  const alternate = new URL(location.href);
  alternate.searchParams.set("lang", zh ? "en" : "zh");
  shell.querySelector(".gd-lang").href = alternate.href;
  const active = shell.querySelector("[aria-current=page]");
  const section = shell.dataset.siteStart;
  const indexPath = value => value.replace(/\/(?:index\.html)?$/, "");
  const sameIndex = indexPath(new URL(active.href).pathname) === indexPath(location.pathname);
  if (sameIndex && !(section === "community" && alternate.searchParams.has("case"))) {
    active.href = section === "effects" ? "#catalog" : "#main-content";
  }
  const status = shell.querySelector("[role=status]");
  status.hidden = false;
  status.firstElementChild.textContent = zh ? "正在加载…" : "Loading…";
  const retry = status.querySelector("a");
  retry.textContent = zh ? "重新加载" : "Reload";
  retry.href = location.href;
  retry.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    location.reload();
  });
  function failed() {
    if (!shell.isConnected) return;
    status.firstElementChild.textContent = zh ? "页面加载失败。" : "The page could not load.";
    status.dataset.failed = "";
    retry.hidden = false;
  }
  // Preserve keyboard position when the route replaces the rendered header.
  const listeners = new AbortController();
  const signal = listeners.signal;
  const navControls = ".gd-header a, .gd-header button:not(.gd-motion)";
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
    <noscript><section class="gd-no-script"><h1>${title || sectionNames[section]}</h1>${description ? `<p>${description}</p>` : ""}
    <p>Enable JavaScript for interactive features. 启用 JavaScript 可使用交互功能。</p>${links}</section></noscript></div>
  </div><script>(${activateStart.toString()})(${dev});</script><!--site-start:end-->`;
  return html.replace(markupPattern, () => markup);
}
