import { translate, localeOptions, type Locale } from "../language.ts";

type NavSection = "effects" | "library" | "palettes" | "games" | "terms" | "contribute" | "admin";
export type Section = NavSection | "community";

const symbols = {
  effects:
    '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  library:
    '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10m-4.5-17.5 9 5"/>',
  palettes:
    '<path d="M3 5a2 2 0 0 1 2-2h4v15a3 3 0 0 1-6 0zM9 9l5-5 4 4-9.5 11.5M6 21h15v-6h-8"/><circle cx="6" cy="18" r=".6"/>',
  games:
    '<path d="M8 5h8c3 0 4.3 2.5 5 6l1 5a2.6 2.6 0 0 1-4.4 2.4L15 16H9l-2.6 2.4A2.6 2.6 0 0 1 2 16l1-5c.7-3.5 2-6 5-6ZM6 11h4m-2-2v4"/><circle cx="15" cy="12" r=".6"/><circle cx="17.5" cy="9.5" r=".6"/>',
  terms:
    '<path d="M3 4.7c3.2-.8 6.1-.3 9 1.3 2.9-1.6 5.8-2.1 9-1.3v14c-3.2-.7-6.2-.1-9 1.4-2.8-1.5-5.8-2.1-9-1.4zM12 6v14"/>',
  contribute:
    '<path d="M12 16V3m-4.5 4.5L12 3l4.5 4.5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  admin:
    '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.3" fill="currentColor"/><circle cx="15" cy="17" r="2.3" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/>',
  moon: '<path d="M20.6 14.1A9 9 0 1 1 9.9 3.4 7.5 7.5 0 0 0 20.6 14.1Z"/>',
  language:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/>',
  x: '<path fill="currentColor" stroke="none" d="M18.9 2h3.4l-7.4 8.5L23.6 22h-6.8l-5.3-7-6.1 7H2l7.9-9L1.5 2h7l4.8 6.4L18.9 2ZM17.9 20h1.9L7.5 4H5.4l12.5 16Z"/>',
  zhihu: '<path d="m5.8 3-2.9 5M4.7 5.2h7.4M8 5.4c0 7.4-.6 12.2-5.8 15M2.7 11.1h9.7M7.5 14.5l4.9 5.1M14.6 5.5h6.8v12.7h-3.7l-3.1 2.1z" stroke-width="1.85"/>',
  sponsor: '<path d="M20.2 4.9a5.1 5.1 0 0 0-7.2 0l-1 1-1-1a5.1 5.1 0 0 0-7.2 7.2L12 20.4l8.2-8.3a5.1 5.1 0 0 0 0-7.2Z"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.75-.24.75-.53v-2.07c-3.06.66-3.7-1.3-3.7-1.3-.5-1.28-1.22-1.62-1.22-1.62-1-.68.08-.67.08-.67 1.1.08 1.68 1.14 1.68 1.14.98 1.68 2.57 1.19 3.2.91.1-.71.38-1.2.69-1.48-2.45-.28-5.02-1.22-5.02-5.45 0-1.2.43-2.19 1.14-2.96-.11-.28-.5-1.4.11-2.92 0 0 .94-.3 3.05 1.14a10.6 10.6 0 0 1 5.55 0c2.11-1.44 3.04-1.14 3.04-1.14.61 1.53.23 2.65.12 2.92.7.77 1.14 1.76 1.14 2.96 0 4.24-2.58 5.16-5.04 5.44.4.35.75 1.02.75 2.05V22c0 .3.2.64.76.53A11.1 11.1 0 0 0 12 .9Z"/>',
};

function icon(name: keyof typeof symbols) {
  return `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
}

export function managerLink(base: string, lang: Locale, focus?: string) {
  const query = new URLSearchParams({lang});
  if (focus) query.set("focus", focus);
  return base + "admin/?" + query;
}

interface HeaderOptions {
  base: string;
  location?: URL;
  admin: boolean;
  languageID?: "language" | "lang";
  languageHref?: "?lang=en" | "?lang=zh";
  motionHtml: string;
  brandSrc?: string;
}

export function renderHeader(
  section: Section,
  lang: Locale,
  { base, location: here, admin, languageID = "language", languageHref, motionHtml, brandSrc = base + "brand/logo.webp?v=13ee1654065a" }: HeaderOptions,
) {
  const escape = (value: string) => value.replace(/[&<>\"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
  const t = (en: string, zh: string) => escape(translate(en, zh, lang));
  const route = here?.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/\/$/, "");
  const query = `?lang=${lang}`;
  const activeSection = section === "community" ? "effects" : section;
  const destinations: [NavSection, string, string][] = [
    ["effects", base + query + "#catalog", t("Effects", "效果馆")],
    ["library", base + "library/" + query, t("Models", "模型库")],
    ["palettes", base + "palettes/" + query, t("Palettes", "风格配色")],
    ["games", base + "games/" + query, t("Mini games", "小游戏")],
    ["terms", base + "terms/" + query, t("Glossary", "术语图鉴")],
    ["contribute", base + "contribute/" + query, t("Contribute", "投稿")],
  ];
  if (admin) {
    const id = here?.searchParams.get("case");
    let focus: string | undefined;
    if (section === "effects" && id) focus = (here?.searchParams.get("collection") === "urp" ? "urp:" : "unity:") + id;
    else if (section === "effects" && route && !route.includes("/") && !["effects","unity"].includes(route)) focus = "skills:" + route;
    destinations.push(["admin", managerLink(base, lang, focus), t("Manage", "管理")]);
  }
  const currentLocale = localeOptions.find(option => option.id === lang)!;
  const languageLabel = t("Language", "语言");
  const languageControl = `<label class="gd-lang gd-language-control" title="${languageLabel}">
    ${icon("language")}<span aria-hidden="true">${currentLocale.shortName}</span>
    <select id="${languageID}" data-site-language aria-label="${languageLabel}">
      ${localeOptions.map(option => `<option value="${option.id}" data-short="${option.shortName}" lang="${option.htmlLang}"${option.id === lang ? " selected" : ""}>${escape(option.nativeName)}</option>`).join("")}
    </select></label>`;
  const themeLabel = t("Light theme", "浅色主题");
  const light = typeof document !== "undefined" && document.documentElement.dataset.theme === "light";
  const repoLabel = t("View project on GitHub", "在 GitHub 查看项目");
  const xLabel = t("Author on X", "作者的 X 主页");
  const zhihuLabel = t("Author on Zhihu", "作者的知乎主页");
  const sponsorLabel = t("Support via WeChat Pay", "微信赞助");
  const links = destinations
    .map(([id, href, label]) => {
      const current = activeSection === id;
      const onIndex = route === (id === "effects" ? "" : id);
      // A fragment tracks live filter changes made with replaceState, even in a new tab.
      const destination = current && onIndex ? (id === "effects" ? "#catalog" : "#main-content") : href;
      return `<a href="${destination}"${current ? ' aria-current="page"' : ""}>${icon(id)}<span>${label}</span>${current ? '<i class="gd-nav-marker" aria-hidden="true"></i>' : ""}</a>`;
    })
    .join("");
  return `<header class="gd-header">
    <a class="gd-skip" href="#main-content">${t("Skip to content", "跳到主要内容")}</a>
    <div class="gd-bar">
      <a class="gd-brand" href="${base + query}" aria-label="GameDev-AI"><img class="gd-mark" src="${brandSrc}" width="40" height="40" alt=""><span>GameDev<span class="gd-brand-end">-AI</span></span></a>
      <nav class="gd-links" aria-label="${t("Main navigation", "主导航")}">${links}</nav>
      <div class="gd-actions">
        ${motionHtml}
        <button type="button" class="gd-theme" aria-pressed="${light}" aria-label="${themeLabel}" title="${themeLabel}">${icon("sun")}${icon("moon")}</button>
        ${languageControl}
        <a class="gd-github" href="https://github.com/csdjk/GameDev-AI" title="${repoLabel}" aria-label="${repoLabel}">${icon("github")}</a>
        <a class="gd-x" href="https://x.com/lichanglong6" target="_blank" rel="noopener noreferrer" title="${xLabel}" aria-label="${xLabel}">${icon("x")}</a>
        <a class="gd-zhihu" href="https://www.zhihu.com/people/zhihulzzz" target="_blank" rel="noopener noreferrer" title="${zhihuLabel}" aria-label="${zhihuLabel}">${icon("zhihu")}</a>
        <a class="gd-sponsor" href="${base}sponsor/wechat-pay.jpg" data-lang="${lang}" target="_blank" rel="noopener" title="${sponsorLabel}" aria-label="${sponsorLabel}" aria-haspopup="dialog">${icon("sponsor")}</a>
      </div>
    </div>
  </header>`;
}
