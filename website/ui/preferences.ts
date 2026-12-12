import { translate, localLanguage, normalizeLocale, type Locale } from "../language";

import { motionPreferenceKey as storageKey, readMotionPause } from "./motion-preference";
import "./motion";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let paused = readMotionPause(storageKey);

export function uiMotionEnabled() {
  return !reducedMotion.matches && !paused;
}

function motionTitle(locale: Locale) {
  if (reducedMotion.matches)
    return translate("Reduced motion is enabled in your system settings", "已使用系统的减少动态效果设置", locale);
  return uiMotionEnabled()
    ? translate("Pause interface motion", "暂停界面动效", locale)
    : translate("Enable interface motion", "开启界面动效", locale);
}

export function motionControl(lang: Locale) {
  return `<button type="button" id="ui-motion" class="gd-motion" data-lang="${lang}"
    aria-label="${translate("Interface motion", "界面动效", lang)}" title="${motionTitle(lang)}"
    aria-pressed="${uiMotionEnabled()}" aria-disabled="${reducedMotion.matches}">
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 8h6M2 12h5M3 16h6"/><circle cx="15.5" cy="12" r="5.5"/>
      <path class="gd-motion-off" d="m11 19 10-14"/>
    </svg><span>${translate("Motion", "动效", lang)}</span></button>`;
}

function syncMotion() {
  const state = uiMotionEnabled() ? "on" : "off";
  const changed = document.documentElement.dataset.uiMotion !== state;
  document.documentElement.dataset.uiMotion = state;
  const control = document.getElementById("ui-motion");
  if (control) {
    control.title = motionTitle(normalizeLocale(control.dataset.lang) ?? localLanguage());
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
    'input[type="search"][aria-keyshortcuts~="/"], input[type="search"]#search',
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

// Animate only the destination header. A document-wide transition also captures
// the WebGL canvas and can be interrupted by history or a language change.
const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
if (document.referrer && navigation?.type === "navigate") {
  const previous = new URL(document.referrer);
  if (previous.origin === location.origin && previous.pathname !== location.pathname) {
    document.documentElement.dataset.navArrival = "true";
  }
}
