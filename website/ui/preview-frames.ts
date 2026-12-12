/** Resize backing buffers when CSS dimensions or the display's pixel density change. */
export function observePreviewSize(element: Element, resize: () => void) {
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  const resolution = () => matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  let pixelRatio = resolution();
  function screenChanged() {
    pixelRatio = resolution();
    pixelRatio.addEventListener("change", screenChanged, { once: true });
    resize();
  }
  pixelRatio.addEventListener("change", screenChanged, { once: true });
  return () => {
    observer.disconnect();
    pixelRatio.removeEventListener("change", screenChanged);
  };
}

/** Suspend the simulation clock and GPU work while the canvas cannot be seen. */
export function runPreviewFrames(canvas: HTMLCanvasElement, frame: (now: number, elapsed: number) => void) {
  let inView = true, active = true;
  const suspended=()=>document.documentElement?.dataset.previewSuspended === "true";
  let pending: number | undefined, previous: number | undefined;

  function schedule() {
    if (active && inView && !document.hidden && !suspended() && pending === undefined)
      pending = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    pending = undefined;
    if (!active || !inView || document.hidden || suspended()) {
      previous = undefined;
      return;
    }
    const elapsed = previous === undefined ? 0 : Math.max(0, (now - previous) / 1000);
    previous = now;
    frame(now, elapsed);
    schedule();
  }
  function visibilityChanged() {
    if (inView && !document.hidden && !suspended()) { schedule(); return; }
    if (pending !== undefined) cancelAnimationFrame(pending);
    pending = previous = undefined;
  }
  const observer = new IntersectionObserver(entries => {
    inView = entries[entries.length - 1].isIntersecting;
    visibilityChanged();
  });
  observer.observe(canvas);
  document.addEventListener("visibilitychange", visibilityChanged);
  document.addEventListener("gallerypreviewvisibility",visibilityChanged);
  schedule();
  return () => {
    active = false;
    if (pending !== undefined) cancelAnimationFrame(pending);
    observer.disconnect();
    document.removeEventListener("visibilitychange", visibilityChanged);
    document.removeEventListener("gallerypreviewvisibility",visibilityChanged);
  };
}
