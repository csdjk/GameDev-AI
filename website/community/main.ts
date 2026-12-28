import { showCopyFeedback } from "../ui/feedback";
import { copyText } from "../clipboard";
import { localLanguage, translate } from "../language";
import { siteHeader } from "../ui/navigation";
import { bindBrowseBack } from "../catalog/navigation";
import { cases, kindName, localized } from "./cases";
import "./community.css";

const lang = localLanguage();
const t = (en: string, chinese: string) => translate(en, chinese, lang);
const repo = "https://github.com/csdjk/GameDev-AI";
const base = import.meta.env.BASE_URL;
const query = new URLSearchParams(location.search);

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

function catalogURL(filters: URLSearchParams) {
  const url = new URL(base, location.origin);
  url.searchParams.set("lang", lang);
  // Old list bookmarks and shared details use separate type, engine and tag fields.
  const search = filters.get("q");
  if (search) url.searchParams.set("q", search);
  const kind = filters.get("kind");
  if (kind && cases.some(entry => entry.kind === kind)) url.searchParams.append("tag", kind);
  for (const key of ["engine", "tag"]) {
    const value = filters.get(key);
    if (value) url.searchParams.append("tag", "community:" + value);
  }
  url.hash = "catalog";
  return url;
}

function detail(slug: string) {
  const entry = cases.find(e => e.slug === slug);
  if (!entry && (slug === "studio-hdr-regression" || slug === "gallery-cover-capture")) {
    location.replace(base + "?lang=" + lang + "#catalog");
    return;
  }
  const app = document.querySelector<HTMLElement>("#app")!;
  app.innerHTML = siteHeader("community", lang) + '<main id="main-content" class="community" tabindex="-1"></main>';
  const main = document.getElementById("main-content")!;
  const back = link("← " + t("Back to effects", "返回效果馆"), catalogURL(query).href, "back-link");
  bindBrowseBack(back, base, lang);
  main.append(back);
  if (!entry) {
    const title = t("Case not found", "未找到这个案例");
    document.title = title + " · GameDev-AI";
    main.append(el("h1", "", title));
    return;
  }
  document.title = localized(entry.title) + " · " + t("Effect library", "效果馆");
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
      const url = new URL(base, location.origin);
      url.search = new URLSearchParams({ lang, tag: "community:" + key }).toString();
      url.hash = "catalog";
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
  if (entry.coverURL) {
    const cover = el("img", "detail-cover");
    cover.alt = "";
    cover.src = entry.coverURL;
    cover.decoding = "async";
    layout.append(cover);
  }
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

const selected = query.get("case");
if (selected) detail(selected);
else location.replace(catalogURL(query).href);
