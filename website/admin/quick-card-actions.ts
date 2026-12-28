import { base, lang, t, message } from "../catalog/data";
import { meadowKey } from "../catalog/field-presets";
import initialState, { curationUpdateEvent, type CurationUpdate } from "../catalog/curation-state";
import { galleryManagerURL } from "../ui/navigation";
import { createQuickCurationClient, QuickCurationError, type QuickCurationSnapshot } from "./quick-curation";
import "./quick-card-actions.css";

const cardSelector = ".effect-card[data-collection][data-case-id]:not([data-collection=community])";
const eye = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeOff = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a20 20 0 0 1-3 3.9M6.3 6.3A20 20 0 0 0 2 12s3.5 7 10 7a11 11 0 0 0 5.7-1.7M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

export function bindCardManagement(root: HTMLElement, stopPreview: (scope: HTMLElement) => void) {
  const hidden = new Set<string>(initialState.hidden);
  const knownCards: Record<string, unknown> = { ...((initialState as { cards?: Record<string, unknown> }).cards ?? {}) };
  const pending = new Set<string>();
  const lifetime = new AbortController();
  const notice = document.createElement("div");
  notice.className = "card-curation-notice";
  notice.setAttribute("role", "status");
  notice.setAttribute("aria-live", "polite");
  notice.hidden = true;
  const noticeText = document.createElement("span");
  const manage = document.createElement("a");
  manage.textContent = t("Manage", "管理");
  notice.append(noticeText, manage);
  document.body.append(notice);
  let noticeTimer = 0;

  function keyFor(card: HTMLElement) {
    return card.dataset.collection + ":" + card.dataset.caseId;
  }
  function paint(card: HTMLElement) {
    const key = keyFor(card);
    const unlisted = hidden.has(key), busy = pending.has(key);
    let controls = card.querySelector<HTMLElement>(":scope > .card-curation-controls");
    if (key === meadowKey && !unlisted) {
      controls?.remove();
      card.dataset.unlisted = "false";
      return;
    }
    if (!controls) {
      controls = document.createElement("div");
      controls.className = "card-curation-controls";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "card-curation-toggle";
      const badge = document.createElement("span");
      badge.className = "card-unlisted-label";
      badge.textContent = t("Unlisted", "已下架");
      controls.append(button, badge);
      card.append(controls);
    }
    const button = controls.querySelector<HTMLButtonElement>("button")!;
    const name = card.querySelector("h3")?.textContent ?? "";
    const label = busy ? t("Saving…", "保存中…") : unlisted ? t("Restore", "恢复上架") : t("Unlist", "下架");
    const title = unlisted
      ? message("Restore: {name}", { name }, "恢复上架：{name}", lang)
      : message("Unlist: {name}", { name }, "下架：{name}", lang);
    const markup = (unlisted ? eye : eyeOff) + "<span>" + label + "</span>";
    if (button.innerHTML !== markup) button.innerHTML = markup;
    button.disabled = busy;
    button.dataset.pending = String(busy);
    button.setAttribute("aria-busy", String(busy));
    button.setAttribute("aria-label", title);
    button.title = title;
    controls.querySelector<HTMLElement>(".card-unlisted-label")!.hidden = !unlisted;
    if (unlisted && card.dataset.unlisted !== "true") stopPreview(card);
    card.dataset.unlisted = String(unlisted);
  }
  function scan(scope: Element) {
    if (scope.matches(cardSelector)) paint(scope as HTMLElement);
    scope.querySelectorAll<HTMLElement>(cardSelector).forEach(paint);
  }
  function accept(snapshot: QuickCurationSnapshot) {
    hidden.clear();
    snapshot.hidden.forEach(key => hidden.add(key));
    scan(root);
  }
  function notify(text: string, key?: string, error = false) {
    window.clearTimeout(noticeTimer);
    noticeText.textContent = text;
    manage.href = galleryManagerURL(lang, key);
    notice.classList.toggle("is-error", error);
    notice.hidden = false;
    if (!error) noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 6000);
  }
  function failed(error: unknown, key?: string) {
    const reason = error instanceof QuickCurationError ? error.reason : "unavailable";
    const messages = {
      unavailable: t("Could not connect to the local editor. Please retry.", "无法连接本机管理服务，请重试。"),
      forbidden: t("Editing is available only on the local development server.", "请通过本机开发服务管理效果。"),
      conflict: t("Another window changed this entry. Please retry.", "另一个窗口刚修改了内容，请重试。"),
      locked: t("Another window is saving. Please retry shortly.", "另一个窗口正在保存，请稍后重试。"),
      invalid: t("The save could not be verified. Please retry.", "未能确认保存结果，请重试。"),
    };
    notify(messages[reason], key, true);
  }

  const client = createQuickCurationClient(base + "__admin/curation", accept);
  scan(root);
  const observer = new MutationObserver(records => {
    for (const record of records)
      for (const node of record.addedNodes)
        if (node instanceof Element) scan(node);
  });
  observer.observe(root, { childList: true, subtree: true });

  root.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(".card-curation-toggle");
    const card = button?.closest<HTMLElement>(cardSelector);
    if (!button || !card || !root.contains(card)) return;
    event.preventDefault();
    event.stopPropagation();
    const key = keyFor(card);
    if (pending.has(key)) return;
    const unlist = !hidden.has(key);
    const name = card.querySelector("h3")?.textContent ?? "";
    pending.add(key);
    paint(card);
    void client.setHidden(key, unlist).then(() => {
      notify(unlist
        ? message("Unlisted “{name}”. Saved locally.", { name }, "已下架「{name}」，已保存到本机。", lang)
        : message("Restored “{name}”. Saved locally.", { name }, "已恢复「{name}」，已保存到本机。", lang), key);
    }).catch(error => failed(error, key)).finally(() => {
      pending.delete(key);
      scan(root);
    });
  }, { signal: lifetime.signal });

  window.addEventListener(curationUpdateEvent, event => {
    const detail = (event as CustomEvent<CurationUpdate>).detail;
    if (!detail?.previous || !detail.next) return;
    const next = detail.next;
    const nextHidden = new Set(next.hidden);
    const nextCards: Record<string, unknown> = next.cards ?? {};
    // Keep the last visible overrides while their public projection is hidden.
    // A restored card edited in another tab must reload its new title/cover.
    const keys = new Set([...Object.keys(knownCards), ...Object.keys(nextCards)]);
    if ([...keys].some(key => !nextHidden.has(key) &&
      JSON.stringify(knownCards[key]) !== JSON.stringify(nextCards[key]))) return;
    for (const key of keys) {
      if (nextHidden.has(key)) continue;
      if (Object.hasOwn(nextCards, key)) knownCards[key] = nextCards[key];
      else delete knownCards[key];
    }
    event.preventDefault();
    // Refresh through the same queue as writes so a delayed HMR read cannot
    // replace the state of a newer successful click.
    void client.refresh().catch(error => failed(error));
  }, { signal: lifetime.signal });

  window.addEventListener("pageshow", event => {
    if (event.persisted) void client.refresh().catch(error => failed(error));
  }, { signal: lifetime.signal });
  window.addEventListener("pagehide", event => {
    if (!event.persisted) {
      observer.disconnect();
      lifetime.abort();
      window.clearTimeout(noticeTimer);
      notice.remove();
    }
  }, { signal: lifetime.signal });

  void client.refresh().catch(error => failed(error));
}
