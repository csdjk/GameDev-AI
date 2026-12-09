import { effectTagLabels } from "./effect-tags";
import { effectSkillPackages } from "./effect-delivery";
import { watchSearch } from "../search-input";
import { observeMoreCards } from "../ui/more-cards";
import { effectHeat } from "./heat";
import { bindCardHeat, cardHeatBadge } from "./card-heat";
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
  loadUnityCards,
  loadUrpCards,
  skills,
  type GalleryItem,
} from "./gallery-items";

const batch = 24;
const legacyKindTags = new Map([["shader", "shader"], ["graph", "shader-graph"], ["compute", "compute-shader"]]);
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
    <a class="effect-open" href="${esc(item.href)}" title="${esc(item.summary[lang])}" ${item.clip ? `data-clip="${esc(item.clip)}"` : ""}>
      <div class="thumb">${cardHeatBadge(item.collection + ":" + item.id)}<img src="${esc(item.image)}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="512" height="288"></div>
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
    t("Game Developer Community", "游戏开发者社区") + " · GameDev-AI";
  render(`<section class="hero"><div class="hero-copy"><h1>${t("Another way to write a world", "世界的另一种写法")}</h1>
    <p>${t("A single key can turn back time. The player decides whether to press it. Here, game developers share their worlds, from the first sketch to the finished game.", "<span>一枚按键可以让时间倒流。</span><span>要不要重来，由玩家决定。</span><br><span>在这里，游戏开发者分享作品，</span><span>也摊开最初的草稿。</span>")}</p></div>
    ${feature ? `<a class="feature" ${feature.clip ? `data-clip="${esc(feature.clip)}"` : ""} href="${esc(feature.href)}">${cardHeatBadge(feature.collection + ":" + feature.id)}<img src="${esc(feature.image)}" alt="" fetchpriority="high" width="960" height="540">
    <div class="feature-label"><strong>${esc(feature.title[lang])}</strong>${englishSubtitle(feature) || `<span>${t("Featured demo", "精选演示")}</span>`}</div><span class="feature-open" aria-hidden="true">↗</span></a>` : ""}</section>
    <section class="catalogue" id="catalog" aria-labelledby="catalog-title"><div class="section-head"><h2 id="catalog-title" tabindex="-1">${t("Effect library", "效果馆")}</h2>
    ${searchBox(t("Search a look, technique or effect", "搜索效果、技术或画面，例如「布料」"))}</div>
    ${new URLSearchParams(location.search).get("unlisted")==="1" ? `<p role="status">${t("This effect has been unlisted. Browse other effects below.","该效果已下架，可以在这里浏览其他效果。")}</p>` : ""}
    <div class="filters" id="filters" role="group" aria-label="${t("Filter by tags", "按标签筛选")}"></div>
    <div class="library-facets"><select id="tag-filter" aria-label="${t("Add a tag", "添加标签")}" disabled></select>
      <label class="skill-filter"><input id="skill-filter" type="checkbox" disabled>${t("Has Skill", "有 Skill")}</label>
      <select id="gallery-sort" aria-label="${t("Sort effects", "效果排序")}" title="${t("7-day popularity counts copies. All-time copies break ties.", "热度按近 7 天复制次数排序，同分时比较累计次数。")}">
        ${option("", t("Default order", "默认排序"))}${option("heat", t("7-day popularity", "近 7 天热度"))}</select></div>
    <div id="selected-tags" class="selected-tags" role="group" aria-label="${t("Active filters", "已选筛选条件")}" hidden></div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div>
    <p class="library-load-error" id="collection-error" hidden><span role="status"></span> <button type="button">${t("Try again", "重试")}</button></p>
    <div id="results" class="effect-grid" aria-busy="true"></div><div class="page-actions"><button class="more-cases" id="more-cases" type="button" aria-controls="results" hidden></button><button id="fewer-cases" type="button" aria-controls="results" hidden>${t("Back to first 24", "收起到前 24 项")}</button></div><div id="related"></div></section>`);
  const $ = <E extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as E;
  const field = $<HTMLInputElement>("search");
  const skillFilter = $<HTMLInputElement>("skill-filter");
  const tagFilter = $<HTMLSelectElement>("tag-filter");
  const sort = $<HTMLSelectElement>("gallery-sort");
  const more = $<HTMLButtonElement>("more-cases");
  const selected = new Set<string>();
  // Old bookmarks can still target a particular scene format or source folder.
  let scenesOnly = false, group = "", limit = batch;
  function readQuery() {
    const query = new URLSearchParams(location.search);
    field.value = query.get("q") ?? "";
    sort.value = query.get("sort") === "heat" ? "heat" : "";
    const collection = query.get("collection"), kind = query.get("kind");
    skillFilter.checked = query.get("skill") === "1" || collection === "skills" || kind === "skill";
    scenesOnly = kind === "scene";
    group = query.get("group") ?? "";
    selected.clear();
    const kindTag = legacyKindTags.get(kind ?? "");
    const tags = [...query.getAll("category"), ...query.getAll("tag")];
    if (collection === "unity") tags.push("built-in");
    if (collection === "urp") tags.push("urp");
    if (kindTag) tags.push(kindTag);
    for (const id of tags) {
      if (Object.hasOwn(effectTagLabels, id)) selected.add(id);
    }
    limit = Math.max(batch, Math.min(3000, Math.ceil((Number(query.get("shown")) || batch) / batch) * batch));
  }
  readQuery();
  $("search-status").textContent = t("Loading effects…", "正在载入效果…");
  const loaders = [
    { name: collectionNames.unity[lang], load: loadUnityCards },
    { name: collectionNames.urp[lang], load: loadUrpCards },
  ];
  const loaded = new Map<number, GalleryItem[]>();
  let all: GalleryItem[] = [];
  const merged = new Map<string, GalleryItem[]>();
  let supported = new Set<string>();
  let pending = 0, heatSettled = false;
  const error = $("collection-error"), retry = error.querySelector("button")!;
  async function loadCollections() {
    const missing = loaders.map((_, index) => index).filter(index => !loaded.has(index));
    const hadRetryFocus = document.activeElement === retry;
    pending = missing.length;
    retry.disabled = true;
    if (!error.hidden) error.querySelector("span")!.textContent = t("Retrying…", "正在重试…");
    refreshInventory();
    await Promise.all(missing.map(async index => {
      try {
        loaded.set(index, await loaders[index].load());
      } catch {
        // Other sources remain browsable. The retry button only fetches missing sources.
      } finally {
        pending--;
        refreshInventory();
      }
    }));
    const unavailable = loaders.filter((_, index) => !loaded.has(index)).map(source => source.name);
    error.hidden = !unavailable.length;
    retry.disabled = false;
    if (unavailable.length)
      error.querySelector("span")!.textContent = t("Could not load ", "暂时无法载入") + unavailable.join(" / ");
    else if (hadRetryFocus && (document.activeElement === retry || document.activeElement === document.body)) $("catalog-title").focus({ preventScroll: true });
  }
  function refreshInventory() {
    const inventory = [...skills, ...loaders.flatMap((_, index) => loaded.get(index) ?? [])];
    all = galleryOrder(inventory.filter(item => listed(item.collection, item.id)));
    supported = new Set(all.flatMap(item => item.tags));
    merged.clear();
    for (const item of inventory) {
      const key = item.collection + ":" + item.id;
      const keep = visibleKey(key);
      if (!keep || keep === key) continue;
      const aliases = merged.get(keep) ?? [];
      aliases.push(item);
      merged.set(keep, aliases);
    }
    skillFilter.disabled = false;
    draw();
  }
  $("filters").innerHTML = ["", ...Object.keys(categories)]
    .map(id => `<button type="button" data-tag="${esc(id)}">${id ? esc(tagLabel(id)) : t("All", "全部")} <span class="filter-count"></span></button>`)
    .join("");
  retry.onclick = () => { void loadCollections(); };
  let matching: GalleryItem[] = [], rendered: GalleryItem[] = [];
  let lastRelated: Term[] = [];
  let selectedMarkup = "";
  function draw(push = false) {
    const needle = field.value.trim();
    const pool = all.filter(item =>
      (!skillFilter.checked || effectSkillPackages(item.collection, item.id).length > 0) &&
      (!scenesOnly || item.kind === "scene") && (!group || item.group === group));
    const matches = needle
      ? ranked(pool, (item) => Math.max(
          galleryScore(item, needle),
          ...(merged.get(item.collection + ":" + item.id) ?? []).map(alias => galleryScore(alias, needle)),
        ))
      : pool;
    const activeTags = [...selected];
    matching = activeTags.length ? matches.filter(item => activeTags.every(id => item.tags.includes(id))) : matches;
    if (sort.value === "heat") {
      const counted = matching.map(item => ({ item, heat: effectHeat(item.collection + ":" + item.id) }));
      // Stable sort keeps the default (or search relevance) order for equal counts.
      counted.sort((a, b) => (b.heat?.week ?? -1) - (a.heat?.week ?? -1) || (b.heat?.total ?? -1) - (a.heat?.total ?? -1));
      matching = counted.map(entry => entry.item);
    }
    const counts = new Map<string, number>();
    for (const item of matching)
      for (const id of item.tags) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const button of $("filters").querySelectorAll<HTMLButtonElement>("button")) {
      const id = button.dataset.tag!;
      const count = id ? counts.get(id) ?? 0 : matches.length;
      button.hidden = !!id && !supported.has(id) && !selected.has(id);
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
    const activeFilters = [...selected].map(tag => ({ key: "tag", value: tag, label: tagLabel(tag) }));
    if (scenesOnly) activeFilters.push({ key: "kind", value: "scene", label: t("Scene", "场景") });
    if (group) activeFilters.push({ key: "group", value: group, label: all.find(item => item.group === group)?.groupLabel ?? group });
    selectedTags.hidden = !activeFilters.length;
    const markup = activeFilters.map(({ key, value, label }) =>
      `<button type="button" data-${key}="${esc(value)}" aria-label="${esc(t("Remove ", "移除筛选条件：") + label)}">${esc(label)} <span aria-hidden="true">×</span></button>`).join("");
    if (markup !== selectedMarkup) {
      selectedTags.innerHTML = markup;
      selectedMarkup = markup;
    }
    updateCards(needle);
    $("clear-browse").hidden = !activeFilters.length && !skillFilter.checked && !needle;
    const related = needle ? ranked(terms, term => termScore(term, needle)).slice(0, 6) : [];
    if (related.length !== lastRelated.length || related.some((term, i) => term !== lastRelated[i])) {
      $("related").innerHTML = related.length
        ? `<h2 class="related-title">${t("Related terms", "相关术语")}</h2><div class="term-grid">${related.map(termCard).join("")}</div>` : "";
      lastRelated = related;
    }
    saveQuery(needle, push);
  }
  function focusedCard() {
    return document.activeElement?.closest<HTMLAnchorElement>("#results .effect-open");
  }
  function restoreCard(href: string | null) {
    if (href) $("results").querySelector<HTMLAnchorElement>(`a.effect-open[href="${CSS.escape(href)}"]`)?.focus({ preventScroll: true });
  }
  let renderedTags = "";
  function updateCards(needle: string) {
    const results = $("results");
    const focus = focusedCard();
    const focusTag = document.activeElement?.closest<HTMLButtonElement>("#results .card-tag");
    const tagCard = focusTag?.closest("article")?.querySelector<HTMLAnchorElement>(".effect-open")?.getAttribute("href");
    const shown = matching.slice(0, limit);
    const common = Math.min(shown.length, rendered.length);
    const tags = [...selected].join(",");
    const retained = tags === renderedTags && common > 0 && shown.slice(0, common).every((item, i) => rendered[i] === item);
    if (!shown.length) {
      stopPreview(results);
      results.innerHTML = pending ? "" : `<p class="empty">${t("No matching effects. Try a different word or clear the filters.", "没有匹配的效果。可以换个关键词，或清除筛选。")} <a href="${base}community/?${esc(new URLSearchParams({ lang, q: needle }).toString())}">${t("Search community cases", "到社区案例库继续搜索")} →</a></p>`;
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
    if (focus && !focus.isConnected) {
      restoreCard(focus.getAttribute("href"));
      if (document.activeElement === document.body) sort.focus({ preventScroll: true });
    } else if (focusTag && !focusTag.isConnected && tagCard) {
      const card = results.querySelector(`a.effect-open[href="${CSS.escape(tagCard)}"]`)?.closest("article");
      const tag = card?.querySelector<HTMLButtonElement>(`button[data-tag="${CSS.escape(focusTag.dataset.tag!)}"]`);
      (tag ?? sort).focus({ preventScroll: true });
    }
    rendered = shown;
    renderedTags = tags;
    results.setAttribute("aria-busy", String(pending > 0));
    const remaining = matching.length - shown.length;
    more.hidden = !remaining;
    more.textContent = t("Show more effects", "显示更多效果") + " (" + Math.min(batch, remaining) + ")";
    $("fewer-cases").hidden = shown.length <= batch;
    scrolling?.refresh();
    $("search-status").textContent = pending
      ? t(`Loading effects… ${shown.length} shown`, `正在载入效果… 已显示 ${shown.length} 项`)
      : t(`Showing ${shown.length} of ${matching.length} effects`, `共 ${matching.length} 项，已显示 ${shown.length} 项`);
    if (sort.value === "heat" && heatSettled && shown.length && !effectHeat(shown[0].collection + ":" + shown[0].id))
      $("search-status").textContent += t(" · Popularity unavailable", " · 热度暂无数据");
  }
  function saveQuery(needle: string, push = false) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      skill: skillFilter.checked ? "1" : "",
      kind: scenesOnly ? "scene" : "",
      group,
      q: needle,
      sort: sort.value,
      shown: limit > batch ? String(limit) : "",
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    url.searchParams.delete("collection");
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
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.tag) selected.delete(button.dataset.tag);
    if (button.dataset.kind) scenesOnly = false;
    if (button.dataset.group) group = "";
    resetPage(true);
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
  skillFilter.onchange = () => resetPage(true);
  sort.onchange = () => resetPage(true);
  watchSearch(field, () => resetPage());
  $("clear-browse").onclick = () => {
    selected.clear();
    skillFilter.checked = scenesOnly = false;
    group = field.value = "";
    resetPage(true);
    field.focus();
  };
  function loadMore(focusFirst = false) {
    const first = rendered.length;
    if (first >= matching.length) return;
    limit += batch;
    const needle = field.value.trim();
    updateCards(needle);
    saveQuery(needle);
    if (focusFirst) {
      $("results").querySelectorAll<HTMLAnchorElement>(".effect-open")[first]?.focus();
      scrolling?.refresh();
    }
  }
  more.onclick = event => loadMore(event.detail === 0);
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const returning = navigation?.type === "back_forward" || navigation?.type === "reload";
  let scrolling = returning ? undefined : observeMoreCards(more, () => loadMore());
  $("fewer-cases").onclick = () => {
    limit = batch;
    updateCards(field.value.trim());
    saveQuery(field.value.trim());
    $("catalog-title").focus({ preventScroll: true });
    $("catalog").scrollIntoView({ block: "start", behavior: "instant" });
    scrolling?.refresh();
  };
  window.addEventListener("popstate", () => {
    readQuery();
    draw();
    requestAnimationFrame(() => scrolling?.refresh());
  });
  window.addEventListener("pagehide", event => {
    if (!event.persisted) scrolling?.dispose();
    history.replaceState({
      ...history.state,
      catalogScrollY: window.scrollY,
      catalogFocus: focusedCard()?.getAttribute("href") ?? null,
    }, "");
  });
  const loading = loadCollections();
  const heatLoading = bindCardHeat(() => { if (sort.value === "heat") draw(); }).then(() => {
    heatSettled = true;
    if (sort.value === "heat") updateCards(field.value.trim());
  });
  if (location.hash === "#catalog" && navigation?.type === "navigate" && window.scrollY === 0) {
    $("catalog").scrollIntoView();
    scrolling?.refresh();
  }
  await loading;
  // The result that led to a preview can arrive after native history restoration.
  const savedScroll = history.state?.catalogScrollY;
  if (returning) {
    if (sort.value === "heat" && history.state?.catalogFocus) await heatLoading;
    if (document.activeElement === document.body) {
      restoreCard(history.state?.catalogFocus);
      if (Number.isFinite(savedScroll)) window.scrollTo(0, savedScroll);
    }
    scrolling = observeMoreCards(more, () => loadMore());
    scrolling.refresh();
  }
}
