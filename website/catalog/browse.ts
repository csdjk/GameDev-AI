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
  stopPreview: () => void,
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
    <section class="catalogue" id="catalog" aria-labelledby="catalog-title"><div class="section-head"><h2 id="catalog-title">${t("Effect library", "效果馆")}</h2>
    ${searchBox(t("Search a look, technique or effect", "搜索效果、技术或画面，例如「布料」"))}</div>
    ${new URLSearchParams(location.search).get("unlisted")==="1" ? `<p role="status">${t("This effect has been unlisted. Browse other effects below.","该效果已下架，可以在这里浏览其他效果。")}</p>` : ""}
    <div class="filters" id="filters" role="group" aria-label="${t("Category", "效果分类")}"></div>
    <div class="library-facets"><label>${t("Collection", "来源")}<select id="collection">
    ${option("", t("All collections", "所有来源"))}${Object.entries(
      collectionNames,
    )
      .map(([v, n]) => option(v, n[lang]))
      .join("")}</select></label>
    <label>${t("Format", "形式")}<select id="kind-filter"></select></label>
    <label id="topic-field" hidden>${t("Topic", "专题")}<select id="topic-filter"></select></label></div>
    <div class="filter-status"><p id="search-status" class="search-status" role="status"></p><button type="button" id="clear-browse" hidden>${t("Clear filters", "清除筛选")}</button></div>
    <div id="results" class="effect-grid" aria-busy="true"></div><button class="more-cases" id="more-cases" type="button" hidden></button><div id="related"></div></section>`);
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
  const lists = await Promise.allSettled([loadUnityCards(), loadUrpCards()]);
  const inventory = [...skills, ...lists.flatMap(result => result.status === "fulfilled" ? result.value : [])];
  const all = galleryOrder(inventory.filter(item => listed(item.collection, item.id)));
  const merged = new Map<string, GalleryItem[]>();
  for (const item of inventory) {
    const key = item.collection + ":" + item.id;
    const keep = visibleKey(key);
    if (!keep || keep === key) continue;
    const aliases = merged.get(keep) ?? [];
    aliases.push(item);
    merged.set(keep, aliases);
  }
  const unavailable = lists.flatMap((r, i) =>
    r.status === "rejected"
      ? [collectionNames[i === 0 ? "unity" : "urp"][lang]]
      : [],
  );
  if (unavailable.length) {
    const status = document.createElement("p"),
      reload = document.createElement("button");
    status.className = "library-load-error";
    status.setAttribute("role", "alert");
    status.append(
      t("Could not load ", "暂时无法载入") + unavailable.join(" / ") + " ",
    );
    reload.type = "button";
    reload.textContent = t("Try again", "重试");
    reload.onclick = () => location.reload();
    status.append(reload);
    $("results").before(status);
  }
  if (!all.some((item) => item.category === category)) category = "";
  const supported = Object.keys(categories).filter((key) =>
    all.some((item) => item.category === key),
  );
  $("filters").innerHTML = ["", ...supported]
    .map(
      (key) =>
        `<button type="button" data-category="${key}">${key ? esc(categoryName(key, lang)) : t("All", "全部")} <span class="filter-count"></span></button>`,
    )
    .join("");
  function syncFacets() {
    const available = all.filter(
      (item) => !source.value || item.collection === source.value,
    );
    const kinds = [...new Set(available.map((item) => item.kind))];
    if (!kinds.includes(kind)) kind = "";
    format.innerHTML =
      option("", t("All formats", "所有形式")) +
      kinds.map((key) => option(key, kindNames[key]?.[lang] ?? key)).join("");
    format.value = kind;
    const groups = new Map(
      available
        .filter((item) => item.group)
        .map((item) => [item.group, item.groupLabel]),
    );
    if (!groups.has(group)) group = "";
    $("topic-field").hidden = !source.value || groups.size === 0;
    topic.innerHTML =
      option("", t("All topics", "所有专题")) +
      [...groups]
        .sort((a, b) => a[1].localeCompare(b[1], lang))
        .map(([key, name]) => option(key, name))
        .join("");
    topic.value = group;
  }
  function draw() {
    stopPreview();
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
    const items = category
      ? matches.filter((item) => item.category === category)
      : matches;
    $("filters")
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((button) => {
        const key = button.dataset.category!;
        button.setAttribute("aria-pressed", String(key === category));
        button.querySelector(".filter-count")!.textContent = String(
          key
            ? matches.filter((v) => v.category === key).length
            : matches.length,
        );
      });
    const shown = Math.min(limit, items.length);
    $("results").innerHTML = shown
      ? items.slice(0, shown).map(effectCard).join("")
      : `<p class="empty">${t("No matching effects. Try a different word or clear the filters.", "没有匹配的效果。可以换个关键词，或清除筛选。")} <a href="${base}community/?${esc(new URLSearchParams({ lang, q: needle }).toString())}">${t("Search community cases", "到社区案例库继续搜索")} →</a></p>`;
    $("results").setAttribute("aria-busy", "false");
    const more = $<HTMLButtonElement>("more-cases");
    more.hidden = shown >= items.length;
    more.textContent =
      t("Show more effects", "显示更多效果") +
      " (" +
      Math.min(batch, items.length - shown) +
      ")";
    $("search-status").textContent = t(
      `Showing ${shown} of ${items.length} effects`,
      `共 ${items.length} 项，已显示 ${shown} 项`,
    );
    $("clear-browse").hidden =
      !category && !source.value && !kind && !group && !needle;
    const related = needle
      ? ranked(terms, (term) => termScore(term, needle)).slice(0, 6)
      : [];
    $("related").innerHTML = related.length
      ? `<h2 class="related-title">${t("Related terms", "相关术语")}</h2><div class="term-grid">${related.map(termCard).join("")}</div>`
      : "";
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
      category = button.dataset.category!;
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
  field.oninput = resetPage;
  $("clear-browse").onclick = () => {
    category = kind = group = field.value = source.value = "";
    syncFacets();
    resetPage();
    field.focus();
  };
  $("more-cases").onclick = (event) => {
    const first = limit;
    limit += batch;
    draw();
    if (event.detail === 0)
      $("results").querySelectorAll<HTMLAnchorElement>("a")[first]?.focus();
  };
  syncFacets();
  draw();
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
