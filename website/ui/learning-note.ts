import type { Language } from "../language";
import { icon } from "./action-icons";
import { focusReadingControl, readingControls, type ReadingControl } from "./learning-parameters";
import "./learning-note.css";

export interface LearningCopy {
  what?: string;
  use: string;
  principle: string;
  tryIt?: string;
  comparison?: string;
  controls?: ReadingControl[];
}
interface Article {
  key: string;
  title: string;
  summary?: string;
  kind?: "effect" | "tool" | "term";
  read(): LearningCopy | Promise<LearningCopy>;
}
interface OpenReader {
  host: HTMLElement;
  key: string;
  dialog: HTMLDialogElement;
  body: HTMLElement;
  close(restoreFocus?: boolean): void;
}
let active: OpenReader | undefined;
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
};

export function mountLearningReader(host: HTMLElement, lang: Language, article: Article) {
  const zh = lang === "zh";
  const previous = active?.host === host ? active : undefined;
  const reopen = previous?.key === article.key;
  const technical = previous?.dialog.querySelector("details")?.open ?? false;
  const scroll = previous?.body.scrollTop ?? 0;
  previous?.close(false);
  const trigger = element("button", "learning-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.title = article.kind === "term" ? (zh ? "术语说明" : "Term guide")
    : article.kind === "tool" ? (zh ? "工具说明" : "Tool guide") : (zh ? "效果说明" : "Effect guide");
  trigger.setAttribute("aria-label", trigger.title);
  trigger.append(icon("info"));
  host.replaceChildren(trigger);

  function open(restore = false) {
    if (active?.host === host) { active.close(); return; }
    active?.close(false);
    const inspector = article.kind === "term" ? null : document.querySelector<HTMLElement>(".preview-inspector");
    const dialog = element("dialog", "learning-reader");
    // Keep a pre-existing desktop scrollbar gutter when the page is locked.
    dialog.classList.toggle("preserve-page-gutter", window.innerWidth > document.documentElement.clientWidth);
    dialog.lang = zh ? "zh-CN" : "en";
    dialog.id = "learning-reader";
    dialog.setAttribute("aria-labelledby", "learning-reader-title");
    const header = element("div", "learning-reader-head");
    const heading = element("h2", "", article.title);
    heading.id = "learning-reader-title";
    const back = element("button", "learning-close");
    back.type = "button";
    back.setAttribute("aria-label", zh ? "关闭说明" : "Close guide");
    back.title = back.getAttribute("aria-label")!;
    back.autofocus = true;
    back.append(icon("close"));
    header.append(heading, back);
    const body = element("div", "learning-reader-body");
    body.tabIndex = 0;
    dialog.append(header, body);
    const events = new AbortController();
    let fieldsChanged: MutationObserver | undefined;
    let current: LearningCopy | undefined;

    function close(restoreFocus = true) {
      if (active?.dialog !== dialog) return;
      events.abort();
      fieldsChanged?.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
      active = undefined;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
    }
    function render(copy: LearningCopy, restoreTechnical: boolean, offset: number) {
      const text = [copy.what, copy.use, copy.tryIt, copy.principle].join("\n");
      const targets = inspector ? readingControls(inspector, copy.controls, text) : new Map<string, HTMLInputElement | HTMLSelectElement>();
      const linked = new Set<string>();
      const fragment = document.createDocumentFragment();
      function link(label: string) {
        const field = targets.get(label)!;
        const button = element("button", "learning-jump", label);
        button.type = "button";
        button.title = (zh ? "定位参数 · " : "Show parameter · ") + label;
        button.dataset.key = field.dataset.key ?? field.dataset.parameter ?? field.id;
        button.onclick = () => {
          close(false);
          if (inspector) focusReadingControl(field, inspector);
        };
        linked.add(label);
        return button;
      }
      const labels = [...targets.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
      const escaped = labels.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      const expression = labels.length ? new RegExp(escaped.map((pattern, index) =>
        /^[a-z0-9]/i.test(labels[index]) && /[a-z0-9]$/i.test(labels[index]) ? "\\b" + pattern + "\\b" : pattern).join("|"), "gu") : null;
      function paragraph(part: string, value: string) {
        const p = element("p");
        p.dataset.reading = part;
        let start = 0;
        if (expression) for (const match of value.matchAll(expression)) {
          p.append(value.slice(start, match.index), link(match[0]));
          start = match.index! + match[0].length;
        }
        p.append(value.slice(start));
        return p;
      }
      function section(part: string, label: string, value?: string) {
        if (!value) return;
        const node = element("section", "learning-section");
        node.append(element("h3", "", label), paragraph(part, value));
        fragment.append(node);
      }
      if (copy.what) fragment.append(paragraph("what", copy.what));
      section("use", article.kind === "tool" ? (zh ? "适合用在哪" : "When to use it") :
        article.kind === "term" ? (zh ? "开发中怎么用" : "In practice") : (zh ? "适用场景" : "When to use it"), copy.use);
      section("try", zh ? "试一下" : "Try it", copy.tryIt);
      section("comparison", zh ? "容易混淆" : "Often confused", copy.comparison);
      const details = element("details", "learning-technical");
      details.open = restoreTechnical;
      details.append(element("summary", "", article.kind === "term" ? (zh ? "工作原理" : "How it works") : (zh ? "实现原理" : "How it works")), paragraph("principle", copy.principle));
      const extras = (copy.controls ?? []).filter(({ label }) => targets.has(label) && !linked.has(label));
      if (extras.length) {
        const row = element("div", "learning-links");
        for (const { label } of extras) row.append(link(label));
        fragment.append(row);
      }
      fragment.append(details);
      body.replaceChildren(fragment);
      body.scrollTop = offset;
    }
    async function read() {
      try {
        const copy = await article.read();
        if (active?.dialog !== dialog) return;
        current = article.summary ? { ...copy, what: article.summary } : copy;
        render(current, restore && technical, restore ? scroll : 0);
      } catch {
        if (active?.dialog !== dialog) return;
        const error = element("p", "", zh ? "说明暂时无法加载。" : "The guide could not be loaded.");
        const reload = element("button", "learning-reload", zh ? "重新加载" : "Reload page");
        reload.type = "button";
        reload.onclick = () => location.reload();
        body.replaceChildren(error, reload);
      }
    }
    active = { host, key: article.key, dialog, body, close };
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", dialog.id);
    body.append(element("p", "", zh ? "正在加载说明…" : "Loading guide…"));
    document.body.append(dialog);
    dialog.showModal();
    back.onclick = () => close();
    dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
    function onBackdrop(event: MouseEvent) {
      if (event.target !== dialog) return false;
      const r = dialog.getBoundingClientRect();
      return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
    }
    let pressedBackdrop = false;
    dialog.addEventListener("pointerdown", event => { pressedBackdrop = onBackdrop(event); });
    dialog.addEventListener("click", event => {
      if (pressedBackdrop && onBackdrop(event)) close();
    });
    // Page shortcuts must not change the preview while reading.
    dialog.addEventListener("keydown", event => event.stopPropagation());
    window.addEventListener("pagehide", () => close(false), { signal: events.signal });
    window.addEventListener("popstate", () => close(false), { signal: events.signal });
    if (inspector) {
      // A study can finish creating its editors while the guide is already open.
      fieldsChanged = new MutationObserver(records => {
        if (current && records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
          node instanceof Element && (node.matches("input,select") || node.querySelector("input,select"))))) {
          render(current, dialog.querySelector("details")?.open ?? false, body.scrollTop);
        }
      });
      fieldsChanged.observe(inspector.closest(".workspace") ?? inspector, { childList: true, subtree: true });
    }
    void read();
  }
  trigger.onclick = () => open();
  if (reopen) open(true);
}
