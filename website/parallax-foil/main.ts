import "./style.css";
import { markPreviewReady } from "../ui/preview-ready";
import { copyText, offerManualCopy } from "../clipboard";
import { createBaseline } from "../rendering/backend";
import { observePreviewSize, runPreviewFrames } from "../ui/preview-frames";
import { createParameterHistory } from "../ui/parameter-history-core";
import entry from "../../skills/parallax-foil/entry.json";
import { createPrint, loadArt, parts, type Part, type Settings } from "../../skills/parallax-foil/src/index";

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = document.querySelector("canvas")!;
const surface = get("preview-stage");
const status = get("status");
const query = new URLSearchParams(location.search);
if (window.parent !== window && window.name === "gamedev-detail-preview")
  document.documentElement.dataset.previewEmbedded = "effect";
const legacy = query.get("v") === "3";
const media = matchMedia("(prefers-reduced-motion: reduce)");
const play = get<HTMLButtonElement>("play");
let playing = !legacy && !media.matches && document.documentElement.dataset.uiMotion !== "off";
let en = !(query.get("lang") || document.documentElement.lang).startsWith("zh");
for (const { key, label, min, max, step, default: value } of entry.controls) {
  const row = document.createElement("label");
  const title = document.createElement("span");
  title.textContent = label.zh;
  title.dataset.en = label.en;
  const input = document.createElement("input");
  Object.assign(input, { type: "range", id: key, min, max, step, defaultValue: value });
  row.append(title, document.createElement("output"), input);
  get("controls").append(row);
}
function updatePlay() {
  const text = playing ? (en ? "Pause lighting" : "暂停光效") : en ? "Play lighting" : "播放光效";
  play.title = text;
  play.setAttribute("aria-label", text);
  play.setAttribute("aria-pressed", String(playing));
  play.querySelector("path")!.setAttribute("d", playing ? "M8 5v14M16 5v14" : "M5 3v18l15-9z");
}
const names = {
  all: ["合成", "All"],
  background: ["远景", "Sky"],
  figure: ["人物", "Figure"],
  blade: ["刀刃", "Blade"],
  chips: ["碎片", "Shards"],
  frame: ["框字", "Frame"],
};
function translate() {
  document.documentElement.lang = en ? "en" : "zh-CN";
  document.title = en ? "Parallax foil · Ichigo Kurosaki" : "视差闪卡 · 黑崎一护";
  get("language").textContent = en ? "中文" : "EN";
  updatePlay();
  document.querySelectorAll<HTMLElement>("[data-en]").forEach((el) => {
    el.dataset.zh ??= el.dataset.label ?? el.textContent!;
    const text = en ? el.dataset.en! : el.dataset.zh;
    if (el.dataset.label) {
      el.setAttribute("aria-label", text);
      el.title = text;
    } else el.textContent = text;
  });
}
get("language").onclick = () => {
  en = !en;
  const url = new URL(location.href);
  url.searchParams.set("lang", en ? "en" : "zh");
  history.replaceState(history.state, "", url);
  translate();
};
translate();
get("retry").onclick = () => location.reload();
function message(text: string, retry = false) {
  status.hidden = !text;
  status.querySelector("span")!.textContent = text;
  get("retry").hidden = !retry;
}

const knobs = ["depth", "foil", "sparkle", "outline", "bloom", "speed"] as const;
const range = (id: string) => get<HTMLInputElement>(id);
const initial: Settings = {
  yaw: legacy ? 16 : -17,
  pitch: legacy ? -3 : 4,
  part: "all",
  depth: range("depth").valueAsNumber,
  foil: range("foil").valueAsNumber,
  sparkle: legacy ? 95 : range("sparkle").valueAsNumber,
  outline: legacy ? 110 : range("outline").valueAsNumber,
  bloom: legacy ? 115 : range("bloom").valueAsNumber,
  speed: range("speed").valueAsNumber,
};
const state = { ...initial };
const clamp = (value: number, max: number, min = -max) => Math.min(max, Math.max(min, value));
function readView() {
  const params = new URLSearchParams(location.search);
  new URLSearchParams(location.hash.slice(1)).forEach((value, key) => params.set(key, value));
  Object.assign(state, initial);
  for (const key of knobs) {
    const input = range(key);
    const value = params.get(key)?.trim();
    if (value && Number.isFinite(Number(value))) {
      input.valueAsNumber = Number(value);
      state[key] = input.valueAsNumber;
    }
  }
  state.yaw = clamp(Number(params.get("yaw") ?? initial.yaw) || 0, 29);
  state.pitch = clamp(Number(params.get("pitch") ?? initial.pitch) || 0, 20);
  state.part = parts.find((part) => part === params.get("part")) ?? "all";
}
function remember() {
  const hash = new URLSearchParams();
  for (const key of Object.keys(initial) as (keyof Settings)[])
    if (state[key] !== initial[key]) hash.set(key, String(state[key]));
  const url = new URL(location.href);
  for (const key of Object.keys(initial)) url.searchParams.delete(key);
  url.hash = hash.toString();
  history.replaceState(history.state, "", url);
}

async function start() {
  const images = await loadArt();
  const renderer = createBaseline({ canvas, alpha: true, antialias: true });
  const events = new AbortController();
  const { signal } = events;
  const result = get("share-result");
  let clearShare = 0;
  get("share").onclick = async () => {
    remember();
    const link = location.href;
    const copied = await copyText(link);
    if (signal.aborted) return;
    clearTimeout(clearShare);
    result.hidden = false;
    result.querySelector("span")!.textContent = copied
      ? en ? "Link copied" : "链接已复制"
      : en ? "Copy this link" : "请手动复制链接";
    const field = result.querySelector("input")!;
    field.setAttribute("aria-label", en ? "View link" : "当前视角链接");
    offerManualCopy(field, link, copied);
    if (copied) clearShare = window.setTimeout(() => { result.hidden = true; }, 1800);
  };
  result.querySelector("input")!.onblur = () => { result.hidden = true; };
  let print: ReturnType<typeof createPrint> | undefined = createPrint(images);
  const edits = createParameterHistory(document.body);
  readView();
  let size = [1, 1];
  let pendingDraw = 0;
  // Negative time keeps the original static finish for v3 links and users
  // who prefer reduced motion. Pausing later holds the exact current frame.
  let seconds = playing ? 0 : -1;
  let stopFrames: (() => void) | undefined;
  function draw() {
    if (pendingDraw) cancelAnimationFrame(pendingDraw);
    pendingDraw = 0;
    if (!print) return;
    if (canvas.width !== size[0] || canvas.height !== size[1]) renderer.setSize(size[0], size[1], false);
    print.render(renderer, state, size[0], size[1], false, seconds);
  }
  function animate() {
    stopFrames?.();
    stopFrames = undefined;
    updatePlay();
    if (!playing || !print) return;
    seconds = Math.max(seconds, 0);
    let pending = 0,
      budget = 0;
    stopFrames = runPreviewFrames(canvas, (_now, elapsed) => {
      const dt = Math.min(0.08, elapsed);
      pending += dt;
      budget += dt;
      if (budget + 1e-7 < 1 / 60) return;
      seconds += (pending * state.speed) / 100;
      pending = 0;
      budget = Math.max(0, budget - Math.floor((budget + 1e-7) * 60) / 60);
      draw();
    });
  }
  play.onclick = () => {
    playing = !playing;
    animate();
  };
  media.addEventListener(
    "change",
    () => {
      playing = !legacy && !media.matches && document.documentElement.dataset.uiMotion !== "off";
      animate();
    },
    { signal },
  );
  function resize() {
    const w = surface.clientWidth,
      h = surface.clientHeight;
    if (!w || !h) return;
    // Keep fine foil flakes subpixel on small, low-DPI preview surfaces.
    const ratio = Math.min(2, Math.max(window.devicePixelRatio, 650 / h));
    size = [Math.round(w * ratio), Math.round(h * ratio)];
    draw();
  }
  function syncControls() {
    for (const key of knobs) {
      const input = range(key);
      input.valueAsNumber = state[key];
      const min = Number(input.min);
      input.style.setProperty("--progress", ((state[key] - min) / (Number(input.max) - min)) * 100 + "%");
      input.parentElement!.querySelector("output")!.value = state[key] + "%";
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>("#layers button"))
      button.setAttribute("aria-pressed", String(button.dataset.part === state.part));
    const save = get("save").querySelector("span")!;
    [save.dataset.zh, save.dataset.en] =
      state.part === "all" ? ["导出正面", "Export front"] : ["导出图层", "Export layer"];
    save.textContent = en ? save.dataset.en : save.dataset.zh;
  }
  window.addEventListener(
    "hashchange",
    () => {
      edits.clear();
      readView();
      syncControls();
      draw();
    },
    { signal },
  );
  function change(patch: Partial<Settings>) {
    const keys = (Object.keys(patch) as (keyof Settings)[]).filter((k) => state[k] !== patch[k]);
    if (!keys.length) return;
    edits.batch(() => {
      for (const k of keys) {
        edits.record(k, state[k], patch[k]!, (value) => Object.assign(state, { [k]: value }));
      }
      Object.assign(state, patch);
    });
    if ("part" in patch || knobs.some((key) => key in patch)) syncControls();
    if (!drag) draw();
    else if (!stopFrames) pendingDraw ||= requestAnimationFrame(draw);
  }
  edits.subscribe(() => {
    get<HTMLButtonElement>("undo").disabled = !edits.canUndo;
  });
  document.body.addEventListener(
    "parameterreplay",
    () => {
      syncControls();
      draw();
      remember();
    },
    { signal },
  );
  get("undo").onclick = () => edits.undo();
  get("reset").onclick = () => {
    change(initial);
    remember();
  };
  for (const key of knobs) {
    const input = range(key);
    input.oninput = () => change({ [key]: input.valueAsNumber });
    input.onchange = remember;
  }
  const face = (yaw: number, pitch: number) => {
    change({ yaw: clamp(Math.round(yaw * 10) / 10, 29), pitch: clamp(Math.round(pitch * 10) / 10, 20) });
  };
  const home = () => {
    face(0, 0);
    remember();
  };
  get("left").onclick = () => {
    face(-24, 6);
    remember();
  };
  get("right").onclick = () => {
    face(24, -6);
    remember();
  };
  get("center").onclick = home;
  get("focus").onclick = () => {
    get("focus").setAttribute("aria-pressed", String(document.body.classList.toggle("focus")));
  };
  let drag: { pointer: number; x: number; y: number; yaw: number; pitch: number } | undefined;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch };
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const scale = 110 / Math.min(canvas.clientWidth, canvas.clientHeight);
      // Accumulate sub-degree deltas, but never accumulate overshoot at a stop.
      drag.yaw = clamp(drag.yaw - (e.clientX - drag.x) * scale, 29);
      drag.pitch = clamp(drag.pitch + (e.clientY - drag.y) * scale, 20);
      drag.x = e.clientX;
      drag.y = e.clientY;
      face(drag.yaw, drag.pitch);
    },
    { signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (e) => {
      if (drag?.pointer !== e.pointerId) return;
      drag = undefined;
      if (pendingDraw) draw();
      remember();
    },
    { signal },
  );
  canvas.addEventListener("dblclick", home, { signal });
  canvas.addEventListener(
    "keydown",
    (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) play.click();
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        return home();
      }
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowUp") - Number(e.key === "ArrowDown");
      face(state.yaw + 3 * dx, state.pitch + 3 * dy);
      remember();
    },
    { signal },
  );

  // A plate proof has the source dimensions and no camera-dependent finish.
  function proof(part: Part, width: number) {
    if (!print) throw new Error("Print surface unavailable");
    renderer.setSize(width, width * 1.5, false);
    print.render(renderer, { ...initial, part, yaw: 0, pitch: 0 }, width, width * 1.5, true);
  }
  for (const part of parts) {
    const button = document.createElement("button");
    const img = new Image();
    img.alt = "";
    proof(part, 96);
    img.src = canvas.toDataURL("image/png");
    button.dataset.part = part;
    const label = document.createElement("span");
    [label.dataset.zh, label.dataset.en] = names[part];
    button.append(img, label);
    button.onclick = () => {
      change({ part });
      remember();
    };
    get("layers").append(button);
  }
  const capture = get<HTMLButtonElement>("capture");
  const save = get<HTMLButtonElement>("save");
  function download(view: boolean) {
    if (!print) return;
    const activePrint = print;
    const name = view ? `foil-${state.part}-view-${state.yaw}-${state.pitch}.png` : `foil-${state.part}.png`;
    capture.disabled = save.disabled = true;
    try {
      if (view) {
        renderer.setSize(1440, 2160, false);
        print.render(renderer, state, 1440, 2160, false, seconds);
      } else proof(state.part, 1024);
      // toBlob takes a snapshot synchronously. Restore the on-screen buffer
      // immediately, while the browser encodes the full-resolution PNG.
      canvas.toBlob((blob) => {
        if (signal.aborted || print !== activePrint) return;
        capture.disabled = save.disabled = false;
        if (!blob) return message(en ? "Could not save PNG" : "PNG 保存失败", true);
        const link = document.createElement("a");
        link.download = name;
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      });
    } catch (error) {
      console.error(error);
      capture.disabled = save.disabled = false;
      message(en ? "Could not save PNG" : "PNG 保存失败", true);
    } finally {
      draw();
    }
  }
  capture.onclick = () => download(true);
  save.onclick = () => download(false);
  play.disabled = capture.disabled = save.disabled = false;
  translate();
  const stopResize = observePreviewSize(surface, resize);
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      stopFrames?.();
      stopFrames = undefined;
      play.disabled = capture.disabled = save.disabled = true;
      // Detach the old framebuffer disposal listeners before Three creates
      // the restored context. A later resize must only release live handles.
      print?.dispose();
      print = undefined;
      message(en ? "Graphics interrupted" : "图形上下文中断", true);
    },
    { signal },
  );
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      print = createPrint(images);
      play.disabled = capture.disabled = save.disabled = false;
      resize();
      animate();
      message("");
    },
    { signal },
  );
  function dispose() {
    clearTimeout(clearShare);
    cancelAnimationFrame(pendingDraw);
    stopFrames?.();
    events.abort();
    stopResize();
    edits.dispose();
    print?.dispose();
    renderer.dispose();
  }
  window.addEventListener(
    "pagehide",
    (e) => {
      if (!e.persisted) dispose();
    },
    { signal },
  );
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  syncControls();
  resize();
  animate();
  message("");
  surface.dataset.ready = "true";
  markPreviewReady("skills:parallax-foil");
}

start().catch((error) => {
  console.error(error);
  message(en ? "Unable to load the print" : "卡面载入失败", true);
  surface.dataset.ready = "false";
  markPreviewReady();
});
