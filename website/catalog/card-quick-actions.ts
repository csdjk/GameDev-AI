import { esc, lang, t } from "./data";
import type { GalleryItem } from "./gallery-items";
import { hasEffectPrompt } from "./effect-delivery";
import { icon } from "../ui/action-icons";
import { copyText } from "../clipboard";
import { clearCopyFeedback, showCopyFeedback } from "../ui/feedback";
import { recordEffectCopy } from "./heat";
import "./card-quick-actions.css";

export const effectKey = (item: GalleryItem) => item.collection + ":" + item.id;
export function favoriteLabel(selected: boolean) {
  return selected ? t("Remove from favorites", "取消收藏") : t("Add to favorites", "收藏效果");
}
export function cardActions(item: GalleryItem) {
  const favorite = favoriteLabel(false);
  const copy = t("Copy prompt", "复制提示词");
  return `<div class="card-quick-actions"><button type="button" class="card-favorite gd-icon-action" aria-pressed="false" aria-label="${esc(favorite)}" title="${esc(favorite)}">${icon("star").outerHTML}</button>${hasEffectPrompt(item.collection,item.id,lang) ? `<button type="button" class="card-prompt-copy gd-icon-action prompt-copy-action" aria-label="${esc(copy)}" title="${esc(copy)}">${icon("copy").outerHTML}</button>` : ""}</div>`;
}
export function paintFavorite(button: HTMLButtonElement, selected: boolean) {
  const label = favoriteLabel(selected);
  button.setAttribute("aria-pressed", String(selected));
  button.setAttribute("aria-label", label); button.title = label;
}

function manualCopy(text: string, origin: HTMLButtonElement) {
  const dialog = document.createElement("dialog");
  dialog.className = "card-prompt-manual";
  dialog.setAttribute("aria-label", t("Copy prompt manually", "手动复制提示词"));
  const heading = document.createElement("h2");
  heading.textContent = t("Copy prompt manually", "手动复制提示词");
  const field = document.createElement("textarea");
  field.readOnly = true; field.value = text; field.setAttribute("aria-label", t("Prompt", "提示词"));
  const close = document.createElement("button");
  close.type = "button"; close.textContent = t("Close", "关闭");
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", () => { dialog.remove(); if (origin.isConnected) origin.focus({preventScroll:true}); }, {once:true});
  dialog.append(heading, field, close); document.body.append(dialog);
  dialog.showModal(); field.focus(); field.select();
}

/** The async ClipboardItem starts during the actual click (also supports Safari).
 * A denied clipboard uses the existing selection fallback; never count failed copies. */
export async function copyCardPrompt(item: GalleryItem, button: HTMLButtonElement, status: HTMLElement) {
  if (button.dataset.copyPending === "true") return;
  clearCopyFeedback(button);
  button.dataset.copyPending = "true"; button.setAttribute("aria-busy", "true");
  status.textContent = t("Preparing prompt…", "正在准备提示词…");
  const pending = import("./card-prompt").then(m => m.cardPrompt(item, lang));
  // Attach a rejection handler immediately even if the browser awaits permission.
  void pending.catch(() => {});
  try {
    let copied = false;
    if (window.isSecureContext && navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": pending.then(text => new Blob([text], {type:"text/plain"})) })]);
        copied = true;
      } catch { /* Browser may only support writeText. */ }
    }
    const prompt = await pending;
    if (!copied) copied = await copyText(prompt);
    if (copied) recordEffectCopy(effectKey(item));
    if (button.isConnected) showCopyFeedback(button, copied, status);
    else status.textContent = copied ? t("Copied", "已复制") : "";
    if (!copied) manualCopy(prompt, button);
  } catch (error) {
    console.warn("Could not copy effect prompt", error);
    status.textContent = t("Could not load the prompt. Try again.", "提示词加载失败，请重试。");
    if (button.isConnected) {
      button.dataset.copyError = "true";
      button.title = status.textContent;
      window.setTimeout(() => { delete button.dataset.copyError; button.title = t("Copy prompt", "复制提示词"); }, 2000);
    }
  } finally {
    delete button.dataset.copyPending; button.removeAttribute("aria-busy");
  }
}
