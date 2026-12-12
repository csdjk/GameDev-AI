import { translate, type Locale } from "../language";
import "./term-lab.css";

type Pair = [string, string];
type Lab = {
  rows: [Pair, Pair];
  control: Pair;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit?: string;
};

const labs: Record<string, Lab> = {
  "color-banding": {
    rows: [["平滑渐变", "Smooth ramp"], ["有限色阶", "Quantized ramp"]],
    control: ["可用色阶", "Available levels"], min: 2, max: 32, step: 1, initial: 6,
  },
  dithering: {
    rows: [["直接量化", "Quantized"], ["有序抖动", "Ordered dither"]],
    control: ["可用色阶", "Available levels"], min: 2, max: 16, step: 1, initial: 4,
  },
  "camera-damping": {
    rows: [["目标位置", "Target position"], ["镜头中心", "Camera center"]],
    control: ["误差减半时间", "Damping half-life"], min: 50, max: 800, step: 10, initial: 320, unit: "ms",
  },
  "frame-pacing": {
    rows: [["均匀呈帧", "Even delivery"], ["交替长短帧", "Alternating intervals"]],
    control: ["帧间隔偏差", "Interval variation"], min: 0, max: 90, step: 5, initial: 75, unit: "%",
  },
  "entity-interpolation": {
    rows: [["收到快照即更新", "Latest snapshot"], ["延后一帧快照并插值", "Buffered interpolation"]],
    control: ["快照发送间隔", "Snapshot interval"], min: 50, max: 500, step: 10, initial: 300, unit: "ms",
  },
  "client-side-prediction": {
    rows: [["等待服务器确认", "Wait for server"], ["客户端先预测", "Predict locally"]],
    control: ["网络往返延迟", "Round-trip latency"], min: 0, max: 600, step: 10, initial: 350, unit: "ms",
  },
};

// One 4×4 ordered threshold tile. The underlying color levels stay identical in both rows.
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function drawRamp(canvas: HTMLCanvasElement, levels: number, mode: "smooth" | "quantized" | "dither") {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  const pixels = ctx.createImageData(width, height);
  for (let x = 0; x < width; x++) {
    const fraction = x / (width - 1);
    const scaled = fraction * (levels - 1);
    for (let y = 0; y < height; y++) {
      const threshold = mode === "dither" ? (bayer[(x % 4) + (y % 4) * 4] + 0.5) / 16 : 0.5;
      const color = mode === "smooth" ? fraction : Math.floor(scaled + threshold) / (levels - 1);
      const i = (y * width + x) * 4;
      pixels.data[i] = 16 + 126 * color;
      pixels.data[i + 1] = 29 + 161 * color;
      pixels.data[i + 2] = 59 + 159 * color;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

const duration = 3;
const inputAt = 0.65;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function comparePositions(slug: string, time: number, control: number): [number, number] {
  if (slug === "camera-damping") {
    const home = 0.15, away = 0.85, backAt = 1.8;
    const remain = (seconds: number) => Math.pow(0.5, seconds / (control / 1000));
    if (time < inputAt) return [home, home];
    const follow = (at: number) => away + (home - away) * remain(at - inputAt);
    if (time < backAt) return [away, follow(time)];
    return [home, home + (follow(backAt) - home) * remain(time - backAt)];
  }
  if (slug === "frame-pacing") {
    const period = 1 / 12;
    const pairStart = Math.floor(time / (2 * period)) * 2 * period;
    const next = pairStart + period * (1 + control / 100);
    const uneven = time < next ? pairStart : next;
    return [Math.floor(time / period) * period / duration, uneven / duration];
  }
  if (slug === "entity-interpolation") {
    const interval = control / 1000;
    const sample = Math.floor(time / interval) * interval;
    const previous = Math.max(0, sample - interval);
    const blend = (time - sample) / interval;
    return [sample / duration, (previous + (sample - previous) * blend) / duration];
  }
  // The same held movement input is used in both rows. The simulated server accepts it.
  const held = (timeSinceInput: number) => clamp(timeSinceInput / 1.35);
  return [held(time - inputAt - control / 1000), held(time - inputAt)];
}

export function mountTermLab(host: HTMLElement, slug: string, language: Locale): () => void {
  const lab = labs[slug];
  if (!lab) return () => {};
  const label = (pair: Pair) => translate(pair[1], pair[0], language);
  const wording = (zh: string, en: string) => translate(en, zh, language);
  const gradient = slug === "color-banding" || slug === "dithering";
  const pacing = slug === "frame-pacing";
  const controlLabel = label(lab.control);
  const eventText = wording("输入状态", "Input state");
  const stageRows = lab.rows.map((pair, i) => {
    const rowTitle = label(pair);
    const graph = gradient
      ? `<canvas class="tl-ramp" width="512" height="40" aria-hidden="true"></canvas>`
      : `<div class="tl-track" aria-hidden="true"><span class="tl-runway"><i class="tl-dot"></i></span></div>`;
    const timing = pacing ? '<div class="tl-intervals" aria-hidden="true">' + '<i></i>'.repeat(12) + '</div>' : '';
    return `<div class="tl-row tl-row-${i}"><div class="tl-line"><span>${rowTitle}</span><span class="tl-reading"></span></div>${graph}${timing}</div>`;
  }).join("");
  host.classList.add("term-lab");
  host.innerHTML = `<h2>${wording("交互对照", "Interactive comparison")}</h2>
    <div class="term-lab-stage">${stageRows}</div>
    <div class="tl-controls"><label class="tl-field"><span>${controlLabel}</span><output aria-live="off"></output><input type="range" class="tl-control" min="${lab.min}" max="${lab.max}" step="${lab.step}" value="${lab.initial}"></label>
    ${gradient ? "" : `<label class="tl-field"><span>${wording("演示时间", "Demo time")}</span><output aria-live="off"></output><input type="range" class="tl-time" min="0" max="${duration}" step="0.01"></label><button type="button" class="tl-play"></button>`}</div>
    ${slug === "client-side-prediction" ? `<p class="tl-input-state"><span>${eventText}</span> · <span class="tl-input-value"></span></p>` : ""}`;
  const events = new AbortController();
  const range = host.querySelector<HTMLInputElement>(".tl-control")!;
  const timeRange = host.querySelector<HTMLInputElement>(".tl-time");
  const play = host.querySelector<HTMLButtonElement>(".tl-play");
  const readings = [...host.querySelectorAll<HTMLElement>(".tl-reading")];
  const dots = [...host.querySelectorAll<HTMLElement>(".tl-runway")];
  const ramps = [...host.querySelectorAll<HTMLCanvasElement>(".tl-ramp")];
  const output = host.querySelectorAll("output");
  const inputState = host.querySelector<HTMLElement>(".tl-input-value");
  let time = slug === "client-side-prediction" ? 0.91 : 1.1;
  let frame = 0;
  let playing = false;
  let previous = 0;
  const listen = { signal: events.signal };
  function drawMotion() {
    const positions = comparePositions(slug, time, range.valueAsNumber);
    dots.forEach((runway, i) => {
      runway.style.transform = `translateX(${clamp(positions[i]) * 100}%)`;
      readings[i].textContent = `${Math.round(clamp(positions[i]) * 100)}%`;
    });
    timeRange!.value = String(time);
    const timestamp = time.toFixed(2) + " s";
    output[1].textContent = timestamp;
    timeRange!.setAttribute("aria-valuetext", timestamp);
    if (inputState) inputState.textContent = time < inputAt ? wording("等待按下", "Waiting") : time < inputAt + 1.35 ? wording("按住移动键", "Move held") : wording("已松开", "Released");
  }
  function updateControl() {
    const value = range.valueAsNumber;
    const formatted = String(value) + (lab.unit === "%" ? "%" : lab.unit ? " " + lab.unit : "");
    output[0].textContent = formatted;
    range.setAttribute("aria-label", controlLabel);
    range.setAttribute("aria-valuetext", formatted);
    if (gradient) {
      drawRamp(ramps[0], value, slug === "color-banding" ? "smooth" : "quantized");
      drawRamp(ramps[1], value, slug === "color-banding" ? "quantized" : "dither");
      readings[0].textContent = slug === "color-banding" ? wording("参考", "Reference") : String(value);
      readings[1].textContent = String(value);
    } else {
      if (pacing) {
        const dt = 1000 / 12;
        const bias = value / 100;
        const bars = host.querySelectorAll<HTMLElement>(".tl-row-1 .tl-intervals i");
        bars.forEach((bar, i) => { bar.style.flexGrow = String(i % 2 ? 1 - bias : 1 + bias); });
        // Keep frame times visible even when playback is paused.
        const row = host.querySelectorAll<HTMLElement>(".tl-line > span:first-child");
        row[0].textContent = label(lab.rows[0]) + " · " + dt.toFixed(0) + " ms";
        row[1].textContent = label(lab.rows[1]) + " · " + (dt * (1 + bias)).toFixed(0) + " / " + (dt * (1 - bias)).toFixed(0) + " ms";
      }
      drawMotion();
    }
  }
  function setPlaying(next: boolean) {
    cancelAnimationFrame(frame);
    frame = 0;
    playing = next;
    previous = 0;
    if (!play) return;
    play.textContent = playing ? wording("暂停", "Pause") : time >= duration ? wording("重播", "Replay") : wording("播放", "Play");
    if (playing) frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    if (!playing) return;
    if (previous) time = Math.min(duration, time + (now - previous) / 1000);
    previous = now;
    drawMotion();
    if (time >= duration) setPlaying(false);
    else frame = requestAnimationFrame(tick);
  }
  range.addEventListener("input", updateControl, listen);
  if (play && timeRange) {
    timeRange.setAttribute("aria-label", wording("演示时间", "Demo time"));
    timeRange.addEventListener("pointerdown", () => setPlaying(false), listen);
    timeRange.addEventListener("keydown", (event) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) setPlaying(false);
    }, listen);
    timeRange.addEventListener("input", () => {
      time = timeRange.valueAsNumber;
      setPlaying(false);
      drawMotion();
    }, listen);
    play.addEventListener("click", () => {
      if (!playing && time >= duration) time = 0;
      setPlaying(!playing);
    }, listen);
    setPlaying(false);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) setPlaying(false); }, listen);
  function dispose() {
    events.abort();
    cancelAnimationFrame(frame);
    playing = false;
  }
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) setPlaying(false);
    else dispose();
  }, listen);
  updateControl();
  return dispose;
}
