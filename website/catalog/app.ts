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

function header() {
  return `<header class="mast"><div class="mast-inner">
    <a class="wordmark" href="${base}" aria-label="GameDev-AI"><i class="brand-mark" aria-hidden="true"></i>GameDev<span>–</span>AI</a>
    <nav aria-label="${t("Main navigation", "主导航")}">
      <a href="${base}#catalog" ${page === "effects" ? 'aria-current="page"' : ""}>${t("Effects", "效果馆")}</a>
      <a href="${base}terms/" ${page === "terms" ? 'aria-current="page"' : ""}>${t("Glossary", "术语图鉴")}</a>
      <a href="${base}unity/?lang=${lang}">${t("Unity studies", "Unity 实验")}</a>
    </nav><div class="mast-actions"><button class="lang-switch" id="language" type="button">${t("中文", "EN")}</button>
    <a class="repo" href="${repo}">GitHub <span aria-hidden="true">↗</span></a></div>
  </div></header>`;
}
function footer() {
  return `<footer class="foot"><a href="${base}" class="foot-mark">GameDev–AI</a><span>${t("Open-source game development skills", "开源游戏开发技能库")}</span><a href="${repo}/blob/main/LICENSE">MIT ↗</a></footer>`;
}
function render(body: string) {
  app.innerHTML = header() + `<main class="page">${body}</main>` + footer();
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
function card(item: Entry) {
  const img = imageURL(item.slug);
  return `<a class="effect-card" href="${base}${item.slug}/"><div class="thumb"><img src="${img}" alt="" loading="lazy" decoding="async" width="720" height="450"><span class="open-arrow" aria-hidden="true">↗</span></div>
    <div class="card-meta">${esc(categoryName(item.category, lang))}</div><h3>${esc(item.title[lang])}</h3><p>${esc(item.summary[lang])}</p></a>`;
}
function termCard(term: Term) {
  return `<a class="term-card" href="${base}terms/${esc(term.slug)}/"><div><h3>${esc(term.title[lang])}</h3><span class="term-alt" lang="${lang === "en" ? "zh" : "en"}">${esc(term.title[lang === "en" ? "zh" : "en"])}</span></div><span class="open-term" aria-hidden="true">↗</span><p>${esc(term.summary[lang])}</p></a>`;
}
function searchBox(placeholder: string) {
  return `<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
}
function library() {
  const feature =
    entries.find((e) => e.slug === "noise-dissolve") ?? entries[0];
  const featuredTerm = lang === "en" ? "Featured demo" : "精选演示";
  document.title =
    t("Game effects & tools", "游戏效果与开发工具") + " · GameDev-AI";
  const foundCategories = Object.keys(categories).filter((c) =>
    entries.some((e) => e.category === c),
  );
  const query = new URL(location.href).searchParams;
  const category = query.get("category") || "";
  let selected = foundCategories.includes(category) ? category : "";
  render(`<section class="hero"><div class="hero-copy"><h1>${t("Game effects<br>&amp; tools.", "游戏效果<br>与开发工具")}</h1>
      <p>${t("Try a real-time demo, tune it to your game, then take the prompt or the source.", "实时试玩材质、特效和开发工具。把效果调到满意，再带走提示词和源码。")}</p>
      <a class="jump" href="#catalog">${t("Browse the collection", "浏览效果库")} <span aria-hidden="true">↓</span></a></div>
      <a class="feature" href="${base}${feature.slug}/"><img src="${imageURL(feature.slug)}" alt="${esc(feature.title[lang])}" fetchpriority="high" width="960" height="600">
      <div class="feature-shade"></div><div class="feature-label"><span>${featuredTerm}</span><strong>${esc(feature.title[lang])}</strong></div><span class="feature-open" aria-hidden="true">↗</span></a></section>
      <section class="catalogue" id="catalog"><div class="section-head"><h2>${t("Effect library", "效果库")}</h2>
      ${searchBox(t("Search an effect, phrase or term", "搜索效果、口语描述或术语"))}</div>
      <div class="filters" id="filters"><button type="button" data-category="" aria-pressed="${!selected}">${t("All effects", "全部效果")}</button>
      ${foundCategories.map((k) => `<button type="button" data-category="${k}" aria-pressed="${k === selected}">${esc(categoryName(k, lang))}</button>`).join("")}</div>
      <p id="search-status" class="search-status" role="status"></p><div id="results" class="effect-grid"></div><div id="related"></div></section>`);
  const field = document.querySelector<HTMLInputElement>("#search")!;
  field.value = query.get("q") || "";
  function draw() {
    const items = ranked(
      entries.filter((entry) => !selected || entry.category === selected),
      (entry) => entryScore(entry, field.value),
    );
    document.querySelector("#results")!.innerHTML = items.length
      ? items.map(card).join("")
      : `<p class="empty">${t("No matching effects. Try a different phrase or category.", "没有匹配的效果，试试其他描述或分类。")}</p>`;
    const related = field.value.trim()
      ? ranked(terms, (term) => termScore(term, field.value))
      : [];
    document.querySelector("#search-status")!.textContent =
      field.value.trim() || selected
        ? t(
            `${items.length} ${items.length === 1 ? "effect" : "effects"} · ${related.length} matching ${related.length === 1 ? "term" : "terms"}`,
            `${items.length} 个效果 · ${related.length} 个相关术语`,
          )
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
      document
        .querySelectorAll<HTMLButtonElement>("[data-category]")
        .forEach((k) => k.setAttribute("aria-pressed", String(k === b)));
      draw();
    }),
  );
  field.addEventListener("input", draw);
  draw();
}
function glossary() {
  document.title =
    t("Game development glossary", "游戏开发术语图鉴") + " · GameDev-AI";
  render(`<section class="text-intro"><h1>${t("Visual glossary", "术语图鉴")}</h1>
    <p>${t("Find a name for what you see or feel in a game. Open a term to test it in a real demo.", "把看见的画面、玩到的手感，变成能说给 AI 听的专业术语。每个词条都附有可验证的演示。")}</p></section>
    <section class="glossary-list"><div class="section-head"><h2>${t("Browse terms", "浏览词条")}</h2>${searchBox(t("Search a term or describe what you see", "输入术语，或描述你看到的现象"))}</div><p id="search-status" class="search-status" role="status"></p><div class="term-grid" id="term-grid"></div></section>`);
  const field = document.querySelector<HTMLInputElement>("#search")!;
  field.value = new URL(location.href).searchParams.get("q") || "";
  function draw() {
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
    ? '<div class="source-study-links"><h2>' +
      t("Original Unity studies", "原工程对应实验") +
      "</h2>" +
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
        .join(" · ") +
      "</div>"
    : "";
  const demos = term.demos
    .map((slug) => entries.find((e) => e.slug === slug))
    .filter((e): e is Entry => Boolean(e));
  render(`<a class="back" href="${base}terms/">← ${t("Glossary", "术语图鉴")}</a>
    <section class="term-heading"><h1>${esc(term.title[lang])}</h1><p lang="${lang === "en" ? "zh-CN" : "en"}" class="alternate">${esc(term.title[lang === "en" ? "zh" : "en"])}</p><p class="term-definition">${esc(term.summary[lang])}</p></section>
    <div class="try-panel"><h2>${t("Try it", "动手验证")}</h2><p>${esc(term.tryIt[lang])}</p></div>
    ${term.slug === "hit-stop" ? '<section class="hit-comparison" id="hit-comparison"></section>' : ""}<section class="term-demos"><h2>${t("Explore the effect", "打开演示")}</h2><div class="effect-grid">${demos.map(card).join("")}</div>${nativeLinks}</section>`);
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
