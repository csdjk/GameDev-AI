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
  categories,
  lang,
  t,
  esc,
  imageURL,
  entryScore,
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
  return `<footer class="foot"><a href="${base}" class="foot-mark">GameDev–AI</a><span>${t("Open-source game development skills", "开源游戏开发技能库")}</span><a href="${repo}/blob/main/LICENSE">MIT ↗</a></footer>`;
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
  return `<a class="effect-card" data-clip="${base}media/${item.slug}.mp4" href="${base}${item.slug}/">
    <div class="thumb"><img src="${imageURL(item.slug)}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="720" height="405"></div>
    <div class="card-copy"><span class="card-meta">${esc(categoryName(item.category, lang))}</span>
    <div class="card-title"><h3>${esc(item.title[lang])}</h3><span aria-hidden="true">↗</span></div><p>${esc(item.summary[lang])}</p></div></a>`;
}
function termCard(term: Term) {
  return `<a class="term-card" href="${base}terms/${esc(term.slug)}/">
    <div class="term-card-head"><img class="term-sample" src="${imageURL(term.demos[0])}" width="64" height="64" loading="lazy" decoding="async" alt="">
    <div><h3>${esc(term.title[lang])}</h3><span class="term-alt" lang="${lang === "en" ? "zh" : "en"}">${esc(term.title[lang === "en" ? "zh" : "en"])}</span></div><span class="open-term" aria-hidden="true">↗</span></div>
    <p>${esc(term.summary[lang])}</p></a>`;
}
function searchBox(placeholder: string) {
  return `<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" aria-keyshortcuts="/" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
}
function library() {
  const feature =
    entries.find((e) => e.slug === "thin-film") ?? entries[0];
  const featuredTerm = lang === "en" ? "Featured demo" : "精选演示";
  document.title =
    t("Game effects & tools", "游戏效果与开发工具") + " · GameDev-AI";
  const foundCategories = Object.keys(categories).filter((c) =>
    entries.some((e) => e.category === c),
  );
  const query = new URL(location.href).searchParams;
  const category = query.get("category") || "";
  let selected = foundCategories.includes(category) ? category : "";
  render(`<section class="hero"><div class="hero-copy"><h1>${t("Game effects<br>and tools", "游戏材质、特效<br>与开发工具")}</h1>
      <p>${t("Explore real-time effects, adjust their parameters, and take the prompt or source into your own game.", "打开实时演示，调整材质和特效，再把当前参数连同提示词或源码带回自己的游戏。")}</p>
      <div class="hero-actions"><a class="jump" href="#catalog">${t("Browse effects", "浏览效果")} <span aria-hidden="true">↓</span></a>
      <a class="hero-secondary" href="${base}terms/">${t("Visual glossary", "术语图鉴")} <span aria-hidden="true">→</span></a></div></div>
      <a class="feature" data-clip="${base}media/${feature.slug}.mp4" href="${base}${feature.slug}/"><img src="${imageURL(feature.slug)}" alt="" fetchpriority="high" width="960" height="540">
      <div class="feature-label"><span>${featuredTerm} · Three.js</span><strong>${esc(feature.title[lang])}</strong></div>
      <span class="feature-open" aria-hidden="true">↗</span></a></section>
      <section class="catalogue" id="catalog"><div class="section-head"><h2>${t("Effect library", "效果库")}</h2></div>
      <div class="browse-tools"><div class="filters" id="filters" role="group" aria-label="${t("Effect category", "效果分类")}">
        ${["", ...foundCategories].map((k) => `<button type="button" data-category="${k}" aria-pressed="${k === selected}">${k ? esc(categoryName(k, lang)) : t("All", "全部")} <span class="filter-count"></span></button>`).join("")}
      </div>${searchBox(t("Search effects or describe a look", "搜索效果，或描述你想要的画面"))}</div>
      <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div>
      <div id="results" class="effect-grid"></div><div id="related"></div></section>`);
  const field = document.querySelector<HTMLInputElement>("#search")!;
  field.value = query.get("q") || "";
  function draw() {
    stopCardPreview();
    const matches = ranked(entries, (entry) => entryScore(entry, field.value));
    const items = selected ? matches.filter((entry) => entry.category === selected) : matches;
    for (const tab of app.querySelectorAll<HTMLButtonElement>("[data-category]")) {
      const key = tab.dataset.category;
      tab.setAttribute("aria-pressed", String(key === selected));
      tab.querySelector(".filter-count")!.textContent = String(
        key ? matches.filter((entry) => entry.category === key).length : matches.length,
      );
    }
    app.querySelector<HTMLButtonElement>("#clear-browse")!.hidden = !selected && !field.value.trim();
    document.querySelector("#results")!.innerHTML = items.length
      ? items.map(card).join("")
      : `<p class="empty">${t("No matching effects. Try a different phrase or category.", "没有匹配的效果，试试其他描述或分类。")}</p>`;
    const related = field.value.trim()
      ? ranked(terms, (term) => termScore(term, field.value))
      : [];
    document.querySelector("#search-status")!.textContent =
      field.value.trim()
        ? t(
            `${items.length} ${items.length === 1 ? "effect" : "effects"} · ${related.length} matching ${related.length === 1 ? "term" : "terms"}`,
            `${items.length} 个效果 · ${related.length} 个相关术语`,
          )
        : selected
          ? t(`${items.length} ${items.length === 1 ? "effect" : "effects"}`, `${items.length} 个效果`)
          : "";
    document.querySelector("#related")!.innerHTML = related.length
      ? `<h2 class="related-title">${t("Matching terms", "相关术语")}</h2><div class="term-grid">${related.map(termCard).join("")}</div>`
      : "";
    const url = new URL(location.href);
    if (selected) url.searchParams.set("category", selected);
    else url.searchParams.delete("category");
    if (field.value.trim()) url.searchParams.set("q", field.value.trim());
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }
  document.querySelectorAll<HTMLButtonElement>("[data-category]").forEach((b) =>
    b.addEventListener("click", () => {
      selected = b.dataset.category || "";
      draw();
    }),
  );
  app.querySelector<HTMLButtonElement>("#clear-browse")!.onclick = () => {
    selected = "";
    field.value = "";
    draw();
    field.focus();
  };
  field.addEventListener("input", draw);
  draw();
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
  const nativeLinks = originals.length
    ? '<section class="source-study-links"><h2>' +
      t("Original Unity studies", "原工程对应实验") +
      "</h2><div>" +
      originals
        .map(
          (s) =>
            '<a href="' +
            base +
            "unity/?lang=" +
            lang +
            "&amp;case=" +
            s.id +
            '">' +
            esc(s.name) +
            " ↗</a>",
        )
        .join("") +
      "</div></section>"
    : "";
  const demos = term.demos
    .map((slug) => entries.find((e) => e.slug === slug))
    .filter((e): e is Entry => Boolean(e));
  render(`<a class="back" href="${base}terms/">← ${t("Glossary", "术语图鉴")}</a>
    <div class="term-overview"><section class="term-heading"><h1>${esc(term.title[lang])}</h1><p lang="${lang === "en" ? "zh-CN" : "en"}" class="alternate">${esc(term.title[lang === "en" ? "zh" : "en"])}</p><p class="term-definition">${esc(term.summary[lang])}</p></section>
    <aside class="try-panel"><h2>${t("Try it", "动手验证")}</h2><p>${esc(term.tryIt[lang])}</p></aside></div>
    ${term.slug === "hit-stop" ? '<section class="hit-comparison" id="hit-comparison"></section>' : ""}<section class="term-demos"><h2>${t("Explore the effect", "打开演示")}</h2><div class="effect-grid">${demos.map(card).join("")}</div></section>${nativeLinks}`);
  if (term.slug === "hit-stop")
    import("./hit-stop").then(({ mountHitStop }) =>
      mountHitStop(document.querySelector("#hit-comparison")!),
    );
}
if (!route) library();
else if (route === "terms") glossary();
else if (
  route.startsWith("terms/") &&
  terms.some((term) => term.slug === route.slice(6))
)
  termPage(terms.find((term) => term.slug === route.slice(6))!);
else {
  const entry = entries.find((e) => e.slug === route);
  if (entry && entry.slug !== "ink-slash") {
    const detail = await import("./detail");
    await detail.renderDetail(entry, render);
  } else {
    render(
      `<div class="text-intro"><h1>${t("Page not found", "页面不存在")}</h1><a class="jump" href="${base}">${t("Back to effects", "返回效果馆")} →</a></div>`,
    );
  }
}
