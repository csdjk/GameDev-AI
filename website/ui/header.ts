import type { Language } from "../language";

export type Section = "effects" | "terms" | "community" | "contribute" | "admin";

const symbols = {
  effects:
    '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  terms:
    '<path d="M3 4.7c3.2-.8 6.1-.3 9 1.3 2.9-1.6 5.8-2.1 9-1.3v14c-3.2-.7-6.2-.1-9 1.4-2.8-1.5-5.8-2.1-9-1.4zM12 6v14"/>',
  community:
    '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 19v-1.5a6.2 6.2 0 0 1 12.4 0V19M15.7 5.1a3.1 3.1 0 0 1 0 6M17 13a5.6 5.6 0 0 1 4.2 5.5"/>',
  contribute:
    '<path d="M12 16V3m-4.5 4.5L12 3l4.5 4.5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  admin:
    '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.3" fill="currentColor"/><circle cx="15" cy="17" r="2.3" fill="currentColor"/>',
  language:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/>',
  github:
    '<path fill="currentColor" stroke="none" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.75-.24.75-.53v-2.07c-3.06.66-3.7-1.3-3.7-1.3-.5-1.28-1.22-1.62-1.22-1.62-1-.68.08-.67.08-.67 1.1.08 1.68 1.14 1.68 1.14.98 1.68 2.57 1.19 3.2.91.1-.71.38-1.2.69-1.48-2.45-.28-5.02-1.22-5.02-5.45 0-1.2.43-2.19 1.14-2.96-.11-.28-.5-1.4.11-2.92 0 0 .94-.3 3.05 1.14a10.6 10.6 0 0 1 5.55 0c2.11-1.44 3.04-1.14 3.04-1.14.61 1.53.23 2.65.12 2.92.7.77 1.14 1.76 1.14 2.96 0 4.24-2.58 5.16-5.04 5.44.4.35.75 1.02.75 2.05V22c0 .3.2.64.76.53A11.1 11.1 0 0 0 12 .9Z"/>',
};

function icon(name: keyof typeof symbols) {
  return `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
}

export function managerLink(base: string, lang: Language, focus?: string) {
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
  lang: Language,
  { base, location: here, admin, languageID = "language", languageHref, motionHtml, brandSrc = base + "brand.svg" }: HeaderOptions,
) {
  const zh = lang === "zh";
  const route = here?.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/\/$/, "");
  const query = `?lang=${lang}`;
  const destinations: [Section, string, string][] = [
    ["effects", base + query + "#catalog", zh ? "效果馆" : "Effects"],
    ["terms", base + "terms/" + query, zh ? "术语图鉴" : "Glossary"],
    ["community", base + "community/" + query, zh ? "社区案例" : "Community"],
    ["contribute", base + "contribute/" + query, zh ? "投稿" : "Contribute"],
  ];
  if (admin || section === "admin") {
    const id = here?.searchParams.get("case");
    let focus: string | undefined;
    if (section === "effects" && id) focus = (here?.searchParams.get("collection") === "urp" ? "urp:" : "unity:") + id;
    else if (section === "effects" && route && !route.includes("/") && !["effects","unity"].includes(route)) focus = "skills:" + route;
    destinations.push(["admin", managerLink(base, lang, focus), zh ? "管理" : "Manage"]);
  }
  const languageLabel = zh ? "Switch to English" : "切换到中文";
  const languageContent = icon("language") + "<span>" + (zh ? "EN" : "中文") + "</span>";
  const languageAttrs = `class="gd-lang" title="${languageLabel}" aria-label="${languageLabel}"`;
  const languageControl = languageHref
    ? `<a ${languageAttrs} href="${languageHref}">${languageContent}</a>`
    : `<button ${languageAttrs} id="${languageID}" type="button">${languageContent}</button>`;
  const repoLabel = zh ? "在 GitHub 查看项目" : "View project on GitHub";
  const links = destinations
    .map(([id, href, label]) => {
      const current = section === id;
      const onIndex = route === (id === "effects" ? "" : id) && !(id === "community" && here?.searchParams.get("case"));
      // A fragment tracks live filter changes made with replaceState, even in a new tab.
      const destination = current && onIndex ? (id === "effects" ? "#catalog" : "#main-content") : href;
      return `<a href="${destination}"${current ? ' aria-current="page"' : ""}>${icon(id)}<span>${label}</span>${current ? '<i class="gd-nav-marker" aria-hidden="true"></i>' : ""}</a>`;
    })
    .join("");
  return `<header class="gd-header">
    <a class="gd-skip" href="#main-content">${zh ? "跳到主要内容" : "Skip to content"}</a>
    <div class="gd-bar">
      <a class="gd-brand" href="${base + query}" aria-label="GameDev-AI"><img class="gd-mark" src="${brandSrc}" width="32" height="32" alt=""><span>GameDev<span class="gd-brand-end">-AI</span></span></a>
      <nav class="gd-links" aria-label="${zh ? "主导航" : "Main navigation"}">${links}</nav>
      <div class="gd-actions">
        ${motionHtml}
        ${languageControl}
        <a class="gd-github" href="https://github.com/csdjk/GameDev-AI" title="${repoLabel}" aria-label="${repoLabel}">${icon("github")}</a>
      </div>
    </div>
  </header>`;
}
