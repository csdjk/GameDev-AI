import { translate, type Locale } from "../language";
import "./jump-lab.css";

const durationMs = 1350;
const landingMs = 410;
const takeoffMs = 235;
const shortHoldMs = 70;
const bufferMs = 120;
const launchSpeed = 460;
const gravity = 1200;

// Height above the floor, in common scene units. Releasing early cuts upward velocity.
function jumpHeight(elapsedMs: number, heldMs = Infinity) {
  if (elapsedMs <= 0) return 0;
  const t = elapsedMs / 1000;
  const release = heldMs / 1000;
  if (t <= release || launchSpeed <= gravity * release)
    return Math.max(0, launchSpeed * t - 0.5 * gravity * t * t);
  const atRelease = launchSpeed * release - 0.5 * gravity * release * release;
  const remaining = t - release;
  const cutSpeed = 0.32 * (launchSpeed - gravity * release);
  return Math.max(0, atRelease + cutSpeed * remaining - 0.5 * gravity * remaining * remaining);
}

export function mountJumpLab(host: HTMLElement, slug: string, language: Locale): () => void {
  const t = (en: string, zh: string) => translate(en, zh, language);
  const buffer = slug === "jump-input-buffer";
  const title = buffer ? t("Jump just before landing", "落地前按跳") : t("Tap and hold to jump", "轻点和长按起跳");
  const description = buffer
    ? t("Both players press jump at the same instant. Only the second trial remembers the press for 120 ms.", "两组在同一时刻按跳。第二组会把这次输入保留 120 毫秒。")
    : t("Both players leave the floor at the same speed. Releasing jump early reduces upward speed.", "两组以相同速度起跳，松开跳跃键会削减仍在向上的速度。");
  host.classList.add("hit-comparison", "jump-lab");
  host.innerHTML = '<div class="hit-heading"><div><h2></h2><p></p></div><button type="button" class="share" data-jump-play></button></div>' +
    '<canvas data-jump-comparison role="img"></canvas>' +
    '<label class="hit-timeline"><span data-input-label></span><input type="range" data-jump-input><output data-input-readout></output></label>' +
    '<label class="hit-timeline"><span data-timeline-label></span><input type="range" data-jump-time><output data-time-readout aria-live="off"></output></label>';
  const canvas = host.querySelector("canvas")!;
  const ctx = canvas.getContext("2d");
  const button = host.querySelector("button")!;
  const input = host.querySelector<HTMLInputElement>("[data-jump-input]")!;
  const timeline = host.querySelector<HTMLInputElement>("[data-jump-time]")!;
  const inputReadout = host.querySelector<HTMLOutputElement>("[data-input-readout]")!;
  const timeReadout = host.querySelector<HTMLOutputElement>("[data-time-readout]")!;
  const label = buffer ? t("Press before landing", "距落地提前按跳") : t("Second hold", "第二组按住时长");
  host.querySelector("h2")!.textContent = title;
  host.querySelector("p")!.textContent = description;
  host.querySelector("[data-input-label]")!.textContent = label;
  host.querySelector("[data-timeline-label]")!.textContent = t("Time", "时间");
  input.setAttribute("aria-label", label);
  timeline.setAttribute("aria-label", t("Replay time", "回放时间"));
  input.min = buffer ? "0" : String(shortHoldMs);
  input.max = buffer ? "180" : "400";
  input.step = "5";
  input.value = buffer ? "80" : "300";
  timeline.min = "0";
  timeline.max = String(durationMs);
  timeline.step = "1";

  let clock = buffer ? 690 : 570;
  let raf = 0;
  let paused = false;
  let width = 0;
  let stacked = false;
  let height = 0;
  const panelHeight = 203;
  const gap = 8;
  const accent = ["#b8c8e9", "#72e6cd"];
  const pressed = t("Pressed", "已按下");
  const resting = t("Grounded", "已着地");

  function caption(second: boolean, value: number) {
    if (buffer) return second ? t("120 ms buffer", "缓存 120 ms") : t("No input buffer", "无输入缓冲");
    return (second ? t("Second hold", "第二组按住") : t("Short tap", "短按")) + " · " + (second ? value : shortHoldMs) + " ms";
  }

  function elevation(ms: number, second: boolean, value: number) {
    if (!buffer) return jumpHeight(ms - takeoffMs, second ? value : shortHoldMs);
    if (ms < landingMs) {
      const p = ms / landingMs;
      return 82 * (1 - p * p);
    }
    return value <= (second ? bufferMs : 0) ? jumpHeight(ms - landingMs) : 0;
  }

  function state(ms: number, second: boolean, value: number) {
    if (buffer) {
      const press = landingMs - value;
      if (ms < press) return t("Falling", "下落");
      if (ms < landingMs) {
        if (!second || ms > press + bufferMs) return t("Press expired", "按键失效");
        return t("Press buffered", "等待落地");
      }
      return elevation(ms, second, value) > 0 ? t("Jumped on landing", "落地触发跳跃") : resting;
    }
    if (ms < takeoffMs) return t("Ready", "准备起跳");
    if (ms < takeoffMs + (second ? value : shortHoldMs)) return pressed;
    return elevation(ms, second, value) > 0 ? t("Released", "已松开") : resting;
  }

  function paintLane(x: number, y: number, w: number, second: boolean, value: number) {
    if (!ctx) return;
    const c = ctx;
    const key = accent[Number(second)];
    const floor = 153;
    const ax = (ms: number) => 23 + (w - 48) * ms / durationMs;
    const ay = (ms: number) => floor - elevation(ms, second, value);
    c.save();
    c.translate(x, y);
    c.fillStyle = "#141e29";
    c.beginPath();
    c.roundRect(0, 0, w, panelHeight, 12);
    c.fill();
    c.fillStyle = key;
    c.font = "600 14px system-ui,sans-serif";
    c.fillText(caption(second, value), 15, 24);
    c.fillStyle = "#273748";
    c.fillRect(13, floor + 1, w - 26, 4);
    const pressAt = buffer ? landingMs - value : takeoffMs;
    const releaseAt = buffer ? landingMs : takeoffMs + (second ? value : shortHoldMs);
    c.fillStyle = "#4a5c6d";
    c.fillRect(ax(pressAt), floor + 7, Math.max(2, ax(releaseAt) - ax(pressAt)), 3);
    c.beginPath();
    c.setLineDash([3, 5]);
    for (let i = 0; i <= 90; i++) {
      const ms = durationMs * i / 90;
      if (i) c.lineTo(ax(ms), ay(ms) - 9);
      else c.moveTo(ax(ms), ay(ms) - 9);
    }
    c.strokeStyle = "#637789";
    c.lineWidth = 1.25;
    c.stroke();
    c.setLineDash([]);
    const px = ax(clock), py = ay(clock);
    c.fillStyle = key;
    c.beginPath();
    c.roundRect(px - 9, py - 18, 18, 18, 4);
    c.fill();
    c.fillStyle = "#152127";
    c.fillRect(px + 2, py - 13, 4, 4);
    c.fillStyle = "#e6eff4";
    c.font = "13px system-ui,sans-serif";
    c.fillText(state(clock, second, value), 15, 188);
    c.restore();
  }

  function paint(ms: number) {
    clock = Math.max(0, Math.min(durationMs, ms));
    timeline.value = String(Math.round(clock));
    timeReadout.textContent = Math.round(clock) + " ms";
    if (!ctx || !width) return;
    const value = Number(input.value);
    const laneWidth = stacked ? width : (width - gap) / 2;
    ctx.clearRect(0, 0, width, height);
    paintLane(0, 0, laneWidth, false, value);
    paintLane(stacked ? 0 : laneWidth + gap, stacked ? panelHeight + gap : 0, laneWidth, true, value);
  }

  function resize() {
    width = Math.round(canvas.getBoundingClientRect().width);
    if (!width || !ctx) return;
    stacked = width < 500;
    height = stacked ? panelHeight * 2 + gap : panelHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = height + "px";
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    paint(clock);
  }

  function updateButton() {
    button.textContent = raf ? t("Pause", "暂停") : paused ? t("Continue", "继续") : t("Replay", "重播");
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function toggle() {
    if (raf) {
      stop();
      paused = true;
    } else {
      const start = performance.now() - (paused ? clock : 0);
      paused = false;
      const step = (now: number) => {
        paint(now - start);
        if (clock < durationMs) raf = requestAnimationFrame(step);
        else { raf = 0; updateButton(); }
      };
      raf = requestAnimationFrame(step);
    }
    updateButton();
  }
  function updateInput() {
    const value = Number(input.value);
    inputReadout.textContent = value + " ms";
    const outcome = buffer
      ? value === 0 ? t("Both jump.", "两组都能起跳。")
        : value <= bufferMs ? t("Only the buffered trial jumps.", "只有带缓冲的一组起跳。")
          : t("Both presses expire before landing.", "两组的输入都在落地前失效。")
      : value > shortHoldMs ? t("The second jump reaches higher.", "第二组的跳跃顶点更高。") : t("The jumps reach equal heights.", "两组跳到相同高度。");
    canvas.setAttribute("aria-label", title + ". " + label + " " + value + " ms. " + outcome);
    paint(clock);
  }
  function scrub() {
    stop();
    paused = Number(timeline.value) < durationMs;
    paint(Number(timeline.value));
    updateButton();
  }
  function pauseAway() {
    if (!raf) return;
    stop();
    paused = true;
    updateButton();
  }
  function visibilityChanged() {
    if (document.visibilityState === "hidden") pauseAway();
  }
  function pageShown(event: PageTransitionEvent) {
    if (event.persisted) resize();
  }
  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("pagehide", pauseAway);
  window.addEventListener("pageshow", pageShown);
  button.addEventListener("click", toggle);
  input.addEventListener("input", updateInput);
  timeline.addEventListener("input", scrub);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  updateInput();
  resize();
  updateButton();
  return () => {
    stop();
    observer.disconnect();
    document.removeEventListener("visibilitychange", visibilityChanged);
    window.removeEventListener("pagehide", pauseAway);
    window.removeEventListener("pageshow", pageShown);
    button.removeEventListener("click", toggle);
    input.removeEventListener("input", updateInput);
    timeline.removeEventListener("input", scrub);
  };
}
