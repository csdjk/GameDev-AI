import { captureLayout } from "../ui/motion";
import { base, esc, lang, localized, message, ranked, t, terms, termScore, type Term } from "./data";
import categories from "../content/glossary-categories.json";
import topics from "../content/term-topics.json";
import paths from "../content/glossary-paths.json";
import { glossaryBatch, glossaryLevels, matchesCategory, readGlossaryState, writeGlossaryState } from "./glossary-model";
import { watchSearch } from "../search-input";
import { observeMoreCards } from "../ui/more-cards";
import { rememberListPosition } from "./navigation";
import "./glossary-index.css";

const symbols: Record<string, string> = {
  spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  motion: '<path d="m5 4 14 8-14 8Z"/><path d="M2 6v12"/>',
  gamepad: '<path d="M7 6h10c3 0 5 12 2 13l-4-4H9l-4 4C2 18 4 6 7 6Z"/><path d="M7 9v5m-2.5-2.5h5M16 10h.1M18 13h.1"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>',
  nodes: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h9v9M6 9v9h9"/>',
  route: '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h8a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h8"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  brain: '<circle cx="5" cy="12" r="2"/><circle cx="17" cy="5" r="2"/><circle cx="17" cy="19" r="2"/><path d="m7 11 8-5M7 13l8 5M17 7v10"/>',
  physics: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-30 12 12)"/><path d="m6 3 12 18"/>',
  gauge: '<path d="M4 19a10 10 0 1 1 16 0M12 12l5-6"/><circle cx="12" cy="12" r="1"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
};
function icon(name: string) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (symbols[name] ?? symbols.nodes) + "</svg>";
}
const option = (value: string, label: string) => '<option value="' + esc(value) + '">' + esc(label) + "</option>";
const tr = (en: string, zh: string) => esc(t(en, zh));

export function renderGlossary(render: (body: string) => void, termCard: (term: Term) => string, hasDemo: (term: Term) => boolean) {
  document.title = t("Game development glossary", "游戏开发术语图鉴") + " · GameDev-AI";
  const knownTerms = new Set(terms.map(term => term.slug));
  const routes = paths.filter(path => path.terms.some(slug => knownTerms.has(slug)));
  const categoryIDs = Object.keys(categories), topicIDs = Object.keys(topics);
  let state = readGlossaryState(new URL(location.href).searchParams, categoryIDs, topicIDs, routes.map(path => path.id));
  const counts = new Map(categoryIDs.map(id => [id, terms.filter(term => matchesCategory(term, id)).length]));
  render('<section class="glossary-list">' +
    '<header class="glossary-head"><div class="text-intro"><h1>' + tr("Game development glossary", "术语图鉴") + '</h1><p>' +
    tr("Understand the concepts behind a game, from its first input to its final frame.", "从第一次输入到最终画面，理解做游戏时真正会用到的概念。") + '</p></div>' +
    '<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" autocomplete="off" aria-keyshortcuts="/" placeholder="' +
    tr("Search a concept or describe a development problem", "搜索概念，或描述开发中遇到的问题") + '" aria-label="' +
    tr("Search the glossary", "搜索术语图鉴") + '"></label></header>' +
    '<div class="glossary-domain-bar"><h2>' + tr("Explore a discipline", "按领域探索") + '</h2><button type="button" id="term-all" aria-pressed="true">' +
    tr("All terms", "全部词条") + ' <span>' + terms.length + '</span></button></div>' +
    '<div class="glossary-domains" role="group" aria-label="' + tr("Game development disciplines", "游戏开发领域") + '">' +
    Object.entries(categories).map(([id, category]) => '<button type="button" data-domain="' + id + '" aria-pressed="false"' + (counts.get(id) ? "" : " disabled") + '>' +
      icon(category.icon) + '<span>' + esc(localized(category.title, lang)) + '</span><small>' + counts.get(id) + "</small></button>").join("") +
    '</div><p class="glossary-domain-description" id="term-domain-description" hidden></p>' +
    '<details class="glossary-paths"' + (state.path ? " open" : "") + '><summary>' + tr("Learn toward a goal", "按目标学习") +
    '<small>' + esc(message("{count} learning paths", { count: routes.length }, "{count} 条学习路线", lang)) + '</small></summary><div class="glossary-path-grid">' +
    routes.map(path => '<button type="button" data-path="' + path.id + '" aria-pressed="false"><strong>' + esc(localized(path.title, lang)) +
      '</strong><span>' + esc(localized(path.summary, lang)) + '</span><small>' + esc(message("{count} concepts", { count: path.terms.filter(slug => knownTerms.has(slug)).length }, "{count} 个概念", lang)) + "</small></button>").join("") +
    '</div></details><div class="library-facets glossary-facets">' +
    '<label>' + tr("Topic", "主题") + '<select id="term-topic">' + option("", t("All topics", "全部主题")) + '</select></label>' +
    '<label>' + tr("Learning level", "学习深度") + '<select id="term-level">' + option("", t("All levels", "全部深度")) +
    Object.entries(glossaryLevels).map(([id, label]) => option(id, localized(label, lang))).join("") + '</select></label>' +
    '<label class="skill-filter"><input id="term-demo-filter" type="checkbox">' + tr("With interactive demos", "有独立演示") + '</label></div>' +
    '<div class="glossary-result-head"><div><h2 id="glossary-results-heading" tabindex="-1">' + tr("All terms", "全部词条") +
    '</h2><p id="search-status" class="search-status" role="status" aria-live="polite"></p></div><button id="clear-browse" type="button" hidden>' +
    tr("Clear filters", "清除筛选") + '</button></div><div class="glossary-path-order" id="term-path-order" hidden></div>' +
    '<div class="term-grid" id="term-grid"></div><div class="page-actions glossary-load"><button type="button" id="more-terms" aria-controls="term-grid" hidden></button>' +
    '<button type="button" id="fewer-terms" hidden>' + tr("Back to the first terms", "收起后续词条") + '</button></div></section>');
  const host = document.querySelector<HTMLElement>(".glossary-list")!;
  const field = host.querySelector<HTMLInputElement>("#search")!, topic = host.querySelector<HTMLSelectElement>("#term-topic")!;
  const level = host.querySelector<HTMLSelectElement>("#term-level")!, demo = host.querySelector<HTMLInputElement>("#term-demo-filter")!;
  const grid = host.querySelector<HTMLElement>("#term-grid")!, more = host.querySelector<HTMLButtonElement>("#more-terms")!;
  const fewer = host.querySelector<HTMLButtonElement>("#fewer-terms")!, clear = host.querySelector<HTMLButtonElement>("#clear-browse")!;
  const all = host.querySelector<HTMLButtonElement>("#term-all")!;
  const events = new AbortController(), listen = { signal: events.signal };
  let matching: Term[] = [], displayed: Term[] = [];
  let scrolling: ReturnType<typeof observeMoreCards> | undefined;
  const alphabetical = [...terms].sort((a,b) => localized(a.title,lang).localeCompare(localized(b.title,lang),lang));

  function updateControls() {
    field.value = state.query;
    level.value = state.level;
    demo.checked = state.demo;
    const scoped = terms.filter(term => matchesCategory(term,state.category));
    const usable = new Set(scoped.map(term => term.topic));
    topic.innerHTML = option("", t("All topics", "全部主题")) + Object.entries(topics).filter(([id]) => usable.has(id))
      .map(([id,label]) => option(id,localized(label,lang))).join("");
    if (!usable.has(state.topic)) state.topic = "";
    topic.value = state.topic;
    all.setAttribute("aria-pressed", String(!state.category && !state.path));
    host.querySelectorAll<HTMLButtonElement>("[data-domain]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.domain === state.category)));
    host.querySelectorAll<HTMLButtonElement>("[data-path]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.path === state.path)));
    const category = categories[state.category as keyof typeof categories];
    const description = host.querySelector<HTMLElement>("#term-domain-description")!;
    description.hidden = !category;
    description.textContent = category ? localized(category.summary,lang) : "";
    const route = routes.find(route => route.id === state.path);
    host.querySelector<HTMLElement>("#glossary-results-heading")!.textContent = route ? localized(route.title,lang) : category ? localized(category.title,lang) : t("All terms","全部词条");
    const order = host.querySelector<HTMLElement>("#term-path-order")!;
    order.hidden = !route;
    order.innerHTML = route ? '<ol>' + route.terms.flatMap(slug => {
      const term = terms.find(term => term.slug === slug);
      return term ? ['<li><a href="' + base + "terms/" + slug + "/?lang=" + lang + '">' + esc(localized(term.title,lang)) + "</a></li>"] : [];
    }).join("") + "</ol>" : "";
  }
  function save(push=false) {
    const url = writeGlossaryState(new URL(location.href), state);
    if (url.href !== location.href) {
      if (push) history.pushState(history.state,"",url);
      else history.replaceState(history.state,"",url);
    }
  }
  function paint() {
    const shown = matching.slice(0,state.shown);
    const retained = displayed.length > 0 && displayed.length <= shown.length && displayed.every((term,index) => shown[index] === term);
    const finishMotion = !retained || shown.length !== displayed.length ? captureLayout(grid, ".term-card") : () => {};
    if (!shown.length) {
      grid.innerHTML = '<p class="empty">' + tr("No matching concepts. Try another description or clear a filter.", "没有匹配词条。试试另一种描述，或清除部分筛选。") + "</p>";
    } else if (retained) {
      if (shown.length > displayed.length) grid.insertAdjacentHTML("beforeend",shown.slice(displayed.length).map(termCard).join(""));
    } else grid.innerHTML = shown.map(termCard).join("");
    finishMotion();
    displayed = shown;
    more.hidden = shown.length >= matching.length;
    more.textContent = message("Show {count} more terms", {count:Math.min(glossaryBatch,matching.length-shown.length)}, "再显示 {count} 个词条",lang);
    fewer.hidden = shown.length <= glossaryBatch;
    host.querySelector<HTMLElement>("#search-status")!.textContent = message("Showing {shown} of {total} terms", {shown:shown.length,total:matching.length}, "共 {total} 个词条，已显示 {shown} 个",lang);
    clear.hidden = !state.query.trim() && !state.category && !state.topic && !state.level && !state.path && !state.demo;
    scrolling?.refresh();
  }
  function draw(push=false) {
    const route = routes.find(route => route.id === state.path);
    const source = route ? route.terms.flatMap(slug => terms.filter(term => term.slug === slug)) : alphabetical;
    const scoped = source.filter(term => matchesCategory(term,state.category) && (!state.topic || term.topic === state.topic) &&
      (!state.level || (term.level ?? "foundation") === state.level) && (!state.demo || hasDemo(term)));
    matching = state.query.trim() ? ranked(scoped, term => termScore(term,state.query)) : scoped;
    paint(); save(push);
  }
  function change(reset: Partial<typeof state>, push=false) {
    Object.assign(state,reset,{shown:glossaryBatch});
    updateControls(); draw(push);
  }
  host.querySelector(".glossary-domains")!.addEventListener("click",event => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-domain]");
    if (button && !button.disabled) change({category:button.dataset.domain!,topic:"",path:""},true);
  },listen);
  host.querySelector(".glossary-path-grid")!.addEventListener("click",event => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-path]");
    if (button) change({path:button.dataset.path!,category:"",topic:"",level:"",demo:false,query:""},true);
  },listen);
  all.addEventListener("click",() => change({category:"",topic:"",path:""},true),listen);
  topic.addEventListener("change",() => change({topic:topic.value},true),listen);
  level.addEventListener("change",() => change({level:level.value},true),listen);
  demo.addEventListener("change",() => change({demo:demo.checked},true),listen);
  watchSearch(field,() => {
    state.query = field.value; state.shown = glossaryBatch; draw();
  });
  clear.addEventListener("click",() => {
    change({query:"",category:"",topic:"",level:"",path:"",demo:false},true); field.focus();
  },listen);
  function loadMore(focusFirst=false) {
    const first = displayed.length;
    state.shown += glossaryBatch; paint(); save();
    if (focusFirst) grid.querySelectorAll<HTMLAnchorElement>(".term-card")[first]?.focus();
  }
  more.addEventListener("click",event => loadMore(event.detail === 0),listen);
  fewer.addEventListener("click",() => {
    state.shown = glossaryBatch; paint(); save();
    host.querySelector<HTMLElement>("#glossary-results-heading")!.focus({preventScroll:true});
    grid.scrollIntoView({block:"start",behavior:"instant"}); scrolling?.refresh();
  },listen);
  window.addEventListener("popstate",() => {
    state = readGlossaryState(new URL(location.href).searchParams,categoryIDs,topicIDs,routes.map(path=>path.id));
    updateControls(); draw();
  },listen);
  window.addEventListener("pagehide",event => {
    if (!event.persisted) { events.abort(); scrolling?.dispose(); }
  },listen);
  updateControls(); draw();
  scrolling = observeMoreCards(more,() => loadMore());
  rememberListPosition(grid,"a.term-card");
}
