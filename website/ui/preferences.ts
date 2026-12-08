import type { Language } from "../language";

import { motionPreferenceKey as storageKey, readMotionPause } from "./motion-preference";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let paused = readMotionPause(storageKey);

export function uiMotionEnabled() {
  return !reducedMotion.matches && !paused;
}

function motionTitle(zh: boolean) {
  if (reducedMotion.matches) {
    return zh
      ? "已使用系统的减少动态效果设置"
      : "Reduced motion is enabled in your system settings";
  }
  if (uiMotionEnabled()) return zh ? "暂停界面动效" : "Pause interface motion";
  return zh ? "开启界面动效" : "Enable interface motion";
}

export function motionControl(lang: Language) {
  const zh = lang === "zh";
  return `<button type="button" id="ui-motion" class="gd-motion" data-lang="${lang}"
    aria-label="${zh ? "界面动效" : "Interface motion"}" title="${motionTitle(zh)}"
    aria-pressed="${uiMotionEnabled()}" aria-disabled="${reducedMotion.matches}">
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round">
      <path d="M3 8h6M2 12h5M3 16h6"/><circle cx="15.5" cy="12" r="5.5"/>
      <path class="gd-motion-off" d="m11 19 10-14"/>
    </svg><span>${zh ? "动效" : "Motion"}</span></button>`;
}

function syncMotion() {
  const state = uiMotionEnabled() ? "on" : "off";
  const changed = document.documentElement.dataset.uiMotion !== state;
  document.documentElement.dataset.uiMotion = state;
  const control = document.getElementById("ui-motion");
  if (control) {
    control.title = motionTitle(control.dataset.lang === "zh");
    control.setAttribute("aria-pressed", String(uiMotionEnabled()));
    control.setAttribute("aria-disabled", String(reducedMotion.matches));
  }
  if (changed) document.dispatchEvent(new Event("ui-motion-change"));
}

document.addEventListener("click", (event) => {
  if (
    !(event.target instanceof Element) ||
    !event.target.closest("#ui-motion") ||
    reducedMotion.matches
  )
    return;
  paused = !paused;
  try {
    if (paused) localStorage.setItem(storageKey, "off");
    else localStorage.removeItem(storageKey);
  } catch {
    /* Keep the preference for this page when storage is unavailable. */
  }
  syncMotion();
});

document.addEventListener("keydown", (event) => {
  if (
    event.defaultPrevented ||
    event.key !== "/" ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.repeat ||
    event.isComposing ||
    document.querySelector("dialog[open]")
  )
    return;
  if (
    event.target instanceof HTMLElement &&
    (event.target.isContentEditable ||
      event.target.closest(
        "input, textarea, select, [role=textbox], [role=slider]",
      ))
  )
    return;
  const field = document.querySelector<HTMLInputElement>(
    'input[type="search"]#search',
  );
  if (field && field.getClientRects().length && !field.disabled) {
    event.preventDefault();
    field.focus();
  }
});

function reloadPreference() {
  paused = readMotionPause(storageKey);
  syncMotion();
}
reducedMotion.addEventListener("change", syncMotion);
window.addEventListener("storage", (event) => {
  if (event.key === storageKey || event.key === null) reloadPreference();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) reloadPreference();
});
syncMotion();

// A document transition only explains a change of main section. Detail links,
// browser history and off-screen navigation retain their native behavior.
window.addEventListener("pageswap", (event: PageSwapEvent) => {
  if (!event.viewTransition) return;
  const destination = event.activation?.entry?.url;
  const links = document.querySelector<HTMLElement>(".gd-links");
  const item = destination && links && Array.from(links.querySelectorAll("a")).find(link => link.href === destination);
  if (!uiMotionEnabled() || !item || item.hasAttribute("aria-current") ||
      !links || links.getBoundingClientRect().bottom <= 0 ||
      event.activation?.navigationType === "traverse") {
    // A deliberate skip rejects ready even though navigation completes normally.
    void event.viewTransition.ready.catch(error => {
      if (error?.name !== "AbortError") throw error;
    });
    event.viewTransition.skipTransition();
  }
});
