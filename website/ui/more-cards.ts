/** Append the next batch as a reader scrolls toward the end of a card list. */
export function observeMoreCards(button: HTMLButtonElement, loadMore: () => void) {
  const lead = 480;
  let previousY = window.scrollY;
  let movedDown = false;
  let nearby = false;
  let frame = 0;

  function checkPosition() {
    frame = 0;
    if (!movedDown || document.hidden || !button.isConnected || button.hidden || button.disabled) return;
    // Leave keyboard users on the manual control until they activate it.
    if (document.activeElement === button && button.matches(":focus-visible")) return;
    const rect = button.getBoundingClientRect();
    if (!rect.height || rect.bottom < 0 || rect.top > window.innerHeight + lead) return;
    movedDown = false;
    loadMore();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(checkPosition);
  }

  // Most scrolls are far from the end and need no layout measurement.
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
    nearby = entries[entries.length - 1].isIntersecting;
    if (nearby && movedDown) schedule();
  }, { rootMargin: "0px 0px " + lead + "px 0px" }) : undefined;

  function onScroll() {
    const y = window.scrollY;
    if (y === previousY) return;
    movedDown = y > previousY;
    previousY = y;
    if (movedDown && (nearby || !observer)) schedule();
  }

  function refresh() {
    previousY = window.scrollY;
    movedDown = false;
  }

  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted) refresh();
  }

  observer?.observe(button);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pageshow", onPageShow);
  return {
    refresh,
    dispose() {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pageshow", onPageShow);
      cancelAnimationFrame(frame);
    },
  };
}
