import { watchSearch } from "../search-input";
import { listed, visibleKey } from "./visibility";
import {
  base,
  categories,
  categoryName,
  esc,
  lang,
  ranked,
  terms,
  termScore,
  t,
  type Term,
} from "./data";
import {
  collectionNames,
  galleryOrder,
  galleryScore,
  kindNames,
  loadUnityCards,
  loadUrpCards,
  skills,
  type GalleryItem,
} from "./gallery-items";

const batch = 24;
const option = (value: string, label: string) =>
  `<option value="${esc(value)}">${esc(label)}</option>`;
export function effectCard(item: GalleryItem, index: number) {
  const alternate = item.title[lang === "zh" ? "en" : "zh"];
  const detail = item.groupLabel || collectionNames[item.collection][lang];
  return `<a class="effect-card" data-case-id="${esc(item.id)}" data-collection="${item.collection}" data-kind="${esc(item.kind)}" ${item.clip ? `data-clip="${esc(item.clip)}"` : ""} href="${esc(item.href)}">
    <div class="thumb"><img src="${esc(item.image)}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="512" height="288"></div>
    <div class="card-copy"><span class="card-meta">${esc(categoryName(item.category, lang))} · ${esc(kindNames[item.kind]?.[lang] ?? item.kind)}</span>
    <div class="card-title"><h3 title="${esc(alternate)}">${esc(item.title[lang])}</h3><span aria-hidden="true">↗</span></div><p>${esc(item.summary[lang])}</p><small class="case-origin">${esc(detail)}</small></div></a>`;
}
export async function showGallery(
  render: (html: string) => void,
  searchBox: (placeholder: string) => string,
  termCard: (term: Term) => string,
  stopPreview: (scope: HTMLElement) => void,
) {
  const visibleSkills = skills.filter(item => listed("skills",item.id));
  const feature = visibleSkills.find(entry => entry.slug === "thin-film") ?? visibleSkills[0];
  document.title =
    t("Game effects & tools", "游戏效果与开发工具") + " · GameDev-AI";
  render(`<section class="hero"><div class="hero-copy"><h1>${t("Game effects<br>and tools", "游戏材质、特效<br>与开发工具")}</h1>
    <p>${t("Find the effect you want, try it in the studio and copy a prompt with your settings.", "按想要的画面找效果，在展台上调整参数，再复制一份可以直接交给 AI 的制作提示词。")}</p>
    <div class="hero-actions"><a class="jump" href="#catalog">${t("Browse effects", "浏览效果")} <span aria-hidden="true">↓</span></a>
    <a class="hero-secondary" href="${base}terms/?lang=${lang}">${t("Visual glossary", "术语图鉴")} <span aria-hidden="true">→</span></a></div></div>
    ${feature ? `<a class="feature" data-clip="${feature.clip}" href="${feature.href}"><img src="${feature.image}" alt="" fetchpriority="high" width="960" height="540">
    <div class="feature-label"><span>${t("Featured demo", "精选演示")} · Three.js</span><strong>${esc(feature.title[lang])}</strong></div><span class="feature-open" aria-hidden="true">↗</span></a>` : ""}</section>
    <section class="catalogue" id="catalog" aria-labelledby="catalog-title"><div class="section-head"><h2 id="catalog-title" tabindex="-1">${t("Effect library", "效果馆")}</h2>
    ${searchBox(t("Search a look, technique or effect", "搜索效果、技术或画面，例如「布料」"))}</div>
    ${new URLSearchParams(location.search).get("unlisted")==="1" ? `<p role="status">${t("This effect has been unlisted. Browse other effects below.","该效果已下架，可以在这里浏览其他效果。")}</p>` : ""}
    <div class="filters" id="filters" role="group" aria-label="${t("Category", "效果分类")}"></div>
    <div class="library-facets"><label>${t("Collection", "来源")}<select id="collection" disabled>
    ${option("", t("All collections", "所有来源"))}${Object.entries(
      collectionNames,
    )
      .map(([v, n]) => option(v, n[lang]))
      .join("")}</select></label>
    <label id="format-field">${t("Format", "形式")}<select id="kind-filter" disabled>${option("", t("All formats", "所有形式"))}</select></label>
    <label id="topic-field" hidden>${t("Topic", "专题")}<select id="topic-filter"></select></label></div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div>
    <p class="library-load-error" id="collection-error" hidden><span role="status"></span> <button type="button">${t("Try again", "重试")}</button></p>
    <div id="results" class="effect-grid" aria-busy="true"></div><div class="page-actions"><button class="more-cases" id="more-cases" type="button" hidden></button><button id="fewer-cases" type="button" hidden>${t("Back to first 24", "收起到前 24 项")}</button></div><div id="related"></div></section>`);
  const $ = <E extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as E;
  const field = $<HTMLInputElement>("search"),
    source = $<HTMLSelectElement>("collection"),
    format = $<HTMLSelectElement>("kind-filter"),
    topic = $<HTMLSelectElement>("topic-filter");
  const query = new URLSearchParams(location.search);
  field.value = query.get("q") ?? "";
  source.value = query.get("collection") ?? "";
  let category = query.get("category") ?? "",
    kind = query.get("kind") ?? "",
    group = query.get("group") ?? "";
  if (kind === "all") kind = "";
  let limit = Math.max(
    batch,
    Math.min(
      3000,
      Math.ceil((Number(query.get("shown")) || batch) / batch) * batch,
    ),
  );
  $("search-status").textContent = t("Loading effects…", "正在载入效果…");
  const loaders = [
    { collection: "unity", name: collectionNames.unity[lang], load: loadUnityCards },
    { collection: "urp", name: collectionNames.urp[lang], load: loadUrpCards },
  ];
  const loaded = new Map<number, GalleryItem[]>();
  let all: GalleryItem[] = [];
  const merged = new Map<string, GalleryItem[]>();
  let ready = false;
  const error = $("collection-error"), retry = error.querySelector("button")!;
  async function loadCollections() {
    const missing = loaders.map((_, index) => index).filter(index => !loaded.has(index));
    const hadRetryFocus = document.activeElement === retry;
    retry.disabled = true;
    if (!error.hidden) error.querySelector("span")!.textContent = t("Retrying…", "正在重试…");
    const responses = await Promise.allSettled(missing.map(index => loaders[index].load()));
    responses.forEach((response, i) => {
      if (response.status === "fulfilled") loaded.set(missing[i], response.value);
    });
    const unavailable = loaders.filter((_, index) => !loaded.has(index)).map(source => source.name);
    error.hidden = !unavailable.length;
    retry.disabled = false;
    if (unavailable.length)
      error.querySelector("span")!.textContent = t("Could not load ", "暂时无法载入") + unavailable.join(" / ");
    else if (hadRetryFocus && (document.activeElement === retry || document.activeElement === document.body)) $("catalog-title").focus({ preventScroll: true });
    const inventory = [...skills, ...loaders.flatMap((_, index) => loaded.get(index) ?? [])];
    all = galleryOrder(inventory.filter(item => listed(item.collection, item.id)));
    merged.clear();
    for (const item of inventory) {
      const key = item.collection + ":" + item.id;
      const keep = visibleKey(key);
      if (!keep || keep === key) continue;
      const aliases = merged.get(keep) ?? [];
      aliases.push(item);
      merged.set(keep, aliases);
    }
    const totals = new Map<string, number>();
    for (const item of all) totals.set(item.category, (totals.get(item.category) ?? 0) + 1);
    const supported = Object.keys(categories).filter(key => totals.has(key));
    if (!unavailable.length && !supported.includes(category)) category = "";
    ready = true;
    source.disabled = format.disabled = false;
    const currentCategory = (document.activeElement as HTMLElement | null)?.closest<HTMLButtonElement>("#filters button")?.dataset.category;
    $("filters").innerHTML = ["", ...supported]
      .map(key => `<button type="button" data-category="${key}">${key ? esc(categoryName(key, lang)) : t("All", "全部")} <span class="filter-count" style="min-inline-size:${String(key ? totals.get(key) : all.length).length}ch"></span></button>`)
      .join("");
    syncFacets();
    draw();
    if (currentCategory !== undefined) {
      const buttons = Array.from($("filters").querySelectorAll<HTMLButtonElement>("button"));
      (buttons.find(button => button.dataset.category === currentCategory && !button.disabled) ?? buttons[0])?.focus({ preventScroll: true });
    }
  }
  retry.onclick = () => { void loadCollections(); };
  function syncFacets() {
    const available = all.filter(
      (item) => !source.value || item.collection === source.value,
    );
    const pendingSource = loaders.some((loader, i) =>
      !loaded.has(i) && (!source.value || loader.collection === source.value));
    const kinds = [...new Set(available.map((item) => item.kind))];
    if (kind && !kinds.includes(kind)) {
      if (pendingSource) kinds.push(kind);
      else kind = "";
    }
    $("format-field").hidden = !pendingSource && !kind && kinds.length <= 1;
    format.innerHTML =
      option("", t("All formats", "所有形式")) +
      kinds.map((key) => option(key, kindNames[key]?.[lang] ?? key)).join("");
    format.value = kind;
    const groups = new Map(
      available
        .filter((item) => item.group)
        .map((item) => [item.group, item.groupLabel]),
    );
    if (group && !groups.has(group)) {
      if (pendingSource) groups.set(group, group);
      else group = "";
    }
    $("topic-field").hidden = !source.value || groups.size === 0;
    topic.innerHTML =
      option("", t("All topics", "所有专题")) +
      [...groups]
        .sort((a, b) => a[1].localeCompare(b[1], lang))
        .map(([key, name]) => option(key, name))
        .join("");
    topic.value = group;
  }
  let matching: GalleryItem[] = [], rendered: GalleryItem[] = [];
  let lastRelated: Term[] = [];
  function draw() {
    const needle = field.value.trim();
    const pool = all.filter(
      (item) =>
        (!source.value || item.collection === source.value) &&
        (!kind || item.kind === kind) &&
        (!group || item.group === group),
    );
    const matches = needle
      ? ranked(pool, (item) => Math.max(
          galleryScore(item, needle),
          ...(merged.get(item.collection + ":" + item.id) ?? []).map(alias => galleryScore(alias, needle)),
        ))
      : pool;
    matching = category ? matches.filter(item => item.category === category) : matches;
    const counts = new Map<string, number>();
    for (const item of matches) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    for (const button of $("filters").querySelectorAll<HTMLButtonElement>("button")) {
      const key = button.dataset.category!;
      const count = key ? counts.get(key) ?? 0 : matches.length;
      button.disabled = !count && key !== category && !!key;
      button.setAttribute("aria-pressed", String(key === category));
      button.querySelector(".filter-count")!.textContent = String(count);
    }
    updateCards(needle);
    $("clear-browse").hidden = !category && !source.value && !kind && !group && !needle;
    const related = needle ? ranked(terms, term => termScore(term, needle)).slice(0, 6) : [];
    if (related.length !== lastRelated.length || related.some((term, i) => term !== lastRelated[i])) {
      $("related").innerHTML = related.length
        ? `<h2 class="related-title">${t("Related terms", "相关术语")}</h2><div class="term-grid">${related.map(termCard).join("")}</div>` : "";
      lastRelated = related;
    }
    saveQuery(needle);
  }
  function updateCards(needle: string) {
    const results = $("results");
    const shown = matching.slice(0, limit);
    const common = Math.min(shown.length, rendered.length);
    const retained = common > 0 && shown.slice(0, common).every((item, i) => rendered[i] === item);
    if (!shown.length) {
      stopPreview(results);
      results.innerHTML = `<p class="empty">${t("No matching effects. Try a different word or clear the filters.", "没有匹配的效果。可以换个关键词，或清除筛选。")} <a href="${base}community/?${esc(new URLSearchParams({ lang, q: needle }).toString())}">${t("Search community cases", "到社区案例库继续搜索")} →</a></p>`;
    } else if (retained) {
      if (shown.length > rendered.length) {
        results.insertAdjacentHTML("beforeend", shown.slice(rendered.length).map((item, i) => effectCard(item, i + rendered.length)).join(""));
      } else if (shown.length < rendered.length) {
        const range = document.createRange();
        range.setStartAfter(results.children[shown.length - 1]);
        range.setEnd(results, results.childNodes.length);
        range.deleteContents();
      }
    } else {
      stopPreview(results);
      results.innerHTML = shown.map(effectCard).join("");
    }
    rendered = shown;
    results.setAttribute("aria-busy", "false");
    const remaining = matching.length - shown.length;
    const more = $<HTMLButtonElement>("more-cases");
    more.hidden = !remaining;
    more.textContent = t("Show more effects", "显示更多效果") + " (" + Math.min(batch, remaining) + ")";
    $("fewer-cases").hidden = shown.length <= batch;
    $("search-status").textContent = t(
      `Showing ${shown.length} of ${matching.length} effects`,
      `共 ${matching.length} 项，已显示 ${shown.length} 项`,
    );
  }
  function saveQuery(needle: string) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      category,
      collection: source.value,
      kind,
      group,
      q: needle,
      shown: limit > batch ? String(limit) : "",
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  }
  function resetPage() {
    limit = batch;
    draw();
  }
  $("filters").onclick = (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>(
      "button[data-category]",
    );
    if (button) {
      const next = button.dataset.category!;
      if (!next && !category) return;
      category = category === next ? "" : next;
      resetPage();
    }
  };
  source.onchange = () => {
    group = "";
    syncFacets();
    resetPage();
  };
  format.onchange = () => {
    kind = format.value;
    resetPage();
  };
  topic.onchange = () => {
    group = topic.value;
    resetPage();
  };
  watchSearch(field, () => { if (ready) resetPage(); });
  $("clear-browse").onclick = () => {
    category = kind = group = field.value = source.value = "";
    syncFacets();
    resetPage();
    field.focus();
  };
  $("more-cases").onclick = (event) => {
    const first = limit;
    limit += batch;
    updateCards(field.value.trim());
    saveQuery(field.value.trim());
    if (event.detail === 0)
      $("results").querySelectorAll<HTMLAnchorElement>("a")[first]?.focus();
  };
  $("fewer-cases").onclick = () => {
    limit = batch;
    updateCards(field.value.trim());
    saveQuery(field.value.trim());
    $("more-cases").focus();
  };
  await loadCollections();
  // The cards and the fragment target may arrive after native scroll restoration.
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const savedScroll = history.state?.catalogScrollY;
  if ((navigation?.type === "back_forward" || navigation?.type === "reload") && Number.isFinite(savedScroll))
    window.scrollTo(0, savedScroll);
  else if (location.hash === "#catalog" && navigation?.type === "navigate" && window.scrollY === 0)
    $("catalog").scrollIntoView();
  window.addEventListener("pagehide", () => {
    history.replaceState({ ...history.state, catalogScrollY: window.scrollY }, "");
  });
}
