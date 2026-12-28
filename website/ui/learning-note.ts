import { translate, message, htmlLanguage, type Locale } from "../language";
import { icon } from "./action-icons";
import { createPreviewPopup, onPreviewHover } from "./preview-popups";
import { focusReadingControl, readingControls, type ReadingControl } from "./learning-parameters";
import "./learning-note.css";

export interface LearningCopy {
  what?: string;
  use: string;
  principle: string;
  example?: string;
  steps?: string[];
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
  pin(): boolean;
  close(restoreFocus?: boolean): void;
}
let active: OpenReader | undefined;
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
};

// Keep the reader outside the canvas and its clipped toolbar, including in fullscreen.
function floatReader(dialog: HTMLDialogElement, header: HTMLElement, host: HTMLElement, signal: AbortSignal) {
  const workspace = host.closest<HTMLElement>(".preview-workspace");
  const expanded = document.getElementById("expanded-preview");
  let x = 0, y = 0, maxX = 0, maxY = 0, gap = 12;
  let moved = false;
  let drag: { pointer: number; dx: number; dy: number } | undefined;

  function place(left: number, top: number) {
    x = Math.max(gap, Math.min(maxX, Math.round(left)));
    y = Math.max(gap, Math.min(maxY, Math.round(top)));
    dialog.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }
  function fit() {
    const width = document.documentElement.clientWidth;
    const roomX = width - dialog.offsetWidth;
    const roomY = window.innerHeight - dialog.offsetHeight;
    gap = Math.max(0, Math.min(12, roomX / 2, roomY / 2));
    maxX = roomX - gap;
    maxY = roomY - gap;
    // Center by default; a parameter link can move the reader beside the inspector.
    const left = roomX / 2;
    place(moved ? x : left, moved ? y : roomY / 2);
  }
  function syncLayer() {
    const layer = document.fullscreenElement ?? host.closest("dialog[open]") ?? document.body;
    if (dialog.parentElement !== layer) layer.append(dialog);
    if (!dialog.open) dialog.show();
    fit();
  }
  syncLayer();
  const size = new ResizeObserver(fit);
  size.observe(dialog);
  const layer = new MutationObserver(syncLayer);
  if (expanded) layer.observe(expanded, { attributes: true, attributeFilter: ["open"] });
  window.addEventListener("resize", fit, { signal });
  document.addEventListener("fullscreenchange", syncLayer, { signal });
  signal.addEventListener("abort", () => { size.disconnect(); layer.disconnect(); });

  header.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest("button")) return;
    event.preventDefault();
    header.setPointerCapture(event.pointerId);
    drag = { pointer: event.pointerId, dx: event.clientX - x, dy: event.clientY - y };
    header.classList.add("dragging");
  }, { signal });
  header.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.pointer) return;
    moved = true;
    place(event.clientX - drag.dx, event.clientY - drag.dy);
  }, { signal });
  // A fast title drag must not start a native fling that consumes the next tap.
  header.addEventListener("touchmove", event => {
    if (drag && event.cancelable) event.preventDefault();
  }, { passive: false, signal });
  header.addEventListener("lostpointercapture", event => {
    if (event.pointerId !== drag?.pointer) return;
    drag = undefined;
    header.classList.remove("dragging");
  }, { signal });
  header.addEventListener("keydown", event => {
    if (event.target !== header) return;
    const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
    if (!dx && !dy) return;
    event.preventDefault();
    moved = true;
    place(x + dx * 16, y + dy * 16);
  }, { signal });

  return (inspector: HTMLElement) => {
    // Use the resting position, even if the inspector is still sliding in.
    const parent = inspector.offsetParent;
    if (!parent || !inspector.offsetWidth) return false;
    const edge = parent.getBoundingClientRect().left + inspector.offsetLeft - dialog.offsetWidth - gap;
    if (edge < gap) return false;
    if (x > edge) { moved = true; place(edge, y); }
    return true;
  };
}

export function mountLearningReader(host: HTMLElement, lang: Locale, article: Article) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const previous = active?.host === host ? active : undefined;
  const reopen = previous?.key === article.key;
  const technical = previous?.dialog.querySelector("details")?.open ?? true;
  const scroll = previous?.body.scrollTop ?? 0;
  previous?.close(false);
  const trigger = element("button", "learning-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.title = article.kind === "term" ? t("Term guide", "术语说明")
    : article.kind === "tool" ? t("Tool guide", "工具说明") : t("Effect guide", "效果说明");
  trigger.setAttribute("aria-label", trigger.title);
  trigger.append(icon("info"));
  host.replaceChildren(trigger);

  function open(restore = false, hover = false) {
    if (active?.host === host) {
      if (active.pin()) active.dialog.querySelector<HTMLButtonElement>(".learning-close")!.focus({ preventScroll: true });
      else active.close();
      return;
    }
    active?.close(false);
    const inspector = article.kind === "term" ? null : document.querySelector<HTMLElement>(".preview-inspector");
    const dialog = element("dialog", "learning-reader");
    document.querySelector("dialog.learning-reader:not([open])")?.remove();
    dialog.lang = htmlLanguage(lang);
    dialog.id = "learning-reader";
    dialog.setAttribute("aria-labelledby", "learning-reader-title");
    const header = element("div", "learning-reader-head");
    header.tabIndex = 0;
    header.setAttribute("role", "group");
    header.title = t("Drag or use arrow keys to move", "拖动或使用方向键移动");
    header.setAttribute("aria-label", header.title);
    const heading = element("h2", "", article.title);
    heading.id = "learning-reader-title";
    const back = element("button", "learning-close");
    back.type = "button";
    back.setAttribute("aria-label", t("Close guide", "关闭说明"));
    back.title = back.getAttribute("aria-label")!;
    // Appending an already-open dialog can still autofocus its descendants.
    back.autofocus = !hover;
    back.append(icon("close"));
    header.append(heading, back);
    const body = element("div", "learning-reader-body");
    body.tabIndex = 0;
    dialog.append(header, body);
    const events = new AbortController();
    let fieldsChanged: MutationObserver | undefined;
    let current: LearningCopy | undefined;
    const popup = createPreviewPopup(host.closest<HTMLElement>(".preview-workspace"), () => close(false));

    function close(restoreFocus = true) {
      if (active?.dialog !== dialog) return;
      popup.release();
      events.abort();
      fieldsChanged?.disconnect();
      if (dialog.open) dialog.close();
      const transitions = dialog.getAnimations();
      if (transitions.length) void Promise.allSettled(transitions.map(t => t.finished)).then(() => dialog.remove());
      else dialog.remove();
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
        button.title = message("Show parameter · {label}", { label }, "定位参数 · {label}", lang);
        button.dataset.key = field.dataset.key ?? field.dataset.parameter ?? field.id;
        button.onclick = () => {
          if (!inspector) return;
          focusReadingControl(field, inspector);
          if (active?.dialog === dialog && (!inspector.contains(field) || !fitBeside(inspector))) close(false);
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
      section("use", article.kind === "tool" ? t("When to use it", "适合用在哪") :
        article.kind === "term" ? t("In practice", "开发中怎么用") : t("When to use it", "适用场景"), copy.use);
      section("try", t("Try it", "试一下"), copy.tryIt);
      section("comparison", t("Often confused", "容易混淆"), copy.comparison);
      const details = element("details", "learning-technical");
      details.open = restoreTechnical;
      details.append(element("summary", "", article.kind === "term" ? t("How it works", "工作原理") : t("How it works", "实现原理")), paragraph("principle", copy.principle));
      const extras = (copy.controls ?? []).filter(({ label }) => targets.has(label) && !linked.has(label));
      if (extras.length) {
        const row = element("div", "learning-links");
        for (const { label } of extras) row.append(link(label));
        fragment.append(row);
      }
      fragment.append(details);
      section("example", t("A project example", "项目中的例子"), copy.example);
      if (copy.steps?.length) {
        const practice = element("section", "learning-section");
        const list = element("ol");
        for (const step of copy.steps) list.append(element("li", "", step));
        practice.append(element("h3", "", t("Put it into practice", "落地步骤")), list);
        fragment.append(practice);
      }
      body.replaceChildren(fragment);
      body.scrollTop = offset;
    }
    async function read() {
      try {
        const copy = await article.read();
        if (active?.dialog !== dialog) return;
        current = article.summary ? { ...copy, what: article.summary } : copy;
        render(current, !restore || technical, restore ? scroll : 0);
      } catch {
        if (active?.dialog !== dialog) return;
        const error = element("p", "", t("The guide could not be loaded.", "说明暂时无法加载。"));
        const reload = element("button", "learning-reload", t("Reload page", "重新加载"));
        reload.type = "button";
        reload.onclick = () => location.reload();
        body.replaceChildren(error, reload);
      }
    }
    popup.activate();
    active = { host, key: article.key, dialog, body, close, pin: popup.pin };
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", dialog.id);
    body.append(element("p", "", t("Loading guide…", "正在加载说明…")));
    // A non-modal hover preview must not run dialog.show()'s autofocus steps.
    if (hover) {
      dialog.open = true;
      popup.preview(trigger, dialog);
    }
    const fitBeside = floatReader(dialog, header, host, events.signal);
    back.onclick = () => close();
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const modal = (event.target as Element)?.closest?.(":modal");
      if (modal && !modal.contains(dialog)) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }, { capture: true, signal: events.signal });
    dialog.addEventListener("keydown", event => event.stopPropagation());
    for (const name of ["pointerdown", "pointermove", "pointerup", "wheel"] as const)
      dialog.addEventListener(name, event => event.stopPropagation(), { passive: true, signal: events.signal });
    window.addEventListener("pagehide", () => close(false), { signal: events.signal });
    window.addEventListener("popstate", () => close(false), { signal: events.signal });
    if (inspector) {
      // A study can finish creating its editors while the guide is already open.
      fieldsChanged = new MutationObserver(records => {
        if (current && records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
          node instanceof Element && (node.matches("input,select") || node.querySelector("input,select"))))) {
          render(current, dialog.querySelector("details")?.open ?? true, body.scrollTop);
        }
      });
      fieldsChanged.observe(inspector.closest(".workspace") ?? inspector, { childList: true, subtree: true });
    }
    void read();
  }
  trigger.onclick = () => open();
  if (article.kind !== "term") onPreviewHover(trigger, () => open(false, true));
  if (reopen) open(true);
  return () => { if (active?.host === host) active.close(false); trigger.remove(); };
}
