import { mountPortal } from "./hero-portal";
import { uiMotionEnabled } from "../ui/preferences";
import "./gallery.css";
import "./collection.css";
import { effectTagLabels, isDisplayTag } from "./effect-tags";
import { communityCards, communityLabels } from "./community-cards";
import { effectHeading } from "./card-overrides";
import { cardThumbnailURL } from "./card-media";
import { effectSkillPackages } from "./effect-delivery";
import { watchSearch } from "../search-input";
import { observeMoreCards } from "../ui/more-cards";
import { animateAppended, captureLayout } from "../ui/motion";
import { effectHeat, loadEffectHeat } from "./heat";
import { gallerySort, sortByDate, showCardDate } from "./gallery-sort";
import { bindCardHeat, cardHeatBadge } from "./card-heat";
import { listed, visibleKey } from "./visibility";
import { icon } from "../ui/action-icons";
import { createFavorites, favoritesStorageKey } from "./favorites";
import { accountFeedback, createSocial, likeButton, rankedByLikes, socialEnabled } from "./gallery-social";
import { cardActions, copyCardPrompt, effectKey, paintFavorite } from "./card-quick-actions";
import {
  base,
  categories,
  creditByline,
  esc,
  lang,
  ranked,
  terms,
  termScore,
  t,
  localized,
  message,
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

// Use the same stroke and cap geometry as the navigation icons.
const tagSymbols: Record<string,string> = {
  "": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  material: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 4C16 13 11 19 5 17M18 6l-2 1",
  lighting: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  "post-process":"M3 17h10m4 0h4M3 7h3m4 0h11M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm7 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  simulation:"M2 12q3-5 6 0t6 0 6 0M2 6q3-5 6 0t6 0 6 0M2 18q3-5 6 0t6 0 6 0",
  rendering:"m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5",
  vfx:"m10 3 2.5 6.5L19 12l-6.5 2.5L10 21l-2.5-6.5L1 12l6.5-2.5ZM19 2v6m-3-3h6",
  "game-feel":"M6 6h12q3 0 4 10t-6-1H8q-7 11-6 1T6 6ZM6 11h4m-2-2v4m7-1h.2m2-2h.2",
  performance:"M4 19a10 10 0 1 1 16 0M7 19h10M12 15l5-6M5 13h1m12 0h1M12 6v1",
  tool:"m14 4 1-1 4-1-3 5 2 2 4-2-1 4q-2 4-7 3l-7 7a3 3 0 0 1-4-4l7-7q-1-4 4-6Z",
  workflow:"M3 3h7v7H3zM14 14h7v7h-7zM10 6.5h5a3 3 0 0 1 3 3V14",
};
function categoryIcon(id: string) {
  return tagSymbols[id] ? `<svg class="category-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${tagSymbols[id]}"/></svg>` : "";
}

const batch = 24;
const tagCollator = new Intl.Collator(lang);
const nameCollator = new Intl.Collator(lang, { numeric: true, sensitivity: "base" });
const cardTitle = (item: GalleryItem) => effectHeading(localized(item.title, lang), item.tags, lang);
const legacyKindTags = new Map([["shader", "shader"], ["graph", "shader-graph"], ["compute", "compute-shader"]]);
const option = (value: string, label: string) =>
  `<option value="${esc(value)}">${esc(label)}</option>`;
const tagLabel = (id: string) => Object.hasOwn(effectTagLabels, id) ? localized(effectTagLabels[id], lang) : communityLabels.get(id) ?? id;
function englishSubtitle(item: GalleryItem) {
  return lang !== "en" && item.title.en.trim() !== localized(item.title, lang).trim()
    ? `<span class="effect-english" lang="en">${esc(item.title.en)}</span>`
    : "";
}
function cardMarkup(item: GalleryItem, index: number, selected?: ReadonlySet<string>) {
  const title = cardTitle(item);
  const byline = item.contribution?.byline ?? creditByline(item.entry?.credit);
  const poster = item.image
    ? `<img src="${esc(cardThumbnailURL(effectKey(item), item.image))}" alt="" loading="${index < 4 ? "eager" : "lazy"}" decoding="async" width="512" height="288">`
    : `<span class="case-symbol">${categoryIcon(item.category) || categoryIcon("")}</span>`;
  const tags = item.tags.filter(isDisplayTag).slice(0, 3).map(id => {
    const label = esc(tagLabel(id));
    return selected
      ? `<button type="button" class="card-tag" data-tag="${esc(id)}" aria-pressed="${selected.has(id)}">${label}</button>`
      : `<a class="card-tag" href="${base}?${esc(new URLSearchParams({lang, tag: id}).toString())}#catalog">${label}</a>`;
  }).join("");
  return `<article class="effect-card has-quick-actions" data-case-id="${esc(item.id)}" data-collection="${item.collection}" data-kind="${esc(item.kind)}">
    <a class="effect-open" href="${esc(item.href)}" title="${esc(localized(item.summary, lang))}" ${item.clip ? `data-clip="${esc(item.clip)}"` : ""}>
      <div class="thumb">${item.contribution ? "" : `<span class="card-live" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${cardHeatBadge(effectKey(item))}`}${poster}</div>
      <div class="card-copy"><h3>${esc(title)}</h3>${englishSubtitle(item)}${byline ? `<small class="case-byline">${esc(byline)}</small>` : ""}</div>
    </a>
    ${selected && !item.contribution ? likeButton : ""}${cardActions(item)}<div class="card-tags">${tags}</div></article>`;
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
  const feature = visibleSkills.find(entry => entry.slug === "vfx-portal");
  const title = t("AI Game Dev Lab", "AI 游戏开发实验室");
  document.title = title + " · GameDev-AI";
  render(`<section class="hero">
    <div class="hero-copy">
      <div class="hero-kicker" aria-hidden="true"><i></i>GAMEDEV-AI <b>/</b> OPEN SOURCE</div>
      <h1>${esc(title)}</h1>
      <p>${esc(t("Tune live effects, compare the results and copy prompts for your AI tools.", "实时调试游戏效果，对比渲染细节，一键复制 AI 提示词。"))}</p>
      <div class="hero-actions">
        <a class="hero-browse" href="#catalog"><span>${t("Browse effects", "浏览效果")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16m-6-6 6 6 6-6"/></svg></a>
        <a class="hero-random" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h2.5c4 0 8.5 12 13 12H21m-3-3 3 3-3 3M3 18h2.5c1.8 0 3.4-2.2 4.3-3.3m4.3-5.4C15.4 7.8 17 6 18.5 6H21m-3-3 3 3-3 3"/></svg><span>${t("Surprise me", "随机体验")}</span></a>
      </div>
    </div>
    ${feature ? `<a class="feature" href="${esc(feature.href)}">
      <img class="portal-still" src="${base}brand/vortex.webp" alt="" fetchpriority="high" width="1800" height="600">
      <canvas class="portal-field" aria-hidden="true"></canvas>
      <span class="feature-label"><i></i><strong>${esc(localized(feature.title, lang))}</strong><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M7 6h11v11"/></svg></span>
    </a>` : ""}
  </section>
    <section class="catalogue" id="catalog" aria-labelledby="catalog-title">
    ${accountFeedback}
    <div class="catalog-toolbar">
      <div class="section-head"><h2 id="catalog-title" tabindex="-1">${t("Effect library", "效果馆")}</h2><div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div></div>
      <div class="library-facets">
      <label class="skill-filter"><input id="skill-filter" type="checkbox" disabled>${t("Has Skill", "有 Skill")}</label>
      <button id="favorites-filter" class="favorites-filter" type="button" aria-pressed="false">${icon("star").outerHTML}<span>${t("My favorites", "我的收藏")}</span><span class="filter-count"></span></button>
      <div class="library-order">
      <select id="gallery-sort" aria-label="${t("Sort effects", "效果排序")}">
        ${option("", t("Default order", "默认排序"))}
        ${option("imported", t("Recently added", "最近导入"))}
        ${option("updated", t("Recently updated", "最近更新"))}
        ${option("heat", t("Most popular", "最受欢迎"))}
        ${option("name", t("Name", "名称排序"))}
        ${socialEnabled ? option("weekly", t("Top this week", "近 7 天点赞榜")) + option("likes", t("Most liked", "累计点赞榜")) : ""}
      </select>
      <button id="gallery-direction" type="button" hidden aria-controls="results">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h9M4 12h6M4 18h3"/><path class="order-arrow" d="M17 4v16m-4-4 4 4 4-4"/></svg>
      </button></div></div>
      ${searchBox(t("Search effects", "搜索效果"))}
    </div>
    ${new URLSearchParams(location.search).get("unlisted")==="1" ? `<p role="status">${t("This effect has been unlisted. Browse other effects below.","该效果已下架，可以在这里浏览其他效果。")}</p>` : ""}
    <div class="category-bar">
      <button type="button" id="toggle-categories" aria-controls="filters" aria-expanded="false" aria-label="${t("Filter by tags", "按标签筛选")}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="filters" id="filters" role="group" aria-label="${t("Filter by tags", "按标签筛选")}"></div>
      <select id="tag-filter" aria-label="${t("Add a tag", "添加标签")}" disabled></select>
    </div>
    <div id="selected-tags" class="selected-tags" role="group" aria-label="${t("Active filters", "已选筛选条件")}" hidden></div>
    <p class="library-load-error" id="collection-error" hidden><span role="status"></span> <button type="button">${t("Try again", "重试")}</button></p>
    <span id="card-action-status" class="gd-copy-announcement" role="status" aria-live="polite"></span>
    <div id="results" class="effect-grid" aria-busy="true"></div><div class="page-actions"><button class="more-cases" id="more-cases" type="button" aria-controls="results" hidden></button><button id="fewer-cases" type="button" aria-controls="results" hidden>${t("Back to first 24", "收起到前 24 项")}</button></div><div id="related"></div></section>`);
  const $ = <E extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as E;
  const portal = document.querySelector<HTMLCanvasElement>(".portal-field");
  if (portal) mountPortal(portal);
  const browse = document.querySelector<HTMLAnchorElement>(".hero-browse")!;
  browse.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    $("catalog-title").focus({ preventScroll: true });
    $("catalog").scrollIntoView({ behavior: uiMotionEnabled() ? "smooth" : "instant" });
    if (location.hash !== "#catalog") history.replaceState(history.state, "", "#catalog");
  };
  const random = document.querySelector<HTMLAnchorElement>(".hero-random")!;
  function pickDemo() {
    const options = matching.filter(item => item.href !== random.getAttribute("href"));
    const item = options[Math.floor(Math.random() * options.length)] ?? matching[0];
    random.hidden = !item;
    if (item) random.setAttribute("href", item.href);
    else random.removeAttribute("href");
  }
  document.addEventListener("gallerypreviewvisibility", () => {
    if (!document.documentElement.classList.contains("gallery-preview-open")) pickDemo();
  });
  const field = $<HTMLInputElement>("search");
  const skillFilter = $<HTMLInputElement>("skill-filter");
  const favoritesFilter = $<HTMLButtonElement>("favorites-filter");
  const local = createFavorites();
  const social = socialEnabled ? createSocial(local, () => {
    searches.clear();
    draw();
  }, () => all.map(effectKey), () => {
    if (!favoritesOnly) favoritesFilter.click();
    browse.click();
  }) : undefined;
  const favorites = social ?? local;
  let favoritesOnly = false;
  const actionStatus = $("card-action-status");
  const tagFilter = $<HTMLSelectElement>("tag-filter");
  const sort = $<HTMLSelectElement>("gallery-sort");
  const ordering = gallerySort(sort, $<HTMLButtonElement>("gallery-direction"), changeOrder);
  const more = $<HTMLButtonElement>("more-cases");
  const selected = new Set<string>();
  // Old bookmarks can still target a particular scene format or source folder.
  let scenesOnly = false, group = "", limit = batch;
  function readQuery(usePreference = false) {
    const query = new URLSearchParams(location.search);
    field.value = query.get("q") ?? "";
    ordering.read(query, usePreference);
    const collection = query.get("collection"), kind = query.get("kind");
    skillFilter.checked = query.get("skill") === "1" || collection === "skills" || kind === "skill";
    favoritesOnly = query.get("favorites") === "1";
    scenesOnly = kind === "scene";
    group = query.get("group") ?? "";
    selected.clear();
    const kindTag = legacyKindTags.get(kind ?? "");
    const tags = [...query.getAll("category"), ...query.getAll("tag")];
    if (collection === "unity") tags.push("built-in");
    if (collection === "urp") tags.push("urp");
    if (kindTag) tags.push(kindTag);
    for (const id of tags) {
      if (id !== "threejs" && (Object.hasOwn(effectTagLabels, id) || communityLabels.has(id))) selected.add(id);
    }
    limit = Math.max(batch, Math.min(3000, Math.ceil((Number(query.get("shown")) || batch) / batch) * batch));
  }
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const returning = navigation?.type === "back_forward" || navigation?.type === "reload";
  readQuery(!returning);
  $("search-status").textContent = t("Loading effects…", "正在载入效果…");
  const loaders = [
    { name: localized(collectionNames.unity, lang), load: loadUnityCards },
    { name: localized(collectionNames.urp, lang), load: loadUrpCards },
  ];
  const loaded = new Map<number, GalleryItem[]>();
  let all: GalleryItem[] = [];
  const merged = new Map<string, GalleryItem[]>();
  // Facets and sorting reuse the ranked inventory. Limit history to common backspace/revisit sequences.
  const searches = new Map<string, { items: GalleryItem[]; related: Term[] }>();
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
      error.querySelector("span")!.textContent = message("Could not load {collections}", { collections: unavailable.join(" / ") }, "暂时无法载入{collections}", lang);
    else if (hadRetryFocus && (document.activeElement === retry || document.activeElement === document.body)) $("catalog-title").focus({ preventScroll: true });
  }
  function refreshInventory() {
    const inventory = [...skills, ...communityCards, ...loaders.flatMap((_, index) => loaded.get(index) ?? [])];
    all = galleryOrder(inventory.filter(item => listed(item.collection, item.id)));
    supported = new Set(all.flatMap(item => item.tags));
    searches.clear();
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
  const filters = $("filters");
  const extraCategories = ["workflow", "plugin", "other"].filter(id => communityLabels.has(id));
  filters.innerHTML = ["", ...Object.keys(categories), ...extraCategories]
    .map(id => `<button type="button" data-tag="${esc(id)}">${categoryIcon(id)}${id ? esc(tagLabel(id)) : t("All", "全部")} <span class="filter-count"></span></button>`)
    .join("");
  retry.onclick = () => { void loadCollections(); };
  let filtered: GalleryItem[] = [], matching: GalleryItem[] = [], rendered: GalleryItem[] = [];
  let lastRelated: Term[] = [];
  let selectedMarkup = "", tagOptions = "";
  function search(needle: string) {
    const key = JSON.stringify([needle, skillFilter.checked, scenesOnly, group, favoritesOnly]);
    const cached = searches.get(key);
    if (cached) return cached;
    const pool = skillFilter.checked || scenesOnly || group || favoritesOnly
      ? all.filter(item => (!favoritesOnly || favorites.has(effectKey(item))) && (!skillFilter.checked || effectSkillPackages(item.collection, item.id).length > 0) &&
          (!scenesOnly || item.kind === "scene") && (!group || item.group === group))
      : all;
    // A copied catalog ID should open the exact result, even if one part (e.g. VFX)
    // is also a broad tag. Keep plain keywords in the normal multilingual ranking.
    const id = needle.toLowerCase();
    const direct = /[-:]|^[\da-f]{32}$/.test(id)
      ? pool.find(item => item.id === id || effectKey(item) === id ||
          merged.get(effectKey(item))?.some(alias => alias.id === id || effectKey(alias) === id))
      : undefined;
    const items = direct ? [direct] : needle ? ranked(pool, item => {
      let weight = galleryScore(item, needle);
      const aliases = merged.get(item.collection + ":" + item.id);
      if (aliases && weight < 100)
        for (const alias of aliases) weight = Math.max(weight, galleryScore(alias, needle));
      return weight;
    }) : pool;
    const related = needle ? ranked(terms, term => termScore(term, needle)).slice(0, 6) : [];
    const result = { items, related };
    if (searches.size >= 8) searches.delete(searches.keys().next().value!);
    searches.set(key, result);
    return result;
  }
  function applyOrder(needle: string) {
    matching = filtered;
    social?.controls();
    const order = sort.value;
    const sign = ordering.ascending ? 1 : -1;
    // Sorting is independent of the search, selected facets, counts, and related terms.
    if (!order && !favoritesOnly) {
      // A title match (including an older name) comes before a loose tag hit.
      // Keep favorites pinned within each tier and preserve the ranking on ties.
      const term = needle.toLowerCase();
      const titleRank = (item: GalleryItem) => {
        const zh = item.title.zh.toLowerCase(), en = item.title.en.toLowerCase();
        if (zh === term || en === term) return 2;
        return Number(zh.includes(term) || en.includes(term));
      };
      const priority = new Map<GalleryItem, number>();
      for (const item of filtered) {
        const key = effectKey(item);
        let rank = 0;
        if (term) {
          rank = titleRank(item);
          for (const variant of merged.get(key) ?? []) rank = Math.max(rank, titleRank(variant));
        }
        priority.set(item, rank * 2 + Number(favorites.has(key)));
      }
      matching = filtered.slice().sort((a, b) => priority.get(b)! - priority.get(a)!);
    } else if (order === "imported" || order === "updated") {
      matching = sortByDate(filtered, order, sign);
    } else if (order === "name") {
      const named = filtered.map(item => ({ item, title: cardTitle(item) }));
      named.sort((a, b) => sign * nameCollator.compare(a.title, b.title));
      matching = named.map(entry => entry.item);
    } else if (social && rankedByLikes(order)) {
      matching = filtered.slice().sort((a, b) =>
        sign * (social.count(effectKey(a), order) - social.count(effectKey(b), order) ||
        social.count(effectKey(a), "likes") - social.count(effectKey(b), "likes")));
    } else if (order === "heat" && filtered.length && effectHeat(effectKey(filtered[0]))) {
      const counted = filtered.map(item => ({ item, heat: effectHeat(effectKey(item))! }));
      counted.sort((a, b) => sign * (a.heat.week - b.heat.week || a.heat.total - b.heat.total));
      matching = counted.map(entry => entry.item);
    }
    updateCards(needle);
  }
  function draw(push = false) {
    const needle = field.value.trim();
    const { items: matches, related } = search(needle);
    favoritesFilter.setAttribute("aria-pressed", String(favoritesOnly));
    favoritesFilter.querySelector(".filter-count")!.textContent = String(all.filter(item => favorites.has(effectKey(item))).length);
    const activeTags = [...selected];
    filtered = activeTags.length ? matches.filter(item => activeTags.every(id => item.tags.includes(id))) : matches;
    const counts = new Map<string, number>();
    for (const item of filtered)
      for (const id of item.tags) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const button of filters.querySelectorAll<HTMLButtonElement>("button")) {
      const id = button.dataset.tag!;
      const count = id ? counts.get(id) ?? 0 : matches.length;
      button.hidden = !!id && !supported.has(id) && !selected.has(id);
      button.disabled = !!id && !count && !selected.has(id);
      button.setAttribute("aria-pressed", String(id ? selected.has(id) : !selected.size));
      const badge = button.querySelector(".filter-count")!;
      if (badge.textContent !== String(count)) badge.textContent = String(count);
    }
    const availableTags = [...counts.keys()].filter(id => isDisplayTag(id) && !selected.has(id)).sort((a, b) =>
      tagCollator.compare(tagLabel(a), tagLabel(b)));
    const options = option("", t("Add a tag", "添加标签")) + availableTags.map(id =>
      option(id, `${tagLabel(id)} (${counts.get(id)})`)).join("");
    if (options !== tagOptions) {
      tagFilter.innerHTML = options;
      tagOptions = options;
    }
    tagFilter.disabled = availableTags.length === 0;
    const selectedTags = $("selected-tags");
    const activeFilters = [...selected].map(tag => ({ key: "tag", value: tag, label: tagLabel(tag) }));
    if (scenesOnly) activeFilters.push({ key: "kind", value: "scene", label: t("Scene", "场景") });
    if (group) activeFilters.push({ key: "group", value: group, label: all.find(item => item.group === group)?.groupLabel ?? group });
    selectedTags.hidden = !activeFilters.length;
    const markup = activeFilters.map(({ key, value, label }) =>
      `<button type="button" data-${key}="${esc(value)}" aria-label="${esc(message("Remove {label}", { label }, "移除筛选条件：{label}", lang))}">${esc(label)} <span aria-hidden="true">×</span></button>`).join("");
    if (markup !== selectedMarkup) {
      const finishMotion = captureLayout(selectedTags, "button", button => button.dataset.tag ?? button.dataset.kind ?? button.dataset.group ?? "");
      selectedTags.innerHTML = markup;
      finishMotion();
      selectedMarkup = markup;
      if (!filters.contains(document.activeElement)) revealSelection();
    }
    applyOrder(needle);
    $("clear-browse").hidden = !activeFilters.length && !skillFilter.checked && !favoritesOnly && !needle;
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
  function replaceCards(results: HTMLElement, shown: GalleryItem[], tags: string) {
    stopPreview(results);
    const previous = new Map<GalleryItem, Element>();
    if (tags === renderedTags) {
      for (let i = 0; i < rendered.length; i++) previous.set(rendered[i], results.children[i]);
    }
    if (!shown.some(item => previous.has(item))) {
      results.innerHTML = shown.map((item, i) => cardMarkup(item, i, selected)).join("");
      return;
    }
    // Reuse images and badges shared by successive searches, reorders and late-arriving sources.
    const keep = new Set(shown);
    for (const [item, card] of previous) if (!keep.has(item)) card.remove();
    let next = results.firstElementChild;
    for (let i = 0; i < shown.length;) {
      const card = previous.get(shown[i]);
      if (card) {
        if (card !== next) results.insertBefore(card, next);
        const poster = card.querySelector("img");
        const loading = i < 4 ? "eager" : "lazy";
        if (poster && poster.loading !== loading) poster.loading = loading;
        next = card.nextElementSibling;
        i++;
      } else {
        const first = i;
        while (i < shown.length && !previous.has(shown[i])) i++;
        const html = shown.slice(first, i).map((item, j) => cardMarkup(item, first + j, selected)).join("");
        if (next) next.insertAdjacentHTML("beforebegin", html);
        else results.insertAdjacentHTML("beforeend", html);
      }
    }
  }
  function updateCards(needle: string, loadingMore = false) {
    const results = $("results");
    const focus = focusedCard();
    const focusTag = document.activeElement?.closest<HTMLButtonElement>("#results .card-tag");
    const tagCard = focusTag?.closest("article")?.querySelector<HTMLAnchorElement>(".effect-open")?.getAttribute("href");
    const shown = matching.slice(0, limit);
    const common = Math.min(shown.length, rendered.length);
    const tags = [...selected].join(",");
    const retained = tags === renderedTags && common > 0 && shown.slice(0, common).every((item, i) => rendered[i] === item);
    const changed = !retained || shown.length !== rendered.length;
    // Pagination appends to a stable prefix. Skip measuring and repainting the
    // entire grid on every scroll, but keep full transitions on filter changes.
    const appending = loadingMore && retained && shown.length > rendered.length;
    const firstToSync = appending ? rendered.length : 0;
    const finishMotion = changed && !appending ? captureLayout(results, ".effect-card") : undefined;
    if (!shown.length) {
      stopPreview(results);
      results.innerHTML = pending ? "" : favoritesOnly ? `<p class="empty">${t("No matching favorites. Star an effect to save it, or clear the filters.", "没有符合条件的收藏。点击效果卡片上的星标即可收藏，也可以清除筛选。")}</p>` : `<p class="empty">${t("No matching effects. Try a different word or clear the filters.", "没有匹配的效果。可以换个关键词，或清除筛选。")}</p>`;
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
      replaceCards(results, shown, tags);
    }
    if (focus && document.activeElement !== focus) {
      restoreCard(focus.getAttribute("href"));
      if (document.activeElement === document.body) sort.focus({ preventScroll: true });
    } else if (focusTag && document.activeElement !== focusTag && tagCard) {
      const card = results.querySelector(`a.effect-open[href="${CSS.escape(tagCard)}"]`)?.closest("article");
      const tag = card?.querySelector<HTMLButtonElement>(`button[data-tag="${CSS.escape(focusTag.dataset.tag!)}"]`);
      (tag ?? sort).focus({ preventScroll: true });
    }
    if ((!appending && changed) || !random.hasAttribute("href")) pickDemo();
    rendered = shown;
    renderedTags = tags;
    for (let i = firstToSync; i < shown.length; i++) {
      const button = results.children[i].querySelector<HTMLButtonElement>(".card-favorite");
      const key = effectKey(shown[i]);
      showCardDate(results.children[i], key, sort.value);
      const selected = favorites.has(key);
      if (social && !shown[i].contribution) {
        if (button) button.disabled = social.busy();
        social.paint(results.children[i].querySelector<HTMLButtonElement>(".card-like")!, key, sort.value, ordering.ascending ? matching.length - 1 - i : i);
      }
      if (button && button.getAttribute("aria-pressed") !== String(selected)) paintFavorite(button, selected);
    }
    results.setAttribute("aria-busy", String(pending > 0));
    const remaining = matching.length - shown.length;
    more.hidden = !remaining;
    const moreLabel = message("Show more effects ({count})", { count: Math.min(batch, remaining) }, "显示更多效果（{count}）", lang);
    if (more.textContent !== moreLabel) more.textContent = moreLabel;
    $("fewer-cases").hidden = shown.length <= batch;
    scrolling?.refresh();
    let status = pending
      ? message("Loading effects… {shown} shown", { shown: shown.length }, "正在载入效果… 已显示 {shown} 项", lang)
      : message("Showing {shown} of {total} effects", { shown: shown.length, total: matching.length }, "共 {total} 项，已显示 {shown} 项", lang);
    if (sort.value === "heat" && heatSettled && shown.length && !effectHeat(shown[0].collection + ":" + shown[0].id))
      status += t(" · Popularity unavailable", " · 热度暂无数据");
    if (social && rankedByLikes(sort.value) && shown.length && social.ready() && !matching.some(item => social.count(effectKey(item), sort.value)))
      status += t(" · No likes yet", " · 暂无点赞");
    if ($("search-status").textContent !== status) $("search-status").textContent = status;
    if (appending) animateAppended(results, firstToSync);
    else finishMotion?.();
  }
  function saveQuery(needle: string, push = false) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({
      skill: skillFilter.checked ? "1" : "",
      favorites: favoritesOnly ? "1" : "",
      kind: scenesOnly ? "scene" : "",
      group,
      q: needle,
      sort: sort.value,
      dir: ordering.dir,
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
  const toggleCategories = $("toggle-categories");
  function revealCategory(button: HTMLElement) {
    if (filters.scrollWidth <= filters.clientWidth) return;
    const left = button.offsetLeft - filters.scrollLeft;
    if (left >= 0 && left + button.offsetWidth <= filters.clientWidth - 18) return;
    filters.scrollTo({
      left: button.offsetLeft - (filters.clientWidth - button.offsetWidth) / 2,
      behavior: uiMotionEnabled() ? "smooth" : "instant",
    });
  }
  function revealSelection() {
    const active = filters.querySelector<HTMLElement>('button[aria-pressed=true]');
    if (active) revealCategory(active);
  }
  toggleCategories.onclick = () => {
    const expand = toggleCategories.ariaExpanded !== "true";
    toggleCategories.ariaExpanded = String(expand);
    if (!expand) revealSelection();
  };
  filters.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const button = clickedTag(event);
    if (!button) return;
    const buttons = [...filters.querySelectorAll<HTMLButtonElement>("button:enabled:not([hidden])")];
    const index = buttons.indexOf(button);
    event.preventDefault();
    buttons[index + (event.key === "ArrowLeft" ? -1 : 1)]?.focus();
  };
  filters.addEventListener("focusin", event => {
    const button = clickedTag(event);
    if (button?.matches(":focus-visible")) revealCategory(button);
  });
  filters.onclick = event => {
    const button = clickedTag(event);
    if (button) {
      toggleTag(button.dataset.tag!);
      revealCategory(button);
    }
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
    const action = (event.target as Element).closest<HTMLButtonElement>(".card-favorite,.card-prompt-copy,.card-like");
    if (action) {
      event.preventDefault();
      event.stopPropagation();
      const card = action.closest<HTMLElement>(".effect-card");
      const key = card?.dataset.collection + ":" + card?.dataset.caseId;
      const item = rendered.find(item => effectKey(item) === key);
      if (!item) return;
      if (social && (action.classList.contains("card-like") || (action.classList.contains("card-favorite") && social.cloud(key)))) {
        const request = action.classList.contains("card-like") ? social.like(key) : social.favorite(key);
        void request.then(() => {
          if (document.activeElement === document.body) (action.isConnected ? action : favoritesFilter).focus({ preventScroll: true });
        });
      } else if (action.classList.contains("card-favorite")) {
        const result = local.toggle(key);
        actionStatus.textContent = result.saved
          ? (result.selected ? t("Added to favorites", "已收藏") : t("Removed from favorites", "已取消收藏"))
          : t("Storage unavailable. Favorites are saved for this page only.", "浏览器存储不可用，收藏仅在本页生效。");
        searches.clear();
        draw();
        if (!action.isConnected) favoritesFilter.focus({ preventScroll: true });
        else if (document.activeElement === document.body) action.focus({ preventScroll: true });
      } else void copyCardPrompt(item, action, actionStatus);
      return;
    }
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
  favoritesFilter.onclick = () => { favoritesOnly = !favoritesOnly; resetPage(true); };
  const refreshFavorites = () => { local.refresh(); searches.clear(); draw(); };
  window.addEventListener("storage", event => { if (event.key === favoritesStorageKey || event.key === null) refreshFavorites(); });
  window.addEventListener("pageshow", event => { if (event.persisted) refreshFavorites(); });
  function changeOrder(changedField: boolean) {
    limit = batch;
    if (changedField && rankedByLikes(sort.value)) social?.refresh();
    if (changedField && sort.value === "heat") void loadEffectHeat();
    const needle = field.value.trim();
    applyOrder(needle);
    saveQuery(needle, true);
  }
  watchSearch(field, () => resetPage());
  $("clear-browse").onclick = () => {
    selected.clear();
    skillFilter.checked = scenesOnly = favoritesOnly = false;
    group = field.value = "";
    resetPage(true);
    field.focus();
  };
  function loadMore(focusFirst = false) {
    const first = rendered.length;
    if (first >= matching.length) return;
    limit += batch;
    const needle = field.value.trim();
    updateCards(needle, true);
    saveQuery(needle);
    if (focusFirst) {
      $("results").querySelectorAll<HTMLAnchorElement>(".effect-open")[first]?.focus();
      scrolling?.refresh();
    }
  }
  more.onclick = event => loadMore(event.detail === 0);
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
  const socialLoading = social?.start();
  const heatLoading = bindCardHeat(() => { if (sort.value === "heat") applyOrder(field.value.trim()); }).then(() => {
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
    if (history.state?.catalogFocus) await socialLoading;
    if (sort.value === "heat" && history.state?.catalogFocus) await heatLoading;
    if (document.activeElement === document.body) {
      restoreCard(history.state?.catalogFocus);
      if (Number.isFinite(savedScroll)) window.scrollTo(0, savedScroll);
    }
    scrolling = observeMoreCards(more, () => loadMore());
    scrolling.refresh();
  }
}
