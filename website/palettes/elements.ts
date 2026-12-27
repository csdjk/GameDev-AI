import { copyText, offerManualCopy } from "../clipboard";
import { message, translate as t } from "../language";
import { icon } from "../ui/action-icons";
import { showCopyFeedback } from "../ui/feedback";
import type { Caption } from "./studies";

export const text = ([en, zh]: Caption) => t(en, zh);
export const retryLabel = t("Image unavailable. Retry", "图片加载失败，点击重试");
export const issueNumber = (number: number) => message("Issue {n}", { n: String(number).padStart(2, "0") }, "第 {n} 期");

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", value?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value) node.textContent = value;
  return node;
}

export function button(cls: string, label: string) {
  const node = el("button", cls);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.title = label;
  return node;
}

export function manualField() {
  const field = el("textarea", "palette-manual");
  field.readOnly = true;
  field.hidden = true;
  field.rows = 1;
  field.setAttribute("aria-label", t("Copy manually", "手动复制"));
  return field;
}

export async function copy(trigger: HTMLButtonElement, value: string, manual: HTMLTextAreaElement, status: HTMLElement) {
  const copied = await copyText(value);
  offerManualCopy(manual, value, copied);
  showCopyFeedback(trigger, copied, status);
}

export function panel(host: HTMLElement, cls: string, title: string) {
  const dialog = el("dialog", "palette-panel " + cls);
  dialog.setAttribute("aria-label", title);
  const body = el("div", "palette-panel-body");
  const header = el("header");
  const close = button("panel-close", t("Close", "关闭"));
  close.append(icon("close"));
  close.onclick = () => dialog.close();
  header.append(el("h2", "", title), close);
  const status = el("span", "gd-copy-announcement");
  status.setAttribute("role", "status");
  body.append(header, status);
  dialog.append(body);
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.onclose = () => dialog.remove();
  host.append(dialog);
  return { dialog, body, status };
}
