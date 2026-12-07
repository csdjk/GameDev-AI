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

  function release() {
    playbackId++;
    clearTimeout(timer);
    video.onplaying = video.onended = video.onerror = null;
    video.classList.remove("playing");
    if (video.hasAttribute("src")) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    video.remove();
  }

  function stop() {
    active = null;
    release();
  }

  function start(card: HTMLAnchorElement) {
    if (card === active) return;
    stop();
    if (
      !uiMotionEnabled() ||
      reducedData.matches ||
      connection?.saveData ||
      document.hidden
    )
      return;
    active = card;
    timer = window.setTimeout(() => {
      if (active !== card || !card.isConnected) return;
      const surface = card.querySelector(".thumb") ?? card;
      surface.append(video);
      const currentId = playbackId;
      video.src = card.dataset.clip!;
      timer = window.setTimeout(release, 6500);
      video.onplaying = () => {
        clearTimeout(timer);
        video.classList.add("playing");
        timer = window.setTimeout(release, 3600);
      };
      video.onended = video.onerror = release;
      void video.play().catch(() => {
        if (currentId === playbackId) release();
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
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  document.addEventListener("ui-motion-change", stop);
  return stop;
}
