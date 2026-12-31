import { translate } from "./language";
import { savedPreviewQuery } from "./catalog/preview-default-state";
import { setIconAction, type ActionIcon } from "./ui/action-icons";
import { scene } from "./scene";
import { loadQuinn } from "./catalog/preview-model";
import { inkBrushRanges } from "./ink-slash/brush-ranges";
import { createTextureReplacements } from "./ui/texture-replacements";
import { mountMaterialTextures } from "./ui/material-textures";
import { runPreviewFrames } from "./ui/preview-frames";
import type { ParameterHistory } from "./ui/parameter-history";
import { duration, type Style } from "../skills/ink-slash/src";
export async function start() {
  let dirty = true;
  const el = (id: string) => document.getElementById(id)!,
    demo = scene(document.querySelector("canvas")!, () => { dirty = true; }, await loadQuinn()),
    settings = demo.fx.settings;
  try {
    await demo.fx.ready;
    // Upload both maps and compile the impact materials before playback starts.
    const initialTime = demo.time;
    demo.seek(3.66);
    demo.seek(initialTime);
  } catch (error) {
    demo.dispose();
    throw error;
  }
  const maps = createTextureReplacements(() => parameterEdits, () => {
    demo.resetHistory();
    changedParameters();
  });
  const textures = mountMaterialTextures(el("ink-effect-parameters"), [demo.fx.root], "ink-slash", maps);
  const timeline = el("timeline") as HTMLInputElement;
  timeline.max = String(duration);
  el("focus-subject").onclick = demo.focusSubject;
  el("reset-view").onclick = () => { demo.resetView(); demo.restoreCamera(savedPreviewQuery().get("camera")); };
  function label(id: string, text: string, glyph: ActionIcon) {
    const node = el(id);
    if (node.dataset.t === text) return;
    node.dataset.t = text;
    const [en, zh] = text.split("|");
    setIconAction(node, glyph, translate(en, zh));
  }
  function pressed(id: string, active: boolean) {
    const node = el(id);
    const state = String(active);
    if (node.ariaPressed !== state) node.ariaPressed = state;
  }
  function sync() {
    pressed("auto", demo.auto);
    pressed("slow", demo.slow);
    pressed("pause", demo.paused);
    pressed("mute", demo.sound.muted);
    label("pause", demo.paused ? "Resume|继续" : "Pause|暂停", demo.paused ? "play" : "pause");
    el("mute").hidden = !demo.sound.available;
    label("mute", demo.sound.muted ? "Unmute|开声" : "Mute|静音", demo.sound.muted ? "muted" : "sound");
    timeline.value = String(demo.time);
  }
  function clean(on: boolean) {
    document.body.classList.toggle("clean", on);
    pressed("clean", on);
    label("clean", on ? "Exit clean view|退出纯净展示" : "Clean view|纯净展示", on ? "collapse" : "expand");
    if (on) window.scrollTo(0, 0);
    dirty = true;
  }
  el("clean").onclick = () => clean(!document.body.classList.contains("clean"));
  el("play").onclick = () => demo.play(undefined, true);
  el("pause").onclick = () => {
    if (demo.time >= duration) demo.play();
    else demo.paused = !demo.paused;
    sync();
  };
  el("auto").onclick = () => {
    demo.auto = !demo.auto;
    if (demo.auto && demo.time >= duration) demo.play();
    sync();
  };
  el("slow").onclick = () => {
    demo.slow = !demo.slow;
    sync();
  };
  el("mute").onclick = () => {
    demo.sound.muted = !demo.sound.muted;
    sync();
  };
  timeline.oninput = () => {
    demo.paused = true;
    demo.seek(timeline.valueAsNumber);
    sync();
  };
  for (const type of ["click", "keydown"])
    window.addEventListener(type, () => demo.sound.unlock(), {
      capture: true,
      once: true,
    });
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === "Escape" && document.body.classList.contains("clean")) clean(false);
    // Space belongs to the focused control when adjusting the inspector or navigating links.
    const previewFocused = e.target === document.body || e.target === document.documentElement ||
      e.target === demo.renderer.domElement;
    if (e.code === "Space" && previewFocused && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) demo.play(0, true);
    }
  });
  let parameterEdits: ParameterHistory | undefined;
  const refresh: (() => void)[] = [];
  function changedParameters() {
    dirty = true;
    el("fields").dispatchEvent(new Event("inkparameterschange", { bubbles: true }));
  }
  const ranges = inkBrushRanges(demo.quality.mobile);
  function field(
    group: string,
    text: string,
    key: string,
    read: () => number | string,
    write: (v: string) => void,
    min?: number,
    max?: number,
    step = 0.01,
  ) {
    const row = document.createElement("label"),
      title = document.createElement("span"),
      input = document.createElement("input"),
      value = document.createElement("output");
    title.dataset.t = text;
    input.id = key;
    input.type = min === undefined ? "color" : "range";
    if (min !== undefined) Object.assign(input, { min, max, step });
    const update = () => {
      input.value = String(read());
      value.textContent = input.value;
    };
    refresh.push(update);
    function apply(value: number | string) {
      demo.resetHistory();
      write(String(value));
      update();
      changedParameters();
    }
    input.oninput = () => {
      const before = read();
      apply(input.value);
      parameterEdits?.record(input, before, read(), apply);
    };
    row.append(title, input, value);
    el(group).append(row);
  }
  field(
    "fields",
    "Reach|范围",
    "radius",
    () => settings.radius,
    (v) => (settings.radius = +v),
    ...ranges.radius,
  );
  field(
    "fields",
    "Speed|速度",
    "speed",
    () => settings.speed,
    (v) => (settings.speed = +v),
    ...ranges.speed,
  );
  field(
    "fields",
    "Ink|墨色",
    "color",
    () => settings.color,
    (v) => (settings.color = v),
  );
  field(
    "fields",
    "Dry brush|飞白",
    "dry",
    () => settings.dry,
    (v) => (settings.dry = +v),
    ...ranges.dry,
  );
  field(
    "fields",
    "Width|笔宽",
    "width",
    () => settings.width,
    (v) => (settings.width = +v),
    0.45,
    1.65,
  );
  field(
    "fields",
    "Particles|粒子",
    "count",
    () => settings.count,
    (v) => (settings.count = +v),
    ...ranges.count,
  );
  field(
    "advanced",
    "Bloom|辉光",
    "bloom",
    () => demo.tuning.bloom,
    (v) => (demo.tuning.bloom = +v),
    0,
    1.8,
  );
  field(
    "advanced",
    "Exposure|曝光",
    "exposure",
    () => demo.tuning.exposure,
    (v) => (demo.tuning.exposure = +v),
    0.4,
    2,
  );
  field(
    "advanced",
    "Shake|震动",
    "shake",
    () => demo.tuning.shake,
    (v) => (demo.tuning.shake = +v),
    0,
    2,
  );
  field("advanced", "Shockwave|冲击波强度", "shockwave",
    () => demo.tuning.shockwave, v => (demo.tuning.shockwave = +v), 0, 2);
  field("advanced", "Impact flash|命中闪光", "impactFlash",
    () => demo.tuning.impactFlash, v => (demo.tuning.impactFlash = +v), 0, 1.3);
  const names = {
    ink: "Ink & Vermilion|玄墨",
    moon: "Moonlit Ink|月白",
    astral: "Astral Ink|幻彩",
  };
  function reflectParameters() {
    for (const child of el("presets").children)
      child.setAttribute("aria-pressed", String(child.id === settings.style));
    refresh.forEach(update => update());
    changedParameters();
  }
  function snapshot() {
    return { brush: { ...settings }, tuning: { ...demo.tuning } };
  }
  function applySnapshot(state: ReturnType<typeof snapshot>) {
    Object.assign(settings, state.brush);
    Object.assign(demo.tuning, state.tuning);
    demo.resetHistory();
    reflectParameters();
  }
  function select(style: Style) {
    demo.select(style);
    reflectParameters();
  }
  for (const style of Object.keys(names) as Style[]) {
    const b = document.createElement("button");
    b.id = style;
    b.dataset.t = names[style];
    b.onclick = () => {
      const before = snapshot();
      select(style);
      const after = snapshot();
      if (JSON.stringify(before) !== JSON.stringify(after))
        parameterEdits?.action(() => applySnapshot(before), () => applySnapshot(after));
      if (demo.time >= duration) demo.play();
    };
    el("presets").append(b);
  }
  select("ink");
  let defaults = snapshot();
  function resetBrush() {
    maps.reset();
    const before = snapshot();
    if (JSON.stringify(before.brush) === JSON.stringify(defaults.brush)) return;
    const after = { brush: defaults.brush, tuning: before.tuning };
    applySnapshot(after);
    parameterEdits?.action(() => applySnapshot(before), () => applySnapshot(after));
  }
  function resetTuning() {
    const before = snapshot();
    const after = { brush: before.brush, tuning: defaults.tuning };
    if (JSON.stringify(before.tuning) === JSON.stringify(after.tuning)) return;
    applySnapshot(after);
    parameterEdits?.action(() => applySnapshot(before), () => applySnapshot(after));
  }
  sync();
  let stopFrames = () => {};
  function tick(_now: number, elapsed: number) {
    demo.updateFlight(elapsed);
    if (!demo.paused || dirty || demo.needsSamples()) {
      // The pose is sampled analytically and cues cover the elapsed interval.
      // Keep pace at 10 Hz but limit jumps across a long foreground stall.
      demo.step(Math.min(0.12, elapsed));
      sync();
      dirty = false;
    }
  }
  if (
    import.meta.env.DEV &&
    new URLSearchParams(location.search).has("capture")
  )
    Object.assign(window, { demo });

  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      stopFrames();
      maps.dispose();
      textures?.dispose();
      demo.dispose();
    }
  });
  let initialFrameReady = false;
  return {
    finishInitialFrame() {
      if (initialFrameReady) return;
      initialFrameReady = true;
      demo.step(0); sync(); dirty = false;
      if (!(import.meta.env.DEV && new URLSearchParams(location.search).has("capture")))
        stopFrames = runPreviewFrames(document.querySelector("canvas")!, tick);
    },
    bindParameterHistory(history: ParameterHistory) { parameterEdits = history; },
    captureDefaults() { defaults = snapshot(); },
    maps,
    brushSettings: { canReset: () => maps.canReset() || JSON.stringify(settings) !== JSON.stringify(defaults.brush), reset: resetBrush },
    sceneSettings: { canReset: () => JSON.stringify(demo.tuning) !== JSON.stringify(defaults.tuning), reset: resetTuning },
    write(query: URLSearchParams) {
      const camera = demo.cameraSnapshot();
      if (camera) query.set("camera", camera);
      if (demo.paused) query.set("t", String(Number(demo.time.toFixed(4))));
      if (demo.direction) query.set("angle", String(Number(demo.direction.toFixed(8))));
      query.set("auto", demo.auto ? "1" : "0");
      if (demo.slow || savedPreviewQuery().has("slow")) query.set("slow", demo.slow ? "1" : "0");
    },
    restore(query: URLSearchParams) {
      const angle = query.get("angle");
      if (angle?.trim() && Number.isFinite(Number(angle))) {
        const paused = demo.paused;
        demo.play(Number(angle) % (Math.PI * 2));
        demo.paused = paused;
      }
      if (query.has("auto")) demo.auto = query.get("auto") === "1";
      if (query.has("slow")) demo.slow = query.get("slow") === "1";
      const time = query.get("t");
      if (time?.trim() && Number.isFinite(Number(time))) {
        demo.paused = true;
        demo.seek(Number(time));
      }
      demo.restoreCamera(query.get("camera"));
      dirty = true;
      sync();
    },
  };
}
