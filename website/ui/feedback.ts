import { translate } from "../language";
import "./feedback.css";

const copyTimers = new WeakMap<HTMLElement, number>();

export function clearCopyFeedback(button: HTMLElement) {
  const timer = copyTimers.get(button);
  if (timer === undefined) return;
  window.clearTimeout(timer);
  copyTimers.delete(button);
  button.querySelector(".gd-copy-feedback")?.remove();
  delete button.dataset.copyState;
  delete button.dataset.copyLeaving;
}

/** Keep the button's accessible name, focus and width stable while reporting the actual clipboard result. */
export function showCopyFeedback(
  button: HTMLElement,
  copied: boolean,
  status: HTMLElement,
) {
  const state = copied ? "success" : "manual";
  let feedback = button.querySelector<HTMLElement>(".gd-copy-feedback");
  if (!feedback || button.dataset.copyState !== state) {
    clearCopyFeedback(button);
    feedback = null;
  } else {
    window.clearTimeout(copyTimers.get(button));
    delete button.dataset.copyLeaving;
  }
  const label = copied ? translate("Copied", "已复制") : translate("Copy manually", "手动复制");
  if (!feedback) {
    feedback = document.createElement("span");
    feedback.className = "gd-copy-feedback";
    feedback.setAttribute("aria-hidden", "true");
    if (copied) {
      feedback.innerHTML =
        '<svg viewBox="0 0 20 20" fill="none" focusable="false"><path pathLength="1" d="m3.5 10.2 4.2 4.2 8.9-9.1"/></svg>';
    }
    if (button.classList.contains("prompt-copy-action")) {
      if (!copied) feedback.innerHTML =
        '<svg viewBox="0 0 20 20" fill="none" focusable="false"><path d="M10 4v7m0 4v.2"/></svg>';
    } else feedback.append(label);
    button.dataset.copyState = state;
    button.append(feedback);
  }
  status.textContent = copied ? label : translate("Text selected. Copy it manually.", "文本已选中，请手动复制。");
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.dataset.copyLeaving = "";
      const fade = feedback!.getAnimations().find(animation => "transitionProperty" in animation && animation.transitionProperty === "opacity");
      if (!fade) { clearCopyFeedback(button); return; }
      const finish = () => {
        if (button.hasAttribute("data-copy-leaving") && button.contains(feedback)) clearCopyFeedback(button);
      };
      void fade.finished.then(finish, finish);
    }, 1500),
  );
}
