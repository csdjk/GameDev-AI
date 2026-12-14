import { Spring } from "./spring";
import { motionEnabled } from "./motion";

const rails = ".gd-links, #filters, .inspector-tabs, .ink-tabs, .tab-strip";
const fine = matchMedia("(hover:hover) and (pointer:fine)");
const dom = document.documentElement;
let current: { group: HTMLElement; item: HTMLElement; spring: Spring } | undefined;

function geometry(el: HTMLElement) {
  return [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
}
function releaseRail() {
  if (!current) return;
  const { group, spring } = current;
  current = undefined;
  spring.snap();
  delete group.dataset.tracking;
}

function follow(item: HTMLElement) {
  if (current?.item === item) return;
  const group = item.parentElement;
  if (!group?.matches(rails) || !motionEnabled()) return;
  if (!current || current.group !== group) {
    releaseRail();
    const origin = group.querySelector<HTMLElement>(
      ":scope > :is([aria-current=page],[aria-selected=true],[aria-pressed=true]):not([hidden])"
    );
    const spring = new Spring(geometry(origin ?? item), ([x,y,w,h]) => {
      group.style.setProperty("--rail-x", x.toFixed(2) + "px");
      group.style.setProperty("--rail-y", y.toFixed(2) + "px");
      group.style.setProperty("--rail-w", w.toFixed(2) + "px");
      group.style.setProperty("--rail-h", h.toFixed(2) + "px");
    }, 23, 18);
    current = { group, item, spring };
    spring.snap();
  }
  current.item = item;
  group.dataset.tracking = "true";
  current.spring.move(geometry(item));
}
function returnToSelection() {
  if (!current) return;
  const { group, spring } = current;
  const selected = group.querySelector<HTMLElement>(
    ":scope > :is([aria-current=page],[aria-selected=true],[aria-pressed=true]):not([hidden])"
  );
  if (!selected || !selected.offsetWidth || !motionEnabled()) return releaseRail();
  current.item = selected;
  spring.move(geometry(selected), () => {
    if (current?.spring === spring) {
      delete group.dataset.tracking;
      current = undefined;
    }
  });
}

function track(event: Event) {
  if (!(event.target instanceof Element)) return;
  const item = event.target.closest<HTMLElement>("a,button");
  if (item && !item.matches(":disabled") && item.parentElement?.matches(rails)) follow(item);
  else if (current && !current.group.contains(event.target)) returnToSelection();
}
document.addEventListener("pointerover", event => {
  if (event.pointerType === "mouse" && fine.matches) track(event);
}, { passive:true });
document.addEventListener("pointerout", event => {
  if (!event.relatedTarget && current) returnToSelection();
});
document.addEventListener("focusin", event => {
  if (event.target instanceof Element && event.target.matches(":focus-visible")) track(event);
});
document.addEventListener("focusout", event => {
  if (current && current.item === event.target &&
    !(event.relatedTarget instanceof Node && current.group.contains(event.relatedTarget))) returnToSelection();
});
document.addEventListener("pointerdown", event => {
  if (event.pointerType !== "mouse") track(event);
}, { capture:true, passive:true });
document.addEventListener("pointerup", event => {
  if (event.pointerType !== "mouse" && current) window.setTimeout(returnToSelection, 80);
}, { capture:true, passive:true });
document.addEventListener("click", event => {
  if (!current || !(event.target instanceof Node) || !current.item.contains(event.target)) return;
  const active = current;
  requestAnimationFrame(() => {
    // Filtering may change label widths. Retarget from the current position.
    if (active !== current) return;
    if (active.item.offsetWidth) active.spring.move(geometry(active.item));
    else releaseRail();
  });
}, true);

// Keep native hit boxes stable. Only the inner face of a magnetic button moves.
let magnet: { button: HTMLElement; spring: Spring } | undefined;
function releaseMagnet() {
  if (!magnet) return;
  const { spring, button } = magnet;
  magnet = undefined;
  spring.move([0,0], () => {
    if (magnet?.button === button) return;
    button.style.removeProperty("--magnetic-x");
    button.style.removeProperty("--magnetic-y");
  });
}
const fields = new WeakMap<HTMLElement, Spring>();
document.addEventListener("pointerover", event => {
  if (!(event.target instanceof Element) || event.pointerType !== "mouse" || !fine.matches) return;
  const button = event.target.closest<HTMLElement>(".hero-actions a,.gd-header .gd-actions :is(a,button),.preview-utilities button,.card-quick-actions button");
  if (button === magnet?.button) return;
  releaseMagnet();
  if (!button || button.matches(":disabled") || !motionEnabled()) return;
  let spring = fields.get(button);
  if (!spring) {
    spring = new Spring([0,0], ([x,y]) => {
      button.style.setProperty("--magnetic-x", x.toFixed(2)+"px");
      button.style.setProperty("--magnetic-y", y.toFixed(2)+"px");
    }, 21, 19);
    fields.set(button, spring);
  }
  magnet = { button, spring };
  const move = (e: MouseEvent) => {
    if (magnet?.button !== button) return;
    const r = button.getBoundingClientRect();
    const dx = (e.clientX - r.left) / Math.max(r.width,1) - .5;
    const dy = (e.clientY - r.top) / Math.max(r.height,1) - .5;
    spring.move([dx * (r.width > 80 ? 9 : 5), dy * 5]);
  };
  move(event);
  button.addEventListener("pointermove", move, { passive:true });
  button.addEventListener("pointerleave", () => {
    button.removeEventListener("pointermove", move);
    if (magnet?.button === button) releaseMagnet();
  }, { once:true });
}, { passive:true });

function reset() {
  releaseRail();
  releaseMagnet();
}
for (const event of ["ui-motion-change","gallerypreviewvisibility","visibilitychange"])
  document.addEventListener(event, reset);
window.addEventListener("pagehide", reset);
window.addEventListener("resize", releaseRail, { passive:true });

// Momentary feedback on the real favorite action, never on initial hydration.
document.addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const star = event.target.closest<HTMLElement>(".card-favorite,.favorites-filter");
  if (!star || !motionEnabled()) return;
  requestAnimationFrame(() => {
    if (!star.isConnected || star.getAttribute("aria-pressed") !== "true") return;
    star.querySelector("svg")?.animate([
      { transform: "scale(.65) rotate(-32deg)" },
      { transform: "scale(1.34) rotate(12deg)", offset: .42 },
      { transform: "scale(.94) rotate(-3deg)", offset: .73 },
      { transform: "scale(1)" }
    ], { duration: 430, easing:"ease-out" });
  });
}, true);

// A single, non-interactive readout follows the thumb during pointer/keyboard edits.
let readout: HTMLSpanElement | undefined;
let activeRange: HTMLInputElement | undefined;
let hideTimer = 0;
function hideValue() {
  clearTimeout(hideTimer);
  activeRange = undefined;
  readout?.removeAttribute("data-show");
}
function showValue(slider: HTMLInputElement) {
  if (!slider.isConnected || slider.disabled || dom.classList.contains("capture")) return;
  const box = slider.getBoundingClientRect();
  if (!box.width) return;
  if (!readout) {
    readout = document.createElement("span");
    readout.className = "gd-range-value";
    readout.setAttribute("aria-hidden", "true");
  }
  // The fullscreen stage and modal viewers live above the document body.
  const host = slider.closest("dialog[open]") ?? document.fullscreenElement ?? document.body;
  if (readout.parentElement !== host) host.append(readout);
  const low = Number(slider.min || 0), high = Number(slider.max || 100);
  const fraction = (slider.valueAsNumber - low) / (high-low || 1);
  const x = box.left + 6 + (box.width-12) * (slider.dir === "rtl" ? 1-fraction : fraction);
  readout.textContent = slider.value;
  readout.style.left = Math.min(innerWidth-40,Math.max(40,x))+"px";
  readout.style.top = (box.top > 40 ? box.top-30 : box.bottom+4)+"px";
  readout.dataset.show = "";
  clearTimeout(hideTimer);
  // Holding the handle still is useful when comparing fine adjustments.
  if (activeRange !== slider) hideTimer = window.setTimeout(hideValue, 1200);
}
document.addEventListener("pointerdown", event => {
  if (event.target instanceof HTMLInputElement && event.target.matches('.parameter-slider-row input[type=range]')) {
    activeRange = event.target;
    showValue(activeRange);
  } else hideValue();
  // Observe before the inspector stops the gesture from reaching the canvas.
}, { capture: true, passive: true });
document.addEventListener("input", event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.matches('.parameter-slider-row input[type=range]')) return;
  if (input === activeRange || (event.isTrusted && input === document.activeElement)) showValue(input);
}, { passive:true });
for (const type of ["pointerup","pointercancel","scroll","gallerypreviewvisibility","fullscreenchange","previewpanelchange"])
  document.addEventListener(type, hideValue, {capture:true, passive:true});
window.addEventListener("blur", hideValue);
