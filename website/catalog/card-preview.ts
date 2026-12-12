import { warmPreview } from "./preview-load";
import { uiMotionEnabled } from "../ui/preferences";

/** Loop the silent preview while the visitor stays on its card. */
export function bindCardPreviews(container: HTMLElement) {
  const video = document.createElement("video");
  video.className = "card-clip";
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "none";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  const reducedData = matchMedia("(prefers-reduced-data: reduce)");
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  let active: HTMLAnchorElement | null = null;
  let timer = 0;
  let playbackId = 0;
  let warmTimer = 0;
  let warmTarget: HTMLAnchorElement | null = null;
  function cancelWarmup() {
    clearTimeout(warmTimer);
    warmTarget = null;
  }
  function warm(card: HTMLAnchorElement) {
    if (warmTarget === card || reducedData.matches || connection?.saveData ||
        document.hidden || document.documentElement.classList.contains("gallery-preview-open") ||
        document.documentElement.dataset.previewSuspended === "true" ||
        (connection?.effectiveType && connection.effectiveType !== "4g")) return;
    cancelWarmup();
    warmTarget = card;
    warmTimer = window.setTimeout(() => {
      if (warmTarget === card && card.isConnected && !document.hidden) warmPreview(card);
    }, 180);
  }

  const visibility = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.target === active && !entry.isIntersecting)) stop(true);
  });
  let cleanupTimer = 0;
  function detach() {
    clearTimeout(cleanupTimer);
    if (video.hasAttribute("src")) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    video.remove();
  }
  function release(immediate = false) {
    playbackId++;

    clearTimeout(timer);
    video.onplaying = video.onerror = null;
    const showing = video.classList.contains("playing");
    video.classList.remove("playing");
    if (immediate || !showing || !uiMotionEnabled() || !video.isConnected) {
      detach();
      return;
    }
    video.pause();
    // Keep the last frame attached until the poster has faded back in.
    const duration = parseFloat(getComputedStyle(video).transitionDuration) * 1000;
    cleanupTimer = window.setTimeout(detach, duration + 20);
  }
  function stop(immediate = false) {
    visibility.disconnect();
    active = null;
    release(immediate);
  }
  function start(card: HTMLAnchorElement) {
    if (card === active) return;
    if (!uiMotionEnabled() || reducedData.matches || connection?.saveData || document.hidden || document.documentElement.classList.contains("gallery-preview-open") || document.documentElement.dataset.previewSuspended==="true") return;
    if (active) stop();
    visibility.observe(card);

    const surface = card.querySelector(".thumb") ?? card;
    clearTimeout(timer);
    if (video.parentElement === surface && video.hasAttribute("src") && !video.ended) {
      // Re-entering during fade-out reverses the same transition and resumes the frame.
      clearTimeout(cleanupTimer);
      active = card;
      const currentId = playbackId;
      video.classList.add("playing");
      video.onerror = () => stop(true);
      void video.play().catch(() => { if (currentId === playbackId) stop(true); });
      return;
    }
    active = card;
    timer = window.setTimeout(() => {
      if (active !== card || !card.isConnected) return;
      detach();
      surface.append(video);
      const currentId = ++playbackId;
      video.src = card.dataset.clip!;
      timer = window.setTimeout(() => stop(true), 6500);
      video.onplaying = () => {
        clearTimeout(timer);
        video.classList.add("playing");
      };
      video.onerror = () => stop(true);
      void video.play().catch(() => {
        if (currentId === playbackId) stop(true);
      });
    }, 130);
  }

  // The tags and the editor buttons are siblings of the link. Keep playing
  // while crossing them without making them part of the navigation target.
  function cardFor(node: EventTarget | null) {
    if (!(node instanceof Element)) return null;
    return node.closest<HTMLAnchorElement>("a.effect-open, a[data-clip]") ??
      node.closest(".effect-card")?.querySelector<HTMLAnchorElement>("a.effect-open") ?? null;
  }
  container.addEventListener("pointerover", (event) => {
    const card = cardFor(event.target);
    if (
      card &&
      card !== cardFor(event.relatedTarget) &&
      event.pointerType === "mouse"
    )
      { warm(card); if (card.dataset.clip) start(card); }
  });
  container.addEventListener("pointerout", (event) => {
    if (warmTarget && warmTarget === cardFor(event.target) && warmTarget !== cardFor(event.relatedTarget)) cancelWarmup();
    if (
      active &&
      active === cardFor(event.target) &&
      active !== cardFor(event.relatedTarget)
    )
      stop();
  });
  container.addEventListener("focusin", (event) => {
    const card = cardFor(event.target);
    if (card && event.target === card && card.matches(":focus-visible")) { warm(card); if (card.dataset.clip) start(card); }
  });
  container.addEventListener("focusout", (event) => {
    if (warmTarget === event.target && !warmTarget?.closest(".effect-card, .feature")?.matches(":hover")) cancelWarmup();
    if (active === event.target && !active?.closest(".effect-card, .feature")?.matches(":hover")) stop();
  });
  const stopImmediately = () => { cancelWarmup(); stop(true); };
  window.addEventListener("pagehide", stopImmediately);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopImmediately();
  });
  document.addEventListener("ui-motion-change", stopImmediately);
  document.addEventListener("gallerypreviewvisibility",()=>{if(document.documentElement.classList.contains("gallery-preview-open")||document.documentElement.dataset.previewSuspended==="true")stopImmediately();});
  return (scope: HTMLElement) => {
    if (warmTarget && scope.contains(warmTarget)) cancelWarmup();
    if ((active && scope.contains(active)) || scope.contains(video)) stopImmediately();
  };
}
