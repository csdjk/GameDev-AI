import { listed, redirectUnlisted } from "./visibility";
import { caseURL } from "./study-route";
import { bindCardPreviews } from "./card-preview";
import { siteHeader } from "../ui/navigation";
import unityExamples from "../content/unity-term-examples.json";
import { bindBrowseBack } from "./navigation";
import {
  base,
  repo,
  entries,
  terms,
  categoryName,
  lang,
  t,
  esc,
  imageURL,
  cardClipURL,
  termScore,
  ranked,
} from "./data";
import type { Entry, Term } from "./data";
const app = document.querySelector<HTMLDivElement>("#app")!;
const route = decodeURI(location.pathname)
  .slice(base.length)
  .replace(/^\/+|\/+$/g, "")
  .replace(/(?:^|\/)index\.html$/, "");
const page =
  route === "terms" || route.startsWith("terms/") ? "terms" : "effects";
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";

function footer() {
  return `<footer class="foot"><a href="${base}" class="foot-mark">GameDev–AI</a><span>${t("Open-source game development skills", "开源游戏开发技能库")}</span><a href="${base}admin/?lang=${lang}">${t("Manage effects","管理效果")}</a><a href="${repo}/blob/main/LICENSE">MIT ↗</a></footer>`;
}
const stopCardPreview = bindCardPreviews(app);

function render(body: string) {
  app.innerHTML = siteHeader(page, lang) + `<main class="page" id="main-content" tabindex="-1">${body}</main>` + footer();
  const back = app.querySelector<HTMLAnchorElement>("a.back");
  if (back) bindBrowseBack(back, base, lang, page === "terms");
  document.querySelector("#language")!.addEventListener("click", () => {
    const next = lang === "en" ? "zh" : "en";
    try {
      localStorage.setItem("language", next);
    } catch {}
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(history.state, "", url);
    location.reload();
  });
}
function card(item: Entry, index: number) {
  return `<a class="effect-card" data-case-id="${esc(item.slug)}" data-collection="skills" data-clip="${cardClipURL(item.slug)}" href="${base}${item.slug}/?lang=${lang}">
    <div class="thumb"><img src="${imageURL(item.slug)}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="720" height="405"></div>
    <div class="card-copy"><span class="card-meta">${esc(categoryName(item.category, lang))}</span>
    <div class="card-title"><h3>${esc(item.title[lang])}</h3><span aria-hidden="true">↗</span></div><p>${esc(item.summary[lang])}</p></div></a>`;
}
function termCard(term: Term) {
  const sample = term.demos.find(id=>listed("skills",id));
  return `<a class="term-card" href="${base}terms/${esc(term.slug)}/?lang=${lang}">
    <div class="term-card-head">${sample ? `<img class="term-sample" src="${imageURL(sample)}" width="64" height="64" loading="lazy" decoding="async" alt="">` : ""}
    <div><h3>${esc(term.title[lang])}</h3><span class="term-alt" lang="${lang === "en" ? "zh" : "en"}">${esc(term.title[lang === "en" ? "zh" : "en"])}</span></div><span class="open-term" aria-hidden="true">↗</span></div>
    <p>${esc(term.summary[lang])}</p></a>`;
}
function searchBox(placeholder: string) {
  return `<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" aria-keyshortcuts="/" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
}
function glossary() {
  document.title =
    t("Game development glossary", "游戏开发术语图鉴") + " · GameDev-AI";
  render(`<section class="glossary-list"><div class="glossary-head gd-rim"><div class="text-intro"><h1>${t("Visual glossary", "术语图鉴")} <span class="result-count">${terms.length}</span></h1>
    <p>${t("Describe what you see or feel in a game. Each term has a working demo you can try.", "用画面或手感来找词，打开对应的演示，再把专业术语写进提示词。")}</p></div>
    ${searchBox(t("Search a term or describe what you see", "搜索术语，或描述你看到的现象"))}</div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear search", "清除搜索")}</button></div><div class="term-grid" id="term-grid"></div></section>`);
  const field = document.querySelector<HTMLInputElement>("#search")!;
  field.value = new URL(location.href).searchParams.get("q") || "";
  const clear = app.querySelector<HTMLButtonElement>("#clear-browse")!;
  clear.onclick = () => {
    field.value = "";
    draw();
    field.focus();
  };
  function draw() {
    clear.hidden = !field.value.trim();
    const alphabetical = [...terms].sort((a, b) =>
      a.title[lang].localeCompare(
        b.title[lang],
        lang === "zh" ? "zh-CN" : "en",
      ),
    );
    const items = ranked(alphabetical, (term) => termScore(term, field.value));
    document.querySelector("#search-status")!.textContent = field.value.trim()
      ? t(
          `${items.length} matching ${items.length === 1 ? "term" : "terms"}`,
          `${items.length} 个相关术语`,
        )
      : "";
    document.querySelector("#term-grid")!.innerHTML = items.length
      ? items.map(termCard).join("")
      : `<p class="empty">${t("No matching terms. Try a visual description or an English name.", "没有匹配词条。可以试试描述画面，或输入英文名。")}</p>`;
    const url = new URL(location.href);
    if (field.value.trim()) url.searchParams.set("q", field.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }
  field.addEventListener("input", draw);
  draw();
}
function termPage(term: Term) {
  document.title = term.title[lang] + " · GameDev-AI";
  const originals =
    (unityExamples as Record<string, { name: string; id: string }[]>)[
      term.slug
    ] ?? [];
  const studyLinks = originals.filter(item=>listed("unity",item.id)).map(item => ({href:caseURL("unity",item.id,lang), label:item.name}));
  const linksMarkup = (links: typeof studyLinks) => links.map(link =>
    `<a href="${esc(link.href)}">${esc(link.label)} ↗</a>`).join("");
  const nativeLinks = `<section class="source-study-links" id="related-studies" ${studyLinks.length ? "" : "hidden"}>
    <h2>${t("Related effects","相关效果")}</h2><div>${linksMarkup(studyLinks)}</div></section>`;
  const demos = term.demos.filter(id=>listed("skills",id))
    .map((slug) => entries.find((e) => e.slug === slug))
    .filter((e): e is Entry => Boolean(e));
  render(`<a class="back" href="${base}terms/">← ${t("Glossary", "术语图鉴")}</a>
    <div class="term-overview"><section class="term-heading"><h1>${esc(term.title[lang])}</h1><p lang="${lang === "en" ? "zh-CN" : "en"}" class="alternate">${esc(term.title[lang === "en" ? "zh" : "en"])}</p><p class="term-definition">${esc(term.summary[lang])}</p></section>
    <aside class="try-panel"><h2>${t("Try it", "动手验证")}</h2><p>${esc(term.tryIt[lang])}</p></aside></div>
    ${term.slug === "hit-stop" && listed("skills","ink-slash") ? '<section class="hit-comparison" id="hit-comparison"></section>' : ""}${demos.length ? `<section class="term-demos"><h2>${t("Explore the effect", "打开演示")}</h2><div class="effect-grid">${demos.map(card).join("")}</div></section>` : ""}${nativeLinks}`);
  void import("../urp/catalog").then(({urpEntries}) => {
    const matches = urpEntries.filter(entry => entry.kind === "scene" && listed("urp",entry.id) && entry.terms.includes(term.slug));
    const distinct = new Set<string>();
    for (const entry of matches) {
      if (distinct.has(entry.kernel)) continue;
      distinct.add(entry.kernel);
      studyLinks.push({href:caseURL("urp",entry.id,lang),label:entry.title[lang]});
      if (distinct.size === 6) break;
    }
    const container = document.getElementById("related-studies");
    if (container && distinct.size) {
      container.hidden = false;
      container.querySelector("div")!.innerHTML = linksMarkup(studyLinks);
    }
  }).catch(() => {});
  if (term.slug === "hit-stop" && listed("skills","ink-slash"))
    import("./hit-stop").then(({ mountHitStop }) =>
      mountHitStop(document.querySelector("#hit-comparison")!),
    );
}
if (!route) {
  const {showGallery} = await import("./browse");
  await showGallery(render, searchBox, termCard, stopCardPreview);
} else if (route === "effects") {
  const query = new URLSearchParams(location.search);
  const {urpEntries} = await import("../urp/catalog");
  const entry = urpEntries.find(item => item.id === query.get("case"));
  if (entry) {
    const {renderDetail} = await import("./detail");
    await renderDetail(entry, render);
  } else {
    render(`<div class="text-intro"><h1>${t("Effect not found", "找不到这个效果")}</h1><a class="jump" href="${base}?lang=${lang}#catalog">${t("Browse effects", "返回效果馆")} →</a></div>`);
  }
}
else if (route === "terms") glossary();
else if (
  route.startsWith("terms/") &&
  terms.some((term) => term.slug === route.slice(6))
)
  termPage(terms.find((term) => term.slug === route.slice(6))!);
else {
  const entry = entries.find((e) => e.slug === route);
  if (entry && redirectUnlisted("skills",entry.slug)) {
    // The gallery explains the status of a saved link.
  } else if (entry && entry.slug !== "ink-slash") {
    const detail = await import("./detail");
    await detail.renderDetail(entry, render);
  } else {
    render(
      `<div class="text-intro"><h1>${t("Page not found", "页面不存在")}</h1><a class="jump" href="${base}">${t("Back to effects", "返回效果馆")} →</a></div>`,
    );
  }
}
