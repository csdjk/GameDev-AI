import { bindCardLight } from "../ui/card-light";
import { captureLayout } from "../ui/motion";
import { watchSearch } from "../search-input";
import { showCopyFeedback } from "../ui/feedback";
import { copyText } from "../clipboard";
import { localLanguage, translate, translateDocument, message, type Locale } from "../language";
import { siteHeader } from "../ui/navigation";
import { rememberListPosition } from "../catalog/navigation";
import covers from "virtual:community-covers";
import "./community.css";

bindCardLight(document.body);

type LocalText = string | Partial<Record<Locale, string>>;
const kinds = {
  shader: ["Shader / material", "着色器 / 材质"],
  vfx: ["Visual effect", "视觉特效"],
  tool: ["Tool", "开发工具"],
  plugin: ["Plugin", "插件"],
  workflow: ["Workflow", "工作流程"],
  other: ["Other", "其他"],
} as const;

interface Manifest {
  title: LocalText;
  summary: LocalText;
  usage?: LocalText;
  kind?: keyof typeof kinds;
  author?: { name: string; url?: string };
  license?: string;
  source: string;
  demo?: string;
  cover?: string;
  engines?: string[];
  tags?: string[];
}

const lang = localLanguage();
const zh = lang === "zh";
const t = (en: string, chinese: string) => translate(en, chinese, lang);
const repo = "https://github.com/csdjk/GameDev-AI";
const base = import.meta.env.BASE_URL;
const listTitle = t("Community library", "社区案例库");
const localized = (value: LocalText) => {
  if (typeof value === "string") return translateDocument(value, lang);
  const direct = value[lang];
  if (direct) return direct;
  return translateDocument(value.en || value.zh || Object.values(value).find(Boolean) || "", lang);
};
const textVariants = (value: LocalText) => typeof value === "string" ? [value] : Object.values(value);
const kindName = (kind: keyof typeof kinds) => t(kinds[kind][0], kinds[kind][1]);
const byName = new Intl.Collator(lang, { sensitivity: "base", numeric: true }).compare;

const manifests = import.meta.glob<Manifest>("../../community/cases/*/case.json", {
  eager: true, import: "default",
});
const cases = Object.entries(manifests).map(([path, data]) => {
  const dir = path.slice(0, path.lastIndexOf("/"));
  const slug = dir.slice(dir.lastIndexOf("/") + 1);
  const coverURL = data.cover && Object.hasOwn(covers, slug) ? covers[slug] : undefined;
  const { kind = "other", engines = [], tags = [] } = data;
  const licenseLabel = data.license ?? (data.source === "." ? t("Repository MIT (original code)", "本仓库 MIT（原创代码）") : undefined);
  const terms = [slug, ...textVariants(data.title), ...textVariants(data.summary), data.author?.name,
    kind, ...kinds[kind], kindName(kind), localized(data.title), localized(data.summary), licenseLabel, ...engines, ...tags].join(" ").normalize("NFKC").toLowerCase();
  return { ...data, kind, engines, tags, slug, coverURL, terms, licenseLabel };
}).sort((a, b) => byName(localized(a.title), localized(b.title)));
type Entry = typeof cases[number];

document.documentElement.lang = zh ? "zh-CN" : lang;
const app = document.querySelector<HTMLElement>("#app")!;
app.innerHTML = siteHeader("community", lang) + '<main id="main-content" class="community" tabindex="-1"></main>';
const main = document.getElementById("main-content")!;


function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(label: string, href: string, cls = "", external = false) {
  const a = el("a", cls, label);
  a.href = href;
  if (external) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
  return a;
}

function safeHTTPS(raw?: string) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* Incomplete URLs have no link. */ }
}

function listURL(slug?: string) {
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.set("lang", lang);
  if (slug) url.searchParams.set("case", slug);
  else url.searchParams.delete("case");
  return url.pathname + url.search;
}

function subject(entry: Entry, cls: string) {
  if (!entry.coverURL) return null;
  const img = el("img", cls);
  img.alt = "";
  img.src = entry.coverURL;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function card(entry: Entry) {
  const anchor = link("", listURL(entry.slug), "library-card");
  const copy = el("div", "card-copy");
  const meta = el("div", "card-meta");
  meta.append(el("span", "kind", kindName(entry.kind)));
  if (entry.engines.length) meta.append(el("span", "", entry.engines.join(" / ")));
  const h = el("h2", "", localized(entry.title));
  copy.append(meta, h, el("p", "", localized(entry.summary)));
  const byline = [entry.author?.name, entry.licenseLabel].filter(Boolean).join(" · ");
  if (byline) copy.append(el("small", "card-byline", byline));
  const img = subject(entry, "card-cover");
  if (img) anchor.append(img);
  anchor.append(copy);
  const arrow = el("span", "card-arrow", "→");
  arrow.setAttribute("aria-hidden", "true");
  anchor.append(arrow);
  return anchor;
}

function dropdown(caption: string, all: string, options: [string, string][]) {
  const label = el("label", "filter-field");
  const control = el("select");
  control.setAttribute("aria-label", caption);
  label.append(el("span", "filter-label", caption), control);
  control.add(new Option(all, ""));
  for (const [key, name] of options) control.add(new Option(name, key));
  return { label, control };
}

function list() {
  document.title = listTitle + " · GameDev-AI";
  const hero = el("div", "library-hero");
  const heading = el("div");
  heading.append(el("h1", "", listTitle), el("p", "", t(
    "Explore game development tools, effects and plugins shared by developers.",
    "查找开发者分享的游戏开发工具、材质特效与插件。",
  )));
  hero.append(heading, link(t("Contribute a case", "贡献案例"), base + "contribute/?lang=" + lang, "library-button primary"));

  const search = el("input");
  search.type = "search";
  search.id = "search";
  search.autocomplete = "off";
  search.placeholder = t("Name, author or keyword", "搜索案例、作者或关键词");
  search.setAttribute("aria-keyshortcuts", "/");
  const searchLabel = el("label", "filter-field search-field");
  searchLabel.append(el("span", "filter-label", t("Search", "搜索")), search);
  const usedKinds = new Set(cases.map(c => c.kind));
  const kind = dropdown(t("Type", "类别"), t("All types", "全部类别"), Object.keys(kinds)
    .filter(k => usedKinds.has(k as keyof typeof kinds))
    .map(k => [k, kindName(k as keyof typeof kinds)]));
  const values = (get: (entry: Entry) => string[]) => Array.from(new Set(cases.flatMap(get)))
    .sort(byName).map(v => [v, v] as [string, string]);
  const engine = dropdown(t("Engine / runtime", "引擎 / 运行环境"), t("All engines", "全部引擎"), values(e => e.engines));
  const tag = dropdown(t("Tag", "标签"), t("All tags", "全部标签"), values(e => e.tags));
  const form = el("form", "library-filters");
  form.setAttribute("role", "search");
  form.append(searchLabel, kind.label, engine.label, tag.label);
  form.onsubmit = event => event.preventDefault();

  const controls = { q: search, kind: kind.control, engine: engine.control, tag: tag.control };
  const initial = new URLSearchParams(location.search);
  for (const [key, control] of Object.entries(controls)) control.value = initial.get(key) || "";
  // Hide dimensions whose every choice returns the entire library.
  function canNarrow(entries: string[][]) {
    const first = new Set(entries[0]);
    return entries.some(row => row.length !== first.size || row.some(value => !first.has(value)));
  }
  const facets = [
    { ...kind, useful: canNarrow(cases.map(c => [c.kind])) },
    { ...engine, useful: canNarrow(cases.map(c => c.engines)) },
    { ...tag, useful: canNarrow(cases.map(c => c.tags)) },
  ];
  const toolbar = el("div", "results-toolbar");
  const count = el("p");
  count.setAttribute("role", "status");
  const clear = el("button", "text-action", t("Clear filters", "清除筛选"));
  clear.type = "button";
  toolbar.append(count, clear);
  const grid = el("div", "library-grid");
  const cards = new Map<string, HTMLAnchorElement>();
  let shown: Entry[] | undefined;
  function render() {
    const url = new URL(location.href);
    for (const [key, control] of Object.entries(controls)) {
      if (control.value) url.searchParams.set(key, control.value);
      else url.searchParams.delete(key);
    }
    if (location.href !== url.href) history.replaceState(history.state, "", url);
    for (const facet of facets) facet.label.hidden = !facet.useful && !facet.control.value;
    const words = search.value.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const found = cases.filter(c => (!kind.control.value || c.kind === kind.control.value)
      && (!engine.control.value || c.engines.includes(engine.control.value))
      && (!tag.control.value || c.tags.includes(tag.control.value))
      && words.every(word => c.terms.includes(word)));
    clear.hidden = !Object.values(controls).some(c => c.value);
    count.textContent = message(found.length === 1 ? "{count} case" : "{count} cases",
      { count: found.length }, "{count} 个案例", lang);
    const nodes = found.map(entry => {
      let node = cards.get(entry.slug);
      if (!node) { node = card(entry); cards.set(entry.slug, node); }
      node.href = listURL(entry.slug);
      return node;
    });
    if (shown && found.length === shown.length && found.every((entry, i) => entry === shown![i])) return;
    shown = found;
    const finishMotion = captureLayout(grid, ".library-card");
    grid.replaceChildren(...nodes);
    if (!found.length) grid.append(el("p", "empty-state", t(
      "No matching cases. Try another keyword or clear the filters.",
      "没有找到匹配的案例。可以更换关键词或清除筛选。",
    )));
    finishMotion();
  }
  watchSearch(search, render);
  for (const field of [kind, engine, tag]) field.control.onchange = render;
  clear.onclick = () => { for (const c of Object.values(controls)) c.value = ""; render(); search.focus(); };
  main.append(hero, form, toolbar, grid);
  render();
  rememberListPosition(grid, "a.library-card");
}

function detail(slug: string) {
  const entry = cases.find(e => e.slug === slug);
  const back = link(t("← Community library", "← 返回社区案例库"), listURL(), "back-link");
  const origin = history.state?.communitySource || document.referrer;
  if (origin) {
    const previous = new URL(origin);
    const destination = new URL(back.href);
    if (!previous.searchParams.has("lang")) previous.searchParams.set("lang", lang);
    previous.searchParams.sort();
    destination.searchParams.sort();
    if (previous.origin === destination.origin && previous.pathname === destination.pathname && previous.search === destination.search) {
      history.replaceState({ ...history.state, communitySource: previous.href }, "");
      back.addEventListener("click", event => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || history.length < 2) return;
        event.preventDefault();
        history.back();
      });
    }
  }
  main.append(back);
  if (!entry) {
    const title = t("Case not found", "未找到这个案例");
    document.title = title + " · GameDev-AI";
    main.append(el("h1", "", title));
    return;
  }
  document.title = localized(entry.title) + " · " + listTitle;
  const layout = el("article", "case-detail");
  const intro = el("section", "case-intro");
  intro.append(el("p", "kind", kindName(entry.kind)), el("h1", "", localized(entry.title)), el("p", "lede", localized(entry.summary)));
  const meta = el("dl", "case-meta");
  const licenseSource = entry.source === "." ? repo + "/blob/main/LICENSE" : safeHTTPS(entry.source);
  for (const [name, value, href] of [
    [t("Author", "原作者"), entry.author?.name, safeHTTPS(entry.author?.url)],
    [t("Engine / runtime", "引擎 / 运行环境"), entry.engines.join(" / ")],
    [t("License", "许可证"), entry.licenseLabel ?? t("See upstream project", "见原项目"),
      entry.license ? undefined : licenseSource],
  ]) {
    if (!value) continue;
    const dd = el("dd");
    if (href) dd.append(link(value, href, "", true));
    else dd.textContent = value;
    meta.append(el("dt", "", name), dd);
  }
  intro.append(meta);
  if (entry.tags.length) {
    const tags = el("div", "case-tags");
    for (const key of entry.tags) {
      const url = new URL(base + "community/", location.origin);
      url.search = new URLSearchParams({lang, tag: key}).toString();
      tags.append(link(key, url.href));
    }
    intro.append(tags);
  }
  const buttons = el("div", "case-actions");
  const source = entry.source === "." ? repo + "/tree/main/community/cases/" + encodeURIComponent(slug) : safeHTTPS(entry.source);
  if (source) buttons.append(link(t("View source ↗", "查看源码 ↗"), source, "library-button primary", true));
  const demo = safeHTTPS(entry.demo);
  if (demo) buttons.append(link(t("Open demo ↗", "查看演示 ↗"), demo, "library-button", true));
  intro.append(buttons);
  layout.append(intro);
  const cover = subject(entry, "detail-cover");
  if (cover) layout.append(cover);
  const instructions = el("section", "usage");
  const usage = entry.usage ? localized(entry.usage) : "";
  if (usage) instructions.append(el("h2", "", t("How to use", "使用方法")));
  const copyStatus = el("span", "gd-copy-announcement");
  copyStatus.setAttribute("role", "status");
  instructions.append(copyStatus);
  for (const [i, part] of usage.split(/^```[^\n]*$/gm).entries()) {
    if (!part.trim()) continue;
    if (i % 2 === 0) {
      for (const paragraph of part.trim().split(/\n\s*\n/))
        instructions.append(el("p", "usage-block", paragraph));
    } else {
      const block = el("div", "usage-code");
      const pre = el("pre");
      const code = el("code", "", part.replace(/^\r?\n/, "").trimEnd());
      const copy = el("button", "text-action", t("Copy code", "复制代码"));
      copy.type = "button";
      copy.onclick = async () => {
        const copied = await copyText(code.textContent || "");
        if (!copied) {
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(code);
          selection?.removeAllRanges();
          selection?.addRange(range);
        }
        showCopyFeedback(copy, copied, copyStatus);
      };
      pre.append(code);
      block.append(copy, pre);
      instructions.append(block);
    }
  }
  const edit = repo + "/edit/main/community/cases/" + encodeURIComponent(slug) + "/case.json";
  instructions.append(link(t("Edit this case on GitHub ↗", "在 GitHub 改进此案例 ↗"), edit, "back-link", true));
  main.append(layout, instructions);
}

const selected = new URLSearchParams(location.search).get("case");
if (selected) detail(selected);
else list();
