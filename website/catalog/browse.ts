import { effectTagLabels } from "./effect-tags";
import { watchSearch } from "../search-input";
import { listed, visibleKey } from "./visibility";
import {
  base,
  categories,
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
const tagLabel = (id: string) => effectTagLabels[id]?.[lang] ?? id;
function englishSubtitle(item: GalleryItem) {
  return lang === "zh" && item.title.en.trim() !== item.title.zh.trim()
    ? `<span class="effect-english" lang="en">${esc(item.title.en)}</span>`
    : "";
}
function cardMarkup(item: GalleryItem, index: number, selected?: ReadonlySet<string>) {
  const title = item.title[lang];
  const tags = item.tags.slice(0, 3).map(id => {
    const label = esc(tagLabel(id));
    return selected
      ? `<button type="button" class="card-tag" data-tag="${esc(id)}" aria-pressed="${selected.has(id)}">${label}</button>`
      : `<a class="card-tag" href="${base}?${esc(new URLSearchParams({lang, tag: id}).toString())}#catalog">${label}</a>`;
  }).join("");
  return `<article class="effect-card" data-case-id="${esc(item.id)}" data-collection="${item.collection}" data-kind="${esc(item.kind)}">
    <a class="effect-open" href="${esc(item.href)}" ${item.clip ? `data-clip="${esc(item.clip)}"` : ""}>
      <div class="thumb"><img src="${esc(item.image)}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="512" height="288"></div>
      <div class="card-copy"><h3>${esc(title)}</h3>${englishSubtitle(item)}</div>
    </a>
    <div class="card-tags">${tags}</div></article>`;
}
export function effectCard(item: GalleryItem, index: number) {
  return cardMarkup(item, index);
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
    <div class="feature-label"><strong>${esc(feature.title[lang])}</strong>${englishSubtitle(feature) || `<span>${t("Featured demo", "精选演示")}</span>`}</div><span class="feature-open" aria-hidden="true">↗</span></a>` : ""}</section>
    <section class="catalogue" id="catalog" aria-labelledby="catalog-title"><div class="section-head"><h2 id="catalog-title" tabindex="-1">${t("Effect library", "效果馆")}</h2>
    ${searchBox(t("Search a look, technique or effect", "搜索效果、技术或画面，例如「布料」"))}</div>
    ${new URLSearchParams(location.search).get("unlisted")==="1" ? `<p role="status">${t("This effect has been unlisted. Browse other effects below.","该效果已下架，可以在这里浏览其他效果。")}</p>` : ""}
    <div class="filters" id="filters" role="group" aria-label="${t("Filter by tags", "按标签筛选")}"></div>
    <div class="library-facets"><label>${t("Tags", "标签")}<select id="tag-filter" disabled></select></label><label>${t("Collection", "来源")}<select id="collection" disabled>
    ${option("", t("All collections", "所有来源"))}${Object.entries(
      collectionNames,
    )
      .map(([v, n]) => option(v, n[lang]))
      .join("")}</select></label>
    <label id="format-field">${t("Format", "形式")}<select id="kind-filter" disabled>${option("", t("All formats", "所有形式"))}</select></label>
    <label id="topic-field" hidden>${t("Topic", "专题")}<select id="topic-filter"></select></label></div>
    <div id="selected-tags" class="selected-tags" role="group" aria-label="${t("Selected tags", "已选标签")}" hidden></div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div>
    <p class="library-load-error" id="collection-error" hidden><span role="status"></span> <button type="button">${t("Try again", "重试")}</button></p>
    <div id="results" class="effect-grid" aria-busy="true"></div><div class="page-actions"><button class="more-cases" id="more-cases" type="button" hidden></button><button id="fewer-cases" type="button" hidden>${t("Back to first 24", "收起到前 24 项")}</button></div><div id="related"></div></section>`);
  const $ = <E extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as E;
  const field = $<HTMLInputElement>("search"),
    source = $<HTMLSelectElement>("collection"),
    format = $<HTMLSelectElement>("kind-filter"),
    topic = $<HTMLSelectElement>("topic-filter");
  const tagFilter = $<HTMLSelectElement>("tag-filter");
  const selected = new Set<string>();
  let kind = "", group = "", limit = batch;
  function readQuery() {
    const query = new URLSearchParams(location.search);
    field.value = query.get("q") ?? "";
    source.value = query.get("collection") ?? "";
    kind = query.get("kind") ?? "";
    group = query.get("group") ?? "";
    if (kind === "all") kind = "";
    selected.clear();
    for (const id of [...query.getAll("category"), ...query.getAll("tag")]) {
      if (Object.hasOwn(effectTagLabels, id)) selected.add(id);
    }
    limit = Math.max(batch, Math.min(3000, Math.ceil((Number(query.get("shown")) || batch) / batch) * batch));
  }
  readQuery();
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
    ready = true;
    source.disabled = format.disabled = tagFilter.disabled = false;
    const supported = new Set(all.flatMap(item => item.tags));
    $("filters").innerHTML = ["", ...Object.keys(categories).filter(id => supported.has(id) || selected.has(id))]
      .map(id => `<button type="button" data-tag="${esc(id)}">${id ? esc(tagLabel(id)) : t("All", "全部")} <span class="filter-count"></span></button>`)
      .join("");
    syncFacets();
    draw();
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
  function draw(push = false) {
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
    const activeTags = [...selected];
    matching = activeTags.length ? matches.filter(item => activeTags.every(id => item.tags.includes(id))) : matches;
    const counts = new Map<string, number>();
    for (const item of matching)
      for (const id of item.tags) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const button of $("filters").querySelectorAll<HTMLButtonElement>("button")) {
      const id = button.dataset.tag!;
      const count = id ? counts.get(id) ?? 0 : matches.length;
      button.disabled = !!id && !count && !selected.has(id);
      button.setAttribute("aria-pressed", String(id ? selected.has(id) : !selected.size));
      button.querySelector(".filter-count")!.textContent = String(count);
    }
    const availableTags = [...counts.keys()].filter(id => !selected.has(id)).sort((a, b) =>
      tagLabel(a).localeCompare(tagLabel(b), lang));
    tagFilter.innerHTML = option("", t("Add a tag", "添加标签")) + availableTags.map(id =>
      option(id, `${tagLabel(id)} (${counts.get(id)})`)).join("");
    tagFilter.disabled = availableTags.length === 0;
    const selectedTags = $("selected-tags");
    selectedTags.hidden = !selected.size;
    selectedTags.innerHTML = [...selected].map(id =>
      `<button type="button" data-tag="${esc(id)}" aria-label="${esc(t("Remove ", "移除标签") + tagLabel(id))}">${esc(tagLabel(id))} <span aria-hidden="true">×</span></button>`).join("");
    updateCards(needle);
    $("clear-browse").hidden = !selected.size && !source.value && !kind && !group && !needle;
    const related = needle ? ranked(terms, term => termScore(term, needle)).slice(0, 6) : [];
    if (related.length !== lastRelated.length || related.some((term, i) => term !== lastRelated[i])) {
      $("related").innerHTML = related.length
        ? `<h2 class="related-title">${t("Related terms", "相关术语")}</h2><div class="term-grid">${related.map(termCard).join("")}</div>` : "";
      lastRelated = related;
    }
    saveQuery(needle, push);
  }
  let renderedTags = "";
  function updateCards(needle: string) {
    const results = $("results");
    const shown = matching.slice(0, limit);
    const common = Math.min(shown.length, rendered.length);
    const tags = [...selected].join(",");
    const retained = tags === renderedTags && common > 0 && shown.slice(0, common).every((item, i) => rendered[i] === item);
    if (!shown.length) {
      stopPreview(results);
      results.innerHTML = `<p class="empty">${t("No matching effects. Try a different word or clear the filters.", "没有匹配的效果。可以换个关键词，或清除筛选。")} <a href="${base}community/?${esc(new URLSearchParams({ lang, q: needle }).toString())}">${t("Search community cases", "到社区案例库继续搜索")} →</a></p>`;
    } else if (retained) {
      if (shown.length > rendered.length) {
        results.insertAdjacentHTML("beforeend", shown.slice(rendered.length).map((item, i) => cardMarkup(item, i + rendered.length, selected)).join(""));
      } else if (shown.length < rendered.length) {
        const range = document.createRange();
        range.setStartAfter(results.children[shown.length - 1]);
        range.setEnd(results, results.childNodes.length);
        range.deleteContents();
      }
    } else {
      stopPreview(results);
      results.innerHTML = shown.map((item, i) => cardMarkup(item, i, selected)).join("");
    }
    rendered = shown;
    renderedTags = tags;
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
  function saveQuery(needle: string, push = false) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      collection: source.value,
      kind,
      group,
      q: needle,
      shown: limit > batch ? String(limit) : "",
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    url.searchParams.delete("category");
    url.searchParams.delete("tag");
    for (const id of selected) url.searchParams.append("tag", id);
    if (url.href !== location.href) {
      if (push) history.pushState(null, "", url);
      else history.replaceState(history.state, "", url);
    }
  }
  function resetPage(push = false) {
    limit = batch;
    draw(push);
  }
  function toggleTag(id: string) {
    if (!id) selected.clear();
    else if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    resetPage(true);
  }
  function clickedTag(event: Event) {
    return (event.target as Element).closest<HTMLButtonElement>("button[data-tag]");
  }
  $("filters").onclick = event => {
    const button = clickedTag(event);
    if (button) toggleTag(button.dataset.tag!);
  };
  $("selected-tags").onclick = event => {
    const button = clickedTag(event);
    if (!button) return;
    toggleTag(button.dataset.tag!);
    ($("selected-tags").querySelector<HTMLButtonElement>("button") ?? $("filters").querySelector("button"))?.focus();
  };
  $("results").onclick = event => {
    const button = clickedTag(event);
    if (!button) return;
    const id = button.dataset.tag!;
    toggleTag(id);
    ($("selected-tags").querySelector<HTMLButtonElement>(`[data-tag="${CSS.escape(id)}"]`)
      ?? $("filters").querySelector<HTMLButtonElement>("button"))?.focus();
  };
  tagFilter.onchange = () => {
    if (tagFilter.value) toggleTag(tagFilter.value);
    if (tagFilter.disabled) $("selected-tags").querySelector<HTMLButtonElement>("button:last-child")?.focus();
  };
  source.onchange = () => {
    group = "";
    syncFacets();
    resetPage(true);
  };
  format.onchange = () => {
    kind = format.value;
    resetPage(true);
  };
  topic.onchange = () => {
    group = topic.value;
    resetPage(true);
  };
  watchSearch(field, () => { if (ready) resetPage(); });
  $("clear-browse").onclick = () => {
    selected.clear();
    kind = group = field.value = source.value = "";
    syncFacets();
    resetPage(true);
    field.focus();
  };
  $("more-cases").onclick = (event) => {
    const first = limit;
    limit += batch;
    updateCards(field.value.trim());
    saveQuery(field.value.trim());
    if (event.detail === 0)
      $("results").querySelectorAll<HTMLAnchorElement>(".effect-open")[first]?.focus();
  };
  $("fewer-cases").onclick = () => {
    limit = batch;
    updateCards(field.value.trim());
    saveQuery(field.value.trim());
    $("more-cases").focus();
  };
  window.addEventListener("popstate", () => {
    readQuery();
    if (!ready) return;
    syncFacets();
    draw();
  });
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
