import { motionEnabled } from "./motion";
import { Spring } from "./spring";

// Track the card once per rendered frame. CSS handles its hover fade, the
// spring drives perspective and reflected light independently of list FLIP.
export function bindCardLight(container: HTMLElement) {
  const fine = matchMedia("(hover: hover) and (pointer: fine) and (forced-colors: none)");
  const springs = new WeakMap<HTMLElement,Spring>();
  let frame = 0;
  let card: HTMLElement | null = null;
  let x = 0, y = 0;

  function release() {
    const previous = card;
    if (!previous) return;
    card = null;
    const spring = springs.get(previous);
    spring?.move([0,0], () => {
      delete previous.dataset.glint;
      for (const key of ["--light-origin","--tilt-x","--tilt-y"])
        previous.style.removeProperty(key);
    });
  }
  function paint() {
    frame = 0;
    if (!card?.isConnected || !motionEnabled()) return;
    const element = card, rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!element.hasAttribute("data-glint")) element.dataset.glint = "";
    let spring = springs.get(element);
    if (!spring) {
      spring = new Spring([0,0], ([u,v]) => {
        element.style.setProperty("--light-origin", (50 + u).toFixed(1) + "% " + (50 + v).toFixed(1) + "%");
        element.style.setProperty("--tilt-x", (-v * .052).toFixed(3) + "deg");
        element.style.setProperty("--tilt-y", (u * .065).toFixed(3) + "deg");
      }, 24, 16);
      springs.set(element, spring);
    }
    const axis = (position: number) => Math.max(-50, Math.min(50, position * 100 - 50));
    spring.move([axis((x - rect.left) / rect.width),axis((y - rect.top) / rect.height)]);
  }
  container.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || !fine.matches || !(event.target instanceof Element)) return;
    const next = event.target.closest<HTMLElement>(".effect-card, .term-card, .library-card");
    if (card !== next) { release(); card = next; }
    if (!card || document.documentElement.dataset.uiMotion !== "on") return;
    x = event.clientX;
    y = event.clientY;
    if (!frame) frame = requestAnimationFrame(paint);
  }, { passive: true });
  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    release();
  }
  container.addEventListener("pointerleave", clear);
  window.addEventListener("pagehide", clear);
  document.addEventListener("ui-motion-change", clear);
  document.addEventListener("gallerypreviewvisibility", clear);
  window.addEventListener("scroll",clear,{passive:true});
}
