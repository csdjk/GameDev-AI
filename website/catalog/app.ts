import "./oauth-return";
import { bindCardLight } from "../ui/card-light";
import { markPreviewReady } from "../ui/preview-ready";
import { registerPreviewAdapter, type PreviewAdapter } from "../ui/preview-adapter";
import { preloadPreview } from "./preview-load";
import { cardMediaURL, cardThumbnailURL } from "./card-media";
import "./term-examples.css";
import "./term-detail.css";
import { relatedTermStrip } from "./related-terms";
import "./glossary-index.css";
import { watchSearch } from "../search-input";
import { listed, redirectUnlisted, visibleKey } from "./visibility";
import type { GalleryItem } from "./gallery-items";
import { bindCardPreviews } from "./card-preview";
import { localGalleryEditor, siteHeader } from "../ui/navigation";
import { cardCoverURL, effectHeading, savedCard } from "./card-overrides";
import { setIconAction } from "../ui/action-icons";
import glossaryCategories from "../content/glossary-categories.json";
import { glossaryLevels, termCategory } from "./glossary-model";
import unityExamples from "../content/unity-term-examples.json";
import { hasRelatedUrpTerm } from "../urp/terms";
import { bindBrowseBack, rememberListPosition } from "./navigation";
import {
  base,
  repo,
  creditByline,
  entries,
  terms,
  lang,
  t,
  esc,
  termScore,
  ranked,
  localized,
  message,
} from "./data";
import type { Term } from "./data";
const app = document.querySelector<HTMLDivElement>("#app")!;
const route = decodeURI(location.pathname)
  .slice(base.length)
  .replace(/^\/+|\/+$/g, "")
  .replace(/(?:^|\/)index\.html$/, "");
const page =
  route === "terms" || route.startsWith("terms/") ? "terms" : "effects";
document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;

function footer() {
  const settingsIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.3" fill="currentColor"/><circle cx="15" cy="17" r="2.3" fill="currentColor"/></svg>';
  const licenseIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8m-8 4h5"/></svg>';
  const arrow = '<svg class="foot-external" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5 11 5M5 5h6v6"/></svg>';
  const manage = localGalleryEditor ? `<a class="foot-action" href="${base}admin/?lang=${lang}">${settingsIcon}<span>${esc(t("Manage effects", "管理效果"))}</span></a>` : "";
  return `<footer class="foot"><div class="foot-brand"><a href="${base}?lang=${lang}" class="foot-mark">GameDev–AI</a><span class="foot-description">${esc(t("Open-source game development library", "开源游戏开发案例库"))}</span></div><nav class="foot-actions" aria-label="${esc(t("Project links", "项目链接"))}">${manage}<a class="foot-action foot-license" href="${repo}/blob/main/LICENSE">${licenseIcon}<span>${esc(t("MIT License", "MIT 许可"))}</span>${arrow}</a></nav></footer>`;
}
if (!route || route === "terms") bindCardLight(app);
const stopCardPreview = bindCardPreviews(app);
if (import.meta.env.DEV && localGalleryEditor && (!route || page === "terms")) {
  const { bindCardManagement } = await import("../admin/quick-card-actions");
  bindCardManagement(app, stopCardPreview);
}

function render(body: string) {
  app.innerHTML = siteHeader(page, lang) + `<main class="page" id="main-content" tabindex="-1">${body}</main>` + footer();
  const back = app.querySelector<HTMLAnchorElement>("a.back");
  if (back) bindBrowseBack(back, base, lang, page === "terms");

}
const termStudies: Record<string, { id: string }[]> = unityExamples;

function studyKeys(term: Term) {
  return (termStudies[term.slug] ?? []).map(item => "unity:" + item.id);
}
function demoKeys(term: Term) {
  return [...(term.examples ?? []), ...term.demos.map(id => "skills:" + id)];
}
function hasTermDemo(term: Term) {
  return !!term.lab || (term.slug === "hit-stop" && listed("skills", "ink-slash"));
}
function alternateTermTitle(term: Term) {
  const source = lang === "en" ? "zh" : "en";
  const text = term.title[source];
  return text === localized(term.title, lang) ? ""
    : `<span lang="${source === "zh" ? "zh-CN" : "en"}">${esc(text)}</span>`;
}
function termCard(term: Term) {
  const sample = [...demoKeys(term), ...studyKeys(term)].map(visibleKey).find(Boolean);
  const image = sample && savedCard(sample)?.image;
  const cover = term.lab ? base + "term-covers/" + term.slug + ".webp" :
    (image && cardCoverURL(image)) || (sample && cardThumbnailURL(sample));
  const alternate = alternateTermTitle(term);
  const detail = alternate;
  const category = glossaryCategories[termCategory(term) as keyof typeof glossaryCategories];
  const level = glossaryLevels[term.level ?? "foundation"];
  const metadata = `<div class="term-card-meta"><span>${esc(category ? localized(category.title, lang) : "")}</span><span>${esc(localized(level, lang))}</span>${hasTermDemo(term) ? `<span class="term-lab-badge">${t("Interactive demo", "独立演示")}</span>` : ""}</div>`;
  return `<a class="term-card" href="${base}terms/${esc(term.slug)}/?lang=${lang}">
    ${metadata}<div class="term-card-head">${cover ? `<img class="term-sample" src="${esc(cover)}" width="64" height="64" loading="lazy" decoding="async" alt="">` : ""}
    <div><h3>${esc(localized(term.title, lang))}</h3><span class="term-alt">${detail}</span></div><span class="open-term" aria-hidden="true">↗</span></div>
    <p>${esc(localized(term.summary, lang))}</p></a>`;
}
function searchBox(placeholder: string) {
  return `<label class="finder"><i aria-hidden="true"></i><input id="search" type="search" aria-keyshortcuts="/" autocomplete="off" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`;
}
async function glossary() {
  try {
    const { renderGlossary } = await import("./glossary-index");
    renderGlossary(render, termCard, hasTermDemo);
  } catch {
    render(`<section class="text-intro"><h1>${t("Game development glossary", "术语图鉴")}</h1><p role="alert">${t("The glossary could not be loaded. Please try again.", "图鉴暂时无法加载，请重试。")}</p><button type="button" id="retry-glossary">${t("Try again", "重试")}</button></section>`);
    app.querySelector<HTMLButtonElement>("#retry-glossary")!.onclick = () => location.reload();
  }
}

function termPage(term: Term) {
  document.title = localized(term.title, lang) + " · GameDev-AI";
  const relatedTerms = (term.related ?? []).flatMap(slug => {
    const other = terms.find(item => item.slug === slug);
    return other ? [other] : [];
  });
  const category = glossaryCategories[termCategory(term) as keyof typeof glossaryCategories];
  const labels = `<div class="term-heading-tags">${category ? `<a href="${base}terms/?lang=${lang}&category=${esc(termCategory(term))}">${esc(localized(category.title, lang))}</a>` : ""}<span>${esc(localized(glossaryLevels[term.level ?? "foundation"], lang))}</span>${hasTermDemo(term) ? `<span>${t("Interactive demo", "独立演示")}</span>` : ""}</div>`;
  const guide = `<aside class="try-panel"><h2>${term.definitionOnly ? t("In your project", "项目自查") : t("Try it", "动手验证")}</h2><p>${esc(localized(term.tryIt, lang))}</p></aside>`;
  render(`<article class="term-detail" aria-labelledby="term-name"><a class="back" href="${base}terms/?lang=${lang}">← ${t("Glossary", "术语图鉴")}</a>
    <header class="term-overview term-heading">${labels}<div class="learning-title-row"><h1 id="term-name">${esc(localized(term.title, lang))}</h1><span id="term-explanation" class="learning-note-host"></span></div>${alternateTermTitle(term) ? `<p class="alternate">${alternateTermTitle(term)}</p>` : ""}<p class="term-definition">${esc(localized(term.summary, lang))}</p></header>
    ${term.lab ? '<section id="term-lab"></section>' : ""}
    ${term.slug === "hit-stop" && listed("skills","ink-slash") ? '<section class="hit-comparison" id="hit-comparison"></section>' : ""}
    ${guide}
    <p id="term-example-error" class="library-load-error" hidden><span role="status"></span> <button type="button">${t("Try again", "重试")}</button></p>
    <section class="term-demos" id="related-studies" aria-labelledby="term-examples-heading" hidden>
      <div class="term-examples-head"><h2 id="term-examples-heading">${t("Applied examples", "应用案例")}</h2><div class="term-examples-controls" hidden></div></div>
      <div id="term-example-strip" class="effect-grid" role="list" aria-labelledby="term-examples-heading"></div>
    </section>
    <section class="term-reading" id="term-knowledge" aria-busy="true"><p role="status">${t("Loading guide…", "正在加载说明…")}</p></section>
    ${relatedTermStrip(relatedTerms, lang, "term")}</article>`);
  void showTermExplanation(term, app.querySelector<HTMLElement>("#term-explanation")!);
  void showTermKnowledge(term, app.querySelector<HTMLElement>("#term-knowledge")!);
  bindTermExamples(term);
  if (term.lab) void showLab(term, term.lab);
  if (term.slug === "hit-stop" && listed("skills","ink-slash"))
    import("./hit-stop").then(({ mountHitStop }) =>
      mountHitStop(document.querySelector("#hit-comparison")!),
    );
}
async function showTermKnowledge(term: Term, host: HTMLElement) {
  try {
    const { renderTermKnowledge } = await import("./term-knowledge");
    if (host.isConnected) renderTermKnowledge(host, term, lang);
  } catch {
    if (!host.isConnected) return;
    host.textContent = t("The guide could not be loaded.", "说明暂时无法加载。");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = t("Try again", "重试");
    retry.onclick = () => location.reload();
    host.append(retry);
    host.removeAttribute("aria-busy");
  }
}
async function showTermExplanation(term: Term, host: HTMLElement) {
  try {
    const { mountLearningReader } = await import("../ui/learning-note");
    if (!host.isConnected) return;
    mountLearningReader(host, lang, {
      key: term.slug, title: localized(term.title, lang), kind: "term",
      summary: localized(term.summary, lang),
      read: async () => {
        const { default: explanations } = await import("../content/term-explanations.json");
        const content = explanations[term.slug as keyof typeof explanations];
        const comparison = "comparison" in content ? content.comparison as Record<"zh" | "en", string> : undefined;
        return {
          use: localized(content.use, lang),
          principle: localized(content.principle, lang),
          example: localized(content.example, lang),
          steps: content.steps.map(step => localized(step, lang)),
          comparison: comparison ? localized(comparison, lang) : undefined,
        };
      },
    });
  } catch {
    if (!host.isConnected) return;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "learning-trigger";
    setIconAction(retry, "reset", t("Reload guide", "重载说明"));
    retry.onclick = () => location.reload();
    host.replaceChildren(retry);
  }
}

async function showLab(term: Term, kind: NonNullable<Term["lab"]>) {
  const host = app.querySelector<HTMLElement>("#term-lab")!;
  try {
    let dispose: () => void;
    switch (kind) {
      case "concept":
        dispose = (await import("./concept-labs")).mountConceptLab(host, term.slug, lang);
        break;
      case "surface-normal":
        dispose = (await import("./surface-normal-lab")).mountSurfaceNormal(host, lang);
        break;
      case "view-direction":
        dispose = (await import("./view-direction-lab")).mountViewDirection(host, lang);
        break;
      case "alpha-clip":
        dispose = (await import("./alpha-clip-lab")).mountAlphaClip(host, lang);
        break;
      case "audio":
        dispose = (await import("./audio-lab")).mountAudioLab(host, term.slug, lang);
        break;
      case "jump":
        dispose = (await import("./jump-lab")).mountJumpLab(host, term.slug, lang);
        break;
      case "comparison":
        dispose = (await import("./term-lab")).mountTermLab(host, term.slug, lang);
        break;
    }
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
function bindTermExamples(term: Term) {
  if (term.definitionOnly) return;
  const section = app.querySelector<HTMLElement>(".term-demos")!;
  const strip = section.querySelector<HTMLElement>("#term-example-strip")!;
  const controls = section.querySelector<HTMLElement>(".term-examples-controls")!;
  const notice = app.querySelector<HTMLElement>("#term-example-error")!;
  const retry = notice.querySelector("button")!;
  const status = notice.querySelector("span")!;
  const results = new Map<"unity" | "urp", GalleryItem[]>();
  let heatBound = false;
  // Authored application notes define a curated set. Resolve legacy aliases before loading indexes.
  const curated = Object.keys(term.exampleNotes ?? {}).length ? (term.examples ?? []).filter(key => {
    const resolved = visibleKey(key);
    return resolved && (term.exampleNotes?.[key] || term.exampleNotes?.[resolved]);
  }) : undefined;
  const declared = (curated ?? [...demoKeys(term), ...studyKeys(term)]).map(visibleKey).filter((key): key is string => Boolean(key));
  const inferredUrp = !curated && hasRelatedUrpTerm(term.slug);
  if (!declared.length && !inferredUrp) {
    strip.setAttribute("aria-busy", "false");
    return;
  }
  const sources = (["unity", "urp"] as const).filter(source =>
    (source === "urp" && inferredUrp) || declared.some(key => key.startsWith(source + ":")));

  // Browsers re-snap to an existing card when newly loaded sources insert cards before it.
  // Keep an untouched strip at its start, but let a reader keep the card they navigated to.
  let browsed = false;
  strip.addEventListener("focusin", () => { browsed = true; });
  strip.addEventListener("wheel", event => { if (event.deltaX || event.shiftKey) browsed = true; }, { passive: true });

  // A dynamically mounted strip may not exist yet when native history restores scroll positions.
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  type ReturnPoint = { key: string; offset: number; y: number };
  let returning: ReturnPoint | undefined = navigation?.type === "back_forward" ? history.state?.termCaseReturn : undefined;
  const stopWaiting = new AbortController();
  function cancelReturn() { returning = undefined; stopWaiting.abort(); }
  if (returning) {
    for (const type of ["pointerdown", "wheel", "keydown"])
      window.addEventListener(type, cancelReturn, { capture: true, passive: true, signal: stopWaiting.signal });
  }
  let opened: HTMLElement | undefined;
  strip.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    opened = (event.target as Element).closest<HTMLAnchorElement>(".effect-open")?.closest<HTMLElement>(".term-case") ?? undefined;
  });
  window.addEventListener("pagehide", () => {
    const position = opened ? { key: opened.dataset.key, offset: opened.offsetLeft - strip.scrollLeft, y: window.scrollY } : undefined;
    history.replaceState({ ...history.state, termCaseReturn: position }, "");
    opened = undefined;
  });
  function restoreReturn() {
    if (!returning) return;
    const saved = returning;
    cancelReturn();
    const card = [...strip.querySelectorAll<HTMLElement>(".term-case")].find(item => item.dataset.key === saved.key);
    if (!card || !Number.isFinite(saved.offset) || !Number.isFinite(saved.y)) return;
    card.querySelector<HTMLAnchorElement>(".effect-open")?.focus({ preventScroll: true });
    strip.scrollTo({ left: card.offsetLeft - saved.offset, behavior: "instant" });
    window.scrollTo({ top: saved.y, behavior: "instant" });
  }

  function arrow(next: boolean) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = next ? "next" : "previous";
    setIconAction(button, "chevron-left", next ? t("Next examples", "下一组案例") : t("Previous examples", "上一组案例"));
    button.setAttribute("aria-controls", strip.id);
    button.onclick = () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      browsed = true;
      const step = strip.children[1] instanceof HTMLElement
        ? strip.children[1].offsetLeft - (strip.firstElementChild as HTMLElement).offsetLeft : strip.clientWidth;
      strip.scrollBy({ left: (next ? 1 : -1) * Math.max(1, Math.floor(strip.clientWidth / step)) * step });
    };
    controls.append(button);
    return button;
  }
  const previous = arrow(false), next = arrow(true);
  function updateControls() {
    const end = strip.scrollWidth - strip.clientWidth;
    controls.hidden = end <= 1;
    previous.setAttribute("aria-disabled", String(strip.scrollLeft <= 1));
    next.setAttribute("aria-disabled", String(strip.scrollLeft >= end - 1));
  }
  strip.addEventListener("scroll", () => {
    if (strip.scrollLeft > 1) browsed = true;
    updateControls();
  }, { passive: true });
  const resize = new ResizeObserver(updateControls);
  resize.observe(strip);
  window.addEventListener("pagehide", event => { if (!event.persisted) resize.disconnect(); });
  strip.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>(".effect-open");
    if (!link) return;
    const links = [...strip.querySelectorAll<HTMLAnchorElement>(".effect-open")];
    const index = links.indexOf(link);
    const indexForKey: Partial<Record<string, number>> = {
      ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(links.length - 1, index + 1),
      Home: 0, End: links.length - 1,
    };
    const to = indexForKey[event.key];
    if (typeof to !== "number") return;
    event.preventDefault();
    links[to].focus({ preventScroll: true });
    links[to].scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  async function load() {
    const retryHadFocus = document.activeElement === retry;
    strip.setAttribute("aria-busy", "true");
    retry.disabled = true;
    let failed = false;
    try {
      const [{ skills, loadUnityCards, loadUrpCards }, { bindCardHeat, cardHeatBadge }] = await Promise.all([
        import("./gallery-items"), import("./card-heat"),
      ]);
      if (!heatBound) {
        heatBound = true;
        void bindCardHeat();
      }
      const draw = () => {
        const urp = results.get("urp") ?? [];
        const examples = termExamples(term, [...skills, ...(results.get("unity") ?? []), ...urp], urp, curated);
        const keepStart = !browsed && strip.scrollLeft <= 1;
        updateTermLinks(strip, examples, cardHeatBadge);
        section.hidden = !examples.length;
        if (keepStart && strip.scrollLeft > 1) strip.scrollTo({ left: 0, behavior: "instant" });
        updateControls();
      };
      draw();
      const loaders = { unity: loadUnityCards, urp: loadUrpCards };
      async function loadSource(source: "unity" | "urp") {
        if (results.has(source)) return;
        // Inferred URP examples can redirect across collections. For explicit examples
        // the visible keys are already known, so build metadata only for those cards.
        const prefix = source + ":";
        const ids = inferredUrp ? undefined : new Set(declared.filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)));
        try { results.set(source, await loaders[source](false, ids)); draw(); }
        catch { failed = true; }
      }
      await Promise.all(sources.map(loadSource));
      // An inferred URP case can be merged into a representative from another collection.
      if (inferredUrp && !sources.includes("unity") && results.get("urp")?.some(item =>
        item.kind === "scene" && item.terms?.includes(term.slug) && visibleKey("urp:" + item.id)?.startsWith("unity:")))
        await loadSource("unity");
    } catch { failed = true; }
    strip.setAttribute("aria-busy", "false");
    if (location.hash === "#" + section.id && !section.hidden && window.scrollY === 0)
      section.scrollIntoView({ block: "start" });
    notice.hidden = !failed;
    retry.disabled = false;
    if (failed) status.textContent = t("Some examples could not load.", "部分应用案例未能载入。");
    else if (retryHadFocus && (document.activeElement === document.body || document.activeElement === retry))
      strip.querySelector<HTMLAnchorElement>(".effect-open")?.focus({ preventScroll: true });
    restoreReturn();
  }
  retry.onclick = load;
  void load();
}

type TermExample = { key: string; item: GalleryItem; note?: string };

function termExamples(term: Term, items: GalleryItem[], urp: GalleryItem[], curated?: string[]) {
  const byKey = new Map(items.map(item => [item.collection + ":" + item.id, item]));
  const examples = new Map<string, TermExample>();
  const kernels = new Set<string>();
  function take(key: string) {
    const resolved = visibleKey(key);
    if (!resolved || examples.has(resolved)) return false;
    const item = byKey.get(resolved);
    if (!item) return false;
    const note = term.exampleNotes?.[key] ?? term.exampleNotes?.[resolved];
    examples.set(resolved, { key: resolved, item, note: note ? localized(note, lang) : undefined });
    if (item.collection === "urp" && item.kernel) kernels.add(item.kernel);
    return true;
  }
  if (curated) {
    for (const key of curated) take(key);
    return [...examples.values()];
  }
  for (const key of [...demoKeys(term), ...studyKeys(term)]) take(key);
  let extra = 0;
  for (const item of urp) {
    if (item.kind !== "scene" || !item.kernel || kernels.has(item.kernel) || !item.terms?.includes(term.slug)) continue;
    if (take("urp:" + item.id)) {
      kernels.add(item.kernel);
      if (++extra === 6) break;
    }
  }
  return [...examples.values()];
}

function updateTermLinks(strip: HTMLElement, examples: TermExample[], badge: (key: string) => string) {
  const keys = examples.map(example => example.key).join(",");
  if (strip.dataset.entries === keys) return;
  const focus = document.activeElement;
  const old = new Map([...strip.querySelectorAll<HTMLElement>(":scope > .term-case")].map(card => [card.dataset.key!, card]));
  for (const [i, { key, item, note }] of examples.entries()) {
    let card = old.get(key);
    if (!card) {
      card = document.createElement("article");
      card.className = "term-case effect-card";
      card.setAttribute("role", "listitem");
      card.dataset.key = key;
      card.dataset.caseId = item.id;
      card.dataset.collection = item.collection;
      card.dataset.kind = item.kind;
      const byline = creditByline(item.entry?.credit);
      card.innerHTML = `<a class="effect-open" href="${esc(item.href)}" title="${esc(localized(item.summary, lang))}"${item.clip ? ` data-clip="${esc(item.clip)}"` : ""}>
        <div class="thumb">${badge(key)}<img src="${esc(cardThumbnailURL(key,item.image))}" alt="" loading="lazy" decoding="async" width="320" height="180"></div>
        <div class="case-caption"><h3>${esc(effectHeading(localized(item.title, lang), item.tags, lang))}</h3>${byline ? `<p>${esc(byline)}</p>` : ""}${note ? `<p>${esc(note)}</p>` : ""}</div></a>`;
    }
    old.delete(key);
    if (strip.children[i] !== card) strip.insertBefore(card, strip.children[i] ?? null);
  }
  for (const card of old.values()) card.remove();
  strip.dataset.entries = keys;
  if (focus instanceof HTMLAnchorElement && strip.contains(focus) && document.activeElement !== focus)
    focus.focus({ preventScroll: true });
}
let activeDetail: Awaited<ReturnType<typeof import("./detail").renderDetail>> | undefined;
let releaseCatalogRuntime: (() => void) | undefined;
function catalogRoute(url: URL) {
  return url.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/^\/+|\/+$/g, "");
}
async function mountCatalogEffect(url: URL) {
  const path = catalogRoute(url);
  const urp = path === "effects";
  if (urp) {
    void import("./preview-modules").then(m => m.preparePreviewModules(undefined, true)).catch(() => {});
    const [{ urpEntries }, { renderDetail }] = await Promise.all([import("../urp/catalog"), import("./detail")]);
    const entry = urpEntries.find(item => item.id === url.searchParams.get("case"));
    if (!entry) return false;
    activeDetail = await renderDetail(entry, render);
    return true;
  }
  const entry = entries.find(e => e.slug === path && !e.independentPage);
  if (!entry) return false;
  preloadPreview("skills:" + entry.slug);
  const detailPromise = import("./detail");
  void import("./preview-modules").then(m => m.preparePreviewModules(entry.slug)).catch(() => {});
  activeDetail = await (await detailPromise).renderDetail(entry, render);
  return true;
}
function exposeCatalogAdapter() {
  if (window.parent === window || window.name !== "gamedev-detail-preview" || !activeDetail) return;
  const adapter: PreviewAdapter = {
    release() { releaseCatalogRuntime?.(); },
    park() {
      if (!activeDetail || document.documentElement.dataset.previewReady !== "true" ||
          new URL(location.href).searchParams.get("capture") === "1") return false;
      releaseCatalogRuntime = activeDetail.release;
      activeDetail.dispose(true);
      activeDetail = undefined;
      app.replaceChildren();
      return true;
    },
    canOpen(href: string) {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith(base) ||
          url.searchParams.get("lang") !== new URL(location.href).searchParams.get("lang") ||
          url.searchParams.get("capture") === "1") return false;
      const path = catalogRoute(url);
      if (path === "effects") return url.searchParams.get("collection") === "urp" &&
        !!url.searchParams.get("case") && listed("urp", url.searchParams.get("case")!);
      return entries.some(e => e.slug === path && !e.independentPage && listed("skills", path));
    },
    open(href: string) {
      if (!adapter.canOpen(href)) return false;
      const url = new URL(href, location.href);
      history.replaceState(history.state, "", url);
      void mountCatalogEffect(url).then(ok => {
        if (!ok) throw new Error("Unknown preview");
      }).catch(error => {
        console.error(error);
        render('<p class="text-intro" role="alert">' + esc(t("Preview unavailable. Reopen this effect to retry.", "预览暂时无法加载，请重新打开效果重试。")) + '</p>');
        markPreviewReady();
      });
      return true;
    },
  };
  registerPreviewAdapter(adapter);
}
if (!route) {
  const {showGallery} = await import("./browse");
  await showGallery(render, searchBox, termCard, stopCardPreview);
} else if (route === "effects") {
  if (await mountCatalogEffect(new URL(location.href))) {
    exposeCatalogAdapter();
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
  if (redirectUnlisted("skills", route)) {
    // The gallery explains the status of a saved link.
  } else if (entry && !entry.independentPage) {
    await mountCatalogEffect(new URL(location.href));
    exposeCatalogAdapter();
  } else {
    render(
      `<div class="text-intro"><h1>${t("Page not found", "页面不存在")}</h1><a class="jump" href="${base}">${t("Back to effects", "返回效果馆")} →</a></div>`,
    );
  }
}
