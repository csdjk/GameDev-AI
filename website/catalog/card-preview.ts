import { uiMotionEnabled } from "../ui/preferences";

/** Play one short, silent excerpt when a visitor pauses on a real demo. */
export function bindCardPreviews(container: HTMLElement) {
  const video = document.createElement("video");
  video.className = "card-clip";
  video.muted = true;
  video.playsInline = true;
  video.preload = "none";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  const reducedData = matchMedia("(prefers-reduced-data: reduce)");
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  let active: HTMLAnchorElement | null = null;
  let timer = 0;
  let playbackId = 0;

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
    video.onplaying = video.onended = video.onerror = null;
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
    active = null;
    release(immediate);
  }
  function start(card: HTMLAnchorElement) {
    if (card === active) return;
    if (!uiMotionEnabled() || reducedData.matches || connection?.saveData || document.hidden) return;
    if (active && active !== card) stop();
    const surface = card.querySelector(".thumb") ?? card;
    clearTimeout(timer);
    if (video.parentElement === surface && video.hasAttribute("src") && !video.ended) {
      // Re-entering during fade-out reverses the same transition and resumes the frame.
      clearTimeout(cleanupTimer);
      active = card;
      const currentId = playbackId;
      video.classList.add("playing");
      timer = window.setTimeout(() => release(), 3600);
      video.onended = video.onerror = () => release();
      void video.play().catch(() => { if (currentId === playbackId) release(true); });
      return;
    }
    active = card;
    timer = window.setTimeout(() => {
      if (active !== card || !card.isConnected) return;
      detach();
      surface.append(video);
      const currentId = ++playbackId;
      video.src = card.dataset.clip!;
      timer = window.setTimeout(() => release(true), 6500);
      video.onplaying = () => {
        clearTimeout(timer);
        video.classList.add("playing");
        timer = window.setTimeout(() => release(), 3600);
      };
      video.onended = () => release();
      video.onerror = () => release(true);
      void video.play().catch(() => {
        if (currentId === playbackId) release(true);
      });
    }, 260);
  }

  const cardFor = (node: EventTarget | null) =>
    node instanceof Element
      ? node.closest<HTMLAnchorElement>("a[data-clip]")
      : null;
  container.addEventListener("pointerover", (event) => {
    const card = cardFor(event.target);
    if (
      card &&
      card !== cardFor(event.relatedTarget) &&
      event.pointerType === "mouse"
    )
      start(card);
  });
  container.addEventListener("pointerout", (event) => {
    if (
      active &&
      active === cardFor(event.target) &&
      active !== cardFor(event.relatedTarget)
    )
      stop();
  });
  container.addEventListener("focusin", (event) => {
    const card = cardFor(event.target);
    if (card?.matches(":focus-visible")) start(card);
  });
  container.addEventListener("focusout", (event) => {
    if (active === cardFor(event.target)) stop();
  });
  const stopImmediately = () => stop(true);
  window.addEventListener("pagehide", stopImmediately);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopImmediately();
  });
  document.addEventListener("ui-motion-change", stopImmediately);
  return (scope: HTMLElement) => {
    if ((active && scope.contains(active)) || scope.contains(video)) stopImmediately();
  };
}
