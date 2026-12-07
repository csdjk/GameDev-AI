import "./feedback.css";

const copyTimers = new WeakMap<HTMLElement, number>();

export function clearCopyFeedback(button: HTMLElement) {
  const timer = copyTimers.get(button);
  if (timer === undefined) return;
  window.clearTimeout(timer);
  copyTimers.delete(button);
  button.querySelector(".gd-copy-feedback")?.remove();
  delete button.dataset.copyState;
}

/** Keep the button's accessible name, focus and width stable while reporting the actual clipboard result. */
export function showCopyFeedback(
  button: HTMLElement,
  copied: boolean,
  status: HTMLElement,
) {
  clearCopyFeedback(button);
  const zh = document.documentElement.lang.startsWith("zh");
  const label = copied
    ? zh
      ? "已复制"
      : "Copied"
    : zh
      ? "手动复制"
      : "Copy manually";
  const feedback = document.createElement("span");
  feedback.className = "gd-copy-feedback";
  feedback.setAttribute("aria-hidden", "true");
  if (copied) {
    feedback.innerHTML =
      '<svg viewBox="0 0 20 20" fill="none" focusable="false"><path pathLength="1" d="m3.5 10.2 4.2 4.2 8.9-9.1"/></svg>';
  }
  feedback.append(label);
  button.dataset.copyState = copied ? "success" : "manual";
  button.append(feedback);
  status.textContent = copied
    ? label
    : zh
      ? "文本已选中，请手动复制。"
      : "Text selected. Copy it manually.";
  copyTimers.set(
    button,
    window.setTimeout(() => clearCopyFeedback(button), 1600),
  );
}
