import { watchSearch } from "../search-input";
import { listed, redirectUnlisted, visibleKey } from "./visibility";
import type { GalleryItem } from "./gallery-items";
import { bindCardPreviews } from "./card-preview";
import { siteHeader } from "../ui/navigation";
import topics from "../content/term-topics.json";
import unityExamples from "../content/unity-term-examples.json";
import { bindBrowseBack } from "./navigation";
import {
  base,
  repo,
  entries,
  terms,
  lang,
  t,
  esc,
  termScore,
  ranked,
} from "./data";
import type { Term } from "./data";
const app = document.querySelector<HTMLDivElement>("#app")!;
const route = decodeURI(location.pathname)
  .slice(base.length)
  .replace(/^\/+|\/+$/g, "")
  .replace(/(?:^|\/)index\.html$/, "");
const page =
  route === "terms" || route.startsWith("terms/") ? "terms" : "effects";
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";

function footer() {
  return `<footer class="foot"><a href="${base}" class="foot-mark">GameDev–AI</a><span>${t("Open-source game development library", "开源游戏开发案例库")}</span><a href="${base}admin/?lang=${lang}">${t("Manage effects","管理效果")}</a><a href="${repo}/blob/main/LICENSE">MIT ↗</a></footer>`;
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
const termStudies: Record<string, { id: string }[]> = unityExamples;

function studyKeys(term: Term) {
  return (termStudies[term.slug] ?? []).map(item => "unity:" + item.id);
}
function demoKeys(term: Term) {
  return [...(term.examples ?? []), ...term.demos.map(id => "skills:" + id)];
}
function termCard(term: Term) {
  const sample = [...demoKeys(term), ...studyKeys(term)].map(visibleKey).find(Boolean);
  const cover = term.lab ? base + "term-covers/" + term.slug + ".webp" : sample && base + "effect-covers/" + sample.replace(":", "/") + ".webp";
  return `<a class="term-card" href="${base}terms/${esc(term.slug)}/?lang=${lang}">
    <div class="term-card-head">${cover ? `<img class="term-sample" src="${esc(cover)}" width="64" height="64" loading="lazy" decoding="async" alt="">` : ""}
    <div><h3>${esc(term.title[lang])}</h3><span class="term-alt" lang="${lang === "en" ? "zh" : "en"}">${esc(term.title[lang === "en" ? "zh" : "en"])}</span></div><span class="open-term" aria-hidden="true">↗</span></div>
    <p>${esc(term.summary[lang])}</p></a>`;
}
function searchBox(placeholder: string) {
  return `<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" aria-keyshortcuts="/" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
}
function glossary() {
  document.title =
    t("Game development glossary", "游戏开发术语图鉴") + " · GameDev-AI";
  render(`<section class="glossary-list"><div class="glossary-head gd-rim"><div class="text-intro"><h1>${t("Visual glossary", "术语图鉴")}</h1>
    <p>${t("Describe what you see or feel in a game. Each term has a working demo you can try.", "用画面或手感来找词，打开对应的演示，再把专业术语写进提示词。")}</p></div>
    ${searchBox(t("Search a term or describe what you see", "搜索术语，或描述你看到的现象"))}</div>
    <div class="library-facets"><label>${t("Topic", "主题")}<select id="term-topic"><option value="">${t("All topics", "全部主题")}</option>${Object.entries(topics).map(([key, label]) => `<option value="${key}">${esc(label[lang])}</option>`).join("")}</select></label></div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div><div class="term-grid" id="term-grid"></div></section>`);
  const field = document.querySelector<HTMLInputElement>("#search")!;
  const params = new URL(location.href).searchParams;
  field.value = params.get("q") || "";
  const topic = app.querySelector<HTMLSelectElement>("#term-topic")!;
  const selected = params.get("topic") || "";
  topic.value = Object.hasOwn(topics, selected) ? selected : "";
  topic.addEventListener("change", draw);
  const clear = app.querySelector<HTMLButtonElement>("#clear-browse")!;
  clear.onclick = () => {
    field.value = "";
    topic.value = "";
    draw();
    field.focus();
  };
  const alphabetical = [...terms].sort((a, b) =>
    a.title[lang].localeCompare(b.title[lang], lang === "zh" ? "zh-CN" : "en"));
  let previous: Term[] | undefined;
  function draw() {
    clear.hidden = !field.value.trim() && !topic.value;
    const scoped = topic.value ? alphabetical.filter(term => term.topic === topic.value) : alphabetical;
    const items = ranked(scoped, (term) => termScore(term, field.value));
    document.querySelector("#search-status")!.textContent = field.value.trim()
      ? t(
          `${items.length} matching ${items.length === 1 ? "term" : "terms"}`,
          `${items.length} 个相关术语`,
        )
      : t(`${items.length} terms`, `共 ${items.length} 个术语`);
    if (!previous || previous.length !== items.length || items.some((item, i) => previous![i] !== item)) {
      document.querySelector("#term-grid")!.innerHTML = items.length
        ? items.map(termCard).join("")
        : `<p class="empty">${t("No matching terms. Try a visual description or an English name.", "没有匹配词条。可以试试描述画面，或输入英文名。")}</p>`;
      previous = items;
    }
    const url = new URL(location.href);
    if (topic.value) url.searchParams.set("topic", topic.value);
    else url.searchParams.delete("topic");
    if (field.value.trim()) url.searchParams.set("q", field.value.trim());
    else url.searchParams.delete("q");
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  }
  watchSearch(field, draw);
  draw();
}
function termPage(term: Term) {
  document.title = term.title[lang] + " · GameDev-AI";
  const lessons = term.demos.flatMap(id => {
    const key = "skills:" + id;
    const resolved = visibleKey(key);
    const entry = resolved && resolved !== key && entries.find(item => item.slug === id);
    return entry ? [`<a href="${esc(base + id + "/?lesson=1&lang=" + lang)}">${esc(entry.title[lang])} ↗</a>`] : [];
  });
  const relatedTerms = (term.related ?? []).flatMap(slug => {
    const other = terms.find(item => item.slug === slug);
    return other ? [`<a href="${base}terms/${esc(slug)}/?lang=${lang}">${esc(other.title[lang])} ↗</a>`] : [];
  });
  render(`<a class="back" href="${base}terms/?lang=${lang}">← ${t("Glossary", "术语图鉴")}</a>
    <div class="term-overview"><section class="term-heading"><h1>${esc(term.title[lang])}</h1><p lang="${lang === "en" ? "zh-CN" : "en"}" class="alternate">${esc(term.title[lang === "en" ? "zh" : "en"])}</p><p class="term-definition">${esc(term.summary[lang])}</p></section>
    <aside class="try-panel"><h2>${t("Try it", "动手验证")}</h2><p>${esc(term.tryIt[lang])}</p>${lessons.length ? `<div class="source-study-links"><h3>${t("Interactive practice", "交互练习")}</h3><div>${lessons.join("")}</div></div>` : ""}</aside></div>
    ${term.lab ? '<section id="term-lab"></section>' : ""}
    ${term.slug === "hit-stop" && listed("skills","ink-slash") ? '<section class="hit-comparison" id="hit-comparison"></section>' : ""}
    <section class="term-demos" hidden><h2>${t("Explore the effect", "打开演示")}</h2><div class="effect-grid"></div></section>
    <section class="source-study-links" id="related-studies" hidden><h2>${t("Related effects", "相关效果")}</h2><div></div></section>
    ${relatedTerms.length ? `<section class="source-study-links"><h2>${t("Compare terms", "对照理解")}</h2><div>${relatedTerms.join("")}</div></section>` : ""}`);
  if (!term.lab || demoKeys(term).length || studyKeys(term).length) void showTermExamples(term).catch(() => {});
  if (term.lab) void showLab(term, term.lab);
  if (term.slug === "hit-stop" && listed("skills","ink-slash"))
    import("./hit-stop").then(({ mountHitStop }) =>
      mountHitStop(document.querySelector("#hit-comparison")!),
    );
}
async function showLab(term: Term, kind: NonNullable<Term["lab"]>) {
  const host = app.querySelector<HTMLElement>("#term-lab")!;
  try {
    const mount = kind === "audio" ? (await import("./audio-lab")).mountAudioLab
      : kind === "jump" ? (await import("./jump-lab")).mountJumpLab
      : (await import("./term-lab")).mountTermLab;
    const dispose = mount(host, term.slug, lang);
    window.addEventListener("pagehide", event => {
      if (!event.persisted) dispose();
    });
  } catch {
    host.textContent = t("The demo could not load.", "暂时无法加载演示。");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = t("Retry", "重试");
    retry.onclick = () => { host.replaceChildren(); void showLab(term, kind); };
    host.append(" ", retry);
  }
}
async function showTermExamples(term: Term) {
  const [{ skills, loadUnityCards, loadUrpCards }, { effectCard }] = await Promise.all([
    import("./gallery-items"),
    import("./browse"),
  ]);
  const [unity, urp] = await Promise.allSettled([loadUnityCards(), loadUrpCards()]);
  const items = [
    ...skills,
    ...(unity.status === "fulfilled" ? unity.value : []),
    ...(urp.status === "fulfilled" ? urp.value : []),
  ];
  const byKey = new Map(items.map(item => [item.collection + ":" + item.id, item]));
  const used = new Set<string>();
  function take(key: string, group: GalleryItem[]) {
    const resolved = visibleKey(key);
    if (!resolved || used.has(resolved)) return false;
    const item = byKey.get(resolved);
    if (!item) return false;
    used.add(resolved);
    group.push(item);
    return true;
  }
  const demos: GalleryItem[] = [], related: GalleryItem[] = [];
  for (const key of demoKeys(term)) take(key, demos);
  for (const key of studyKeys(term)) take(key, demos.length ? related : demos);
  if (demos.length) {
    const section = app.querySelector<HTMLElement>(".term-demos")!;
    section.querySelector(".effect-grid")!.innerHTML = demos.map(effectCard).join("");
    section.hidden = false;
  }
  if (urp.status === "fulfilled") {
    const kernels = new Set<string>();
    for (const entry of urp.value) {
      if (entry.kind !== "scene" || !entry.kernel || !entry.terms?.includes(term.slug) || kernels.has(entry.kernel)) continue;
      if (take("urp:" + entry.id, related)) kernels.add(entry.kernel);
      if (kernels.size === 6) break;
    }
  }
  if (related.length) {
    const section = app.querySelector<HTMLElement>("#related-studies")!;
    section.querySelector("div")!.innerHTML = related.map(item =>
      `<a href="${esc(item.href)}">${esc(item.title[lang])} ↗</a>`).join("");
    section.hidden = false;
  }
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
  if (entry && redirectUnlisted("skills", entry.slug, entry.controls.map(control => control.key))) {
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
