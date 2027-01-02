import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createStudio, createStudioCamera, configureStudioOrbit } from "../../catalog/studio";
import { acquirePreviewRuntime } from "../../ui/preview-runtime";
import { mountAttackSound } from "../../ui/attack-sound";
import { palmLight } from "../../../skills/instanced-grass/src/quinn-npr";
import { createMountainCleave } from "../../animation/mountain-cleave";
import { endFrame, hz } from "../../animation/mountain-poses";
import { curves } from "../../animation/quinn-motion";
import { bladePath } from "./edge";
import { spectacle } from "./burst";
import audioUrl from "./jian.mp3?url";

const el = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = el<HTMLCanvasElement>("stage"),
  status = el("status");
const seek = el<HTMLInputElement>("seek"),
  play = el("play"),
  counter = el("counter");
const speed = el<HTMLSelectElement>("speed"),
  angle = el<HTMLSelectElement>("angle");
const modes = [...document.querySelectorAll<HTMLButtonElement>("button[data-mode]")];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
const capture = query.has("capture");
if (capture) document.body.setAttribute("data-capture", "");
type Mode = "full" | "solo" | "edge";
type View = "hero" | "side" | "reverse" | "front" | "top";
declare global {
  interface Window {
    jianStudy?: { render(f: number, mode: Mode, view: View): void; hits: number[] };
  }
}

// One uninterrupted shot. Retreat before the high arc and let the weight of
// the final cut settle before the camera follows the recovery.
const [zAt, yAt, heightAt, yawAt, pitchAt] = curves([
  [0, -0.36, 1.18, 3.13, -57, 7],
  [24, -0.61, 1.2, 3.31, -62, 8],
  [36, -0.21, 1.24, 3.72, -60, 11],
  [49, 0.35, 1.62, 4.19, -57, 12],
  [61, 0.61, 1.52, 3.79, -54, 15],
  [78, 0.75, 1.39, 3.91, -46, 18],
  [96, 0.54, 1.26, 3.58, -54, 14],
  [114, 0.74, 1.77, 4.28, -62, 6],
  [134, 0.93, 1.47, 3.77, -72, 2],
  [145, 1.01, 1.48, 3.67, -76, 2],
  [158, 1.61, 1.88, 4.66, -75, 6],
  [164, 2.02, 1.85, 4.87, -74, 7],
  [170, 2.25, 1.81, 4.94, -72, 7],
  [175, 2.28, 1.54, 4.84, -70, 8],
  [182, 2.34, 1.23, 4.42, -69, 9],
  [191, 2.34, 1.17, 3.71, -68, 10],
  [205, 1.96, 1.19, 3.58, -64, 9],
  [227, 0.86, 1.3, 3.63, -56, 7],
  [248, 0.25, 1.45, 3.83, -53, 5],
  [269, -0.3, 1.28, 3.26, -55, 6],
  [288, -0.36, 1.18, 3.13, -57, 7],
]);

// On the opposite side the foreground arc approaches the camera. Lead it
// into the empty space on the left before the blade reaches the floor.
const [reverseZ, reverseY, reverseHeight, reverseYaw, reversePitch] = curves([
  [0, -0.33, 1.18, 3.23, 66, 8],
  [26, -0.71, 1.23, 3.55, 74, 9],
  [38, -0.22, 1.4, 3.92, 71, 12],
  [50, 0.51, 1.76, 4.54, 63, 13],
  [62, 0.79, 1.52, 4.0, 58, 18],
  [76, 1.04, 1.24, 3.91, 49, 26],
  [94, 0.64, 1.25, 3.53, 58, 16],
  [114, 0.84, 1.76, 4.13, 68, 6],
  [130, 0.92, 1.63, 3.78, 73, 4],
  [145, 0.95, 1.45, 3.62, 76, 4],
  [159, 1.75, 1.78, 4.58, 79, 7],
  [167, 2.29, 1.8, 4.76, 79, 7],
  [173, 2.5, 1.74, 4.8, 78, 7],
  [184, 2.46, 1.22, 4.3, 75, 10],
  [198, 2.08, 1.15, 3.58, 69, 11],
  [220, 0.94, 1.29, 3.47, 61, 9],
  [247, 0.31, 1.46, 3.63, 62, 6],
  [271, -0.22, 1.28, 3.3, 64, 7],
  [288, -0.33, 1.18, 3.23, 66, 8],
]);

let release: (() => void) | undefined;
function close() {
  release?.();
  release = undefined;
  delete window.jianStudy;
}
if (import.meta.hot) import.meta.hot.dispose(close);
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) close();
});

async function main() {
  const runtime = acquirePreviewRuntime({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    alpha: true,
    preserveDrawingBuffer: capture,
  });
  const { renderer, signal } = runtime;
  release = () => runtime.dispose(false);
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "mountain-cleave");
  runtime.defer(studio.dispose);
  const orbit = new OrbitControls(camera, canvas);
  configureStudioOrbit(orbit, 0.4, 75);
  orbit.enablePan = false;
  orbit.enableDamping = false;
  studio.setLightOrbit(orbit);
  runtime.defer(() => orbit.dispose());

  const source = new T.Vector3(),
    tint = new T.Color(),
    power = { value: 0 };
  const actor = await createMountainCleave(palmLight(source, tint, power));
  if (signal.aborted) {
    actor.dispose();
    return;
  }
  runtime.defer(() => {
    studio.detachSubject(actor.root);
    actor.dispose();
  });
  const path = bladePath(actor);
  const fx = spectacle(path, source, tint, power);
  runtime.defer(fx.dispose);
  scene.add(actor.root, fx.root);
  studio.attachSubject([actor.root], actor.bounds, 0);
  studio.shadowLight.shadow.mapSize.set(1024, 1024);
  await studio.settleEnvironment();
  if (signal.aborted) return;
  const sound = mountAttackSound(canvas, (_, zh) => zh, audioUrl);
  document.querySelector(".modes")!.append(sound.button);
  runtime.defer(sound.dispose);

  let frame = T.MathUtils.clamp(Number(query.get("frame")) || 0, 0, endFrame);
  let running = !capture && !reduced.matches && !query.has("paused");
  let view: View = "hero",
    mode: Mode = "full",
    custom = false,
    dirty = true;
  const look = new T.Vector3();
  const fixed = { side: [-89, 7], front: [-7, 10], top: [-74, 62] };
  const beats = [
    { name: "撩云", mark: 46, begin: 25 },
    { name: "回澜", mark: 79, begin: 61 },
    { name: "蓄势", mark: 144, begin: 101 },
    { name: "断岳", mark: 170, begin: 154 },
  ];
  function shot() {
    const moving = view === "hero" || view === "reverse";
    const [yaw, pitch] =
      view === "hero"
        ? [yawAt(frame), pitchAt(frame)]
        : view === "reverse"
          ? [reverseYaw(frame), reversePitch(frame)]
          : fixed[view];
    const width = moving ? 5.94 : 8;
    const base = view === "reverse" ? reverseHeight(frame) : moving ? heightAt(frame) : view === "top" ? 5.83 : 4.98;
    const padding = capture ? 1 : innerHeight < 510 ? 1.46 : 1.26;
    const size = Math.max(base * padding, width / camera.aspect);
    const bump = frame - path.impactFrame;
    const shock =
      mode === "full" && view === "hero" && !reduced.matches && bump >= 0
        ? 0.041 * Math.sin(bump * 1.8) * Math.exp(-bump * 0.29)
        : 0;
    const d = (0.5 * size) / Math.tan((camera.fov * Math.PI) / 360);
    const offset = capture ? 0 : Math.min(0.27, size * 0.048);
    const y = view === "reverse" ? reverseY(frame) : moving ? yAt(frame) : 1.67;
    const z = view === "reverse" ? reverseZ(frame) : moving ? zAt(frame) : 0.84;
    orbit.target.set(0, y - offset + shock, z);
    look.setFromSphericalCoords(d, Math.PI / 2 - (pitch * Math.PI) / 180, (yaw * Math.PI) / 180);
    camera.position.copy(orbit.target).add(look);
    orbit.update();
    camera.updateMatrixWorld(true);
  }
  function resize() {
    const w = capture ? 1920 : canvas.clientWidth,
      h = capture ? 1080 : canvas.clientHeight,
      dpr = capture ? 1 : Math.min(2, devicePixelRatio);
    renderer.setDrawingBufferSize(w, h, dpr);
    camera.aspect = w / h;
    camera.fov = 32;
    camera.near = 0.04;
    camera.far = 180;
    camera.updateProjectionMatrix();
    studio.resize(w, h, dpr);
    studio.resetHistory();
    dirty = true;
  }
  const buttons = beats.map(({ name, mark }) => {
    const button = document.createElement("button");
    button.textContent = name;
    button.addEventListener("click", () => scrub(mark), { signal });
    el("beats").append(button);
    const tick = document.createElement("i");
    tick.style.left = (100 * mark) / endFrame + "%";
    el("ticks").append(tick);
    return button;
  });
  runtime.defer(() => {
    el("beats").replaceChildren();
    el("ticks").replaceChildren();
  });
  function draw() {
    if (!custom) shot();
    actor.sample(frame / hz);
    fx.sample(frame, camera, mode);
    scene.userData.studioTime = frame / hz;
    scene.userData.studioPaused = !running;
    studio.render();
    dirty = false;
    if (!capture) {
      const k = Math.round(frame);
      seek.value = String(k);
      counter.textContent = k + " / " + endFrame;
      seek.style.setProperty("--done", (frame * 100) / endFrame + "%");
      seek.setAttribute("aria-valuetext", "第 " + k + " 帧");
      buttons.forEach((b, i) =>
        b.setAttribute("aria-current", String(frame >= beats[i].begin && frame < (beats[i + 1]?.begin ?? 196))),
      );
    }
  }
  function state(on: boolean) {
    running = on;
    dirty = true;
    play.setAttribute("aria-label", on ? "暂停" : "播放");
    play.querySelector("path")!.setAttribute("d", on ? "M6 5h4v14H6ZM14 5h4v14h-4Z" : "M6 4 20 12 6 20Z");
    if (!on) sound.stop();
  }
  function scrub(value: number) {
    state(false);
    frame = T.MathUtils.clamp(value, 0, endFrame);
    studio.resetHistory();
    draw();
  }
  function toggle() {
    if (!running) {
      if (frame >= endFrame) frame = 0;
      sound.onPlay();
    }
    state(!running);
  }
  for (const b of modes)
    b.addEventListener(
      "click",
      () => {
        mode = b.dataset.mode as Mode;
        modes.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        dirty = true;
        studio.resetHistory();
      },
      { signal },
    );
  function reset() {
    view = angle.value as View;
    custom = false;
    dirty = true;
    studio.resetHistory();
  }
  angle.addEventListener("change", reset, { signal });
  el("reset").addEventListener("click", reset, { signal });
  play.addEventListener("click", toggle, { signal });
  el("prev").addEventListener("click", () => scrub(Math.round(frame) - 1), { signal });
  el("next").addEventListener("click", () => scrub(Math.round(frame) + 1), { signal });
  seek.addEventListener("input", () => scrub(seek.valueAsNumber), { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (!e.repeat) toggle();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        scrub(Math.round(frame) + (e.key === "ArrowLeft" ? -1 : 1));
      }
    },
    { signal },
  );
  reduced.addEventListener(
    "change",
    () => {
      if (reduced.matches) state(false);
    },
    { signal },
  );
  orbit.addEventListener("start", () => {
    custom = true;
  });
  orbit.addEventListener("change", () => {
    if (custom) {
      dirty = true;
      studio.resetHistory();
    }
  });
  canvas.addEventListener("webglcontextrestored", resize, { signal });
  if (!capture) runtime.observeSize(canvas, resize);
  resize();
  state(running);
  draw();
  status.hidden = true;
  canvas.dataset.ready = "true";
  if (capture) {
    window.jianStudy = {
      hits: beats.map((b) => b.mark),
      render(f, m, v) {
        mode = m;
        view = v;
        frame = T.MathUtils.clamp(f, 0, endFrame);
        custom = false;
        studio.resetHistory();
        draw();
      },
    };
  } else
    runtime.startFrames((_now, dt) => {
      if (running) {
        frame += dt * hz * Number(speed.value);
        if (frame >= endFrame) {
          frame %= endFrame;
          studio.resetHistory();
        }
        sound.sync(frame / hz, true, Number(speed.value));
        dirty = true;
      }
      if (dirty || studio.needsSamples()) draw();
    });
}
main().catch((error) => {
  console.error(error);
  close();
  status.hidden = false;
  status.textContent = "三维预览加载失败";
  const retry = document.createElement("button");
  retry.textContent = "重新加载";
  retry.onclick = () => location.reload();
  status.appendChild(retry);
});
