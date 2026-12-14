/**
 * Shared UI-only motion. Capture painted positions before a DOM transaction,
 * then invert the displacement using the compositor's independent translate
 * property. The application always commits its real layout synchronously.
 * No RAF loop, snapshots of canvases, or persistent inline transforms.
 */
export const motionTiming = { micro: 150, enter: 240, layout: 340, exit: 175 } as const;
export const motionEase = { out: "cubic-bezier(.16,1,.3,1)", layout: "cubic-bezier(.22,.85,.24,1)", in: "cubic-bezier(.4,0,.8,.3)" } as const;

export function motionEnabled() {
  return typeof document !== "undefined" &&
    document.documentElement.dataset.uiMotion === "on" &&
    !document.hidden && !document.documentElement.classList.contains("capture") &&
    document.documentElement.dataset.previewSuspended !== "true" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    new URLSearchParams(location.search).get("capture") !== "1";
}
const running = new Map<HTMLElement, Animation>();
const maxAnimated = 24;
type Sample = { node: HTMLElement; rect: DOMRect; key: string; };
const noop = () => {};

function stop(node: HTMLElement) {
  const animation = running.get(node);
  if (!animation) return;
  running.delete(node);
  animation.cancel();
  delete node.dataset.motionAnimating;
  if(node.classList.contains("gd-motion-exit-plate"))node.remove();
}
export function cancelUIMotion() {
  for (const node of [...running.keys()]) stop(node);
}
if (typeof document !== "undefined") {
  document.addEventListener("ui-motion-change", () => { if (!motionEnabled()) cancelUIMotion(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancelUIMotion(); });
  window.addEventListener("pagehide", cancelUIMotion);
  window.addEventListener("scroll", () => {
    for (const node of [...running.keys()]) if (node.classList.contains("gd-motion-exit-plate")) stop(node);
  }, { passive:true });
}
function play(node: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  stop(node);
  if (!motionEnabled() || !node.isConnected || !node.animate) return;
  const animation = node.animate(frames, { fill: "backwards", ...options });
  running.set(node, animation);
  node.dataset.motionAnimating = "true";
  const release = () => {
    if (running.get(node) === animation) {
      running.delete(node);
      delete node.dataset.motionAnimating;
    }
  };
  animation.finished.then(release, release);
}
function nearViewport(rect: DOMRect) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > -120 && rect.right > 0 &&
    rect.top < innerHeight + 120 && rect.left < innerWidth;
}
function sample(root: HTMLElement, selector: string, key: (node: HTMLElement) => string) {
  const result: Sample[] = [];
  for (const node of root.querySelectorAll<HTMLElement>(selector)) {
    if (!node.isConnected || node.hidden) continue;
    const rect = node.getBoundingClientRect();
    if (!nearViewport(rect)) continue;
    const id = key(node);
    if (id) result.push({ node, rect, key: id });
    if (result.length >= maxAnimated) break;
  }
  return result;
}
const ordinaryKey = (node: HTMLElement) => node.dataset.key ??
  (node.dataset.caseId ? node.dataset.collection + ":" + node.dataset.caseId :
  node.getAttribute("href") ?? node.dataset.studioLight ?? node.id);

function enterCard(node: HTMLElement, index: number) {
  play(node, [{ opacity: .18, translate: "0px 7px" }, { opacity: 1, translate: "0px 0px" }],
    { duration: motionTiming.enter, delay: Math.min(60, index * 10), easing: motionEase.out });
}

/** Animate only the leading cards of the new batch, without forcing layout. */
export function animateAppended(root: HTMLElement, first: number) {
  if (!motionEnabled()) return;
  const end = Math.min(first + 4, root.children.length);
  for (let i = first; i < end; i++) enterCard(root.children[i] as HTMLElement, i - first);
}

/** Bracket synchronous list changes. Retained keys may use new DOM nodes.
 * A second update starts at the currently painted position, not an old
 * animation endpoint. Scroll and focus restoration are left to the caller.
 */
export function captureLayout(root: HTMLElement, selector: string, key = ordinaryKey): () => void {
  if (!motionEnabled() || !root.isConnected || !root.getClientRects().length || typeof root.animate !== "function") return noop;
  for (const node of [...running.keys()]) if (node.classList.contains("gd-motion-exit-plate")) stop(node);
  const before = sample(root, selector, key);
  const previous = new Map(before.map(item => [item.key, item]));
  // Cancel only our own running animations after reading their current
  // visual position. Never cancel a CSS transition or the renderer.
  for (const node of [...running.keys()]) if (root.contains(node)) stop(node);
  const oldScroll = window.scrollY;
  let used = false;
  return () => {
    if (used) return; used = true;
    if (!motionEnabled() || !root.isConnected || Math.abs(oldScroll - window.scrollY) > 80) return;
    const after = sample(root, selector, key);
    const afterKeys = new Set(after.map(item => item.key));
    let arrivals = 0;
    for (const next of after) {
      const old = previous.get(next.key);
      if (old) {
        const dx = old.rect.left - next.rect.left, dy = old.rect.top - next.rect.top;
        if (Math.abs(dx) < .75 && Math.abs(dy) < .75) continue;
        if (Math.abs(dx) > innerWidth || Math.abs(dy) > innerHeight) continue;
        play(next.node, [
          { translate: dx + "px " + dy + "px" },
          { translate: "0px 0px" }
        ], { duration: motionTiming.layout, easing: motionEase.layout });
      } else {
        enterCard(next.node, arrivals++);
      }
    }
    // Lightweight, inert exit plates (not cloned interactive DOM). Only
    // cards that actually disappear, not those scrolled outside the budget.
    const currentKeys = new Set([...root.querySelectorAll<HTMLElement>(selector)].map(key));
    let exits = 0;
    for (const old of before) {
      if (afterKeys.has(old.key) || currentKeys.has(old.key) || old.node.isConnected || exits >= 5) continue;
      if (old.rect.width < 110 || old.rect.height < 65) continue;
      exits++;
      const ghost = document.createElement("div");
      ghost.className = "gd-motion-exit-plate";
      ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
      Object.assign(ghost.style, { left: old.rect.left + "px", top: old.rect.top + "px",
        width: old.rect.width + "px", height: old.rect.height + "px" });
      const image = old.node.querySelector<HTMLImageElement>("img");
      if (image?.complete && image.naturalWidth) {
        const poster = document.createElement("img"); poster.src = image.currentSrc || image.src; poster.alt = ""; ghost.append(poster);
      }
      const title = old.node.querySelector("h3,h2,.admin-name,.library-title")?.textContent?.trim();
      if (title) { const caption = document.createElement("span"); caption.textContent = title; ghost.append(caption); }
      document.body.append(ghost);
      play(ghost, [{ opacity: .65, scale: "1" }, { opacity: 0, scale: ".97" }],
        { duration: motionTiming.exit, easing: motionEase.in });
      const a = running.get(ghost);
      if (a) a.finished.then(() => ghost.remove(), () => ghost.remove()); else ghost.remove();
    }
  };
}

/** For a panel whose visibility/selection is already committed. */
export function animateArrival(node: HTMLElement | null | undefined, axis: "x" | "y" = "y", offset = 5) {
  if (!node || !motionEnabled() || !node.getClientRects().length) return;
  const from = axis === "x" ? offset + "px 0px" : "0px " + offset + "px";
  play(node, [{ opacity: .55, translate: from }, { opacity: 1, translate: "0px 0px" }],
    { duration: motionTiming.enter, easing: motionEase.out });
}
