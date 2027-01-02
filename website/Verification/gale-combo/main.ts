import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createStudio, createStudioCamera, configureStudioOrbit } from "../../catalog/studio";
import { acquirePreviewRuntime } from "../../ui/preview-runtime";
import { createGaleCombo } from "../../animation/gale-combo";
import { last, fps } from "../../animation/gale-poses";
import { beats, measureStrikes } from "./contacts";
import { createImpact } from "./impact";

const el = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = el<HTMLCanvasElement>("stage"),
  status = el("status");
const seek = el<HTMLInputElement>("seek"),
  counter = el("counter");
const speed = el<HTMLSelectElement>("speed"),
  angle = el<HTMLSelectElement>("angle");
const play = el<HTMLButtonElement>("play");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const query = new URLSearchParams(location.search);
const capture = query.get("capture") === "1";
if (capture) document.body.setAttribute("data-capture", "");
const controls = [
  ...document.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("button,input,select"),
];
const modes = [...document.querySelectorAll<HTMLButtonElement>("button[data-mode]")];
const views = { hero: [-69, 8], side: [-90, 5], front: [3, 7], reverse: [72, 10], top: [-82, 48] } as const;
type View = keyof typeof views;
type Mode = "solo" | "contact" | "full";
type Study = { render(f: number, mode: Mode, view: View): void; hits: number[] };
declare global {
  interface Window {
    galeStudy?: Study;
  }
}
let release: (() => void) | undefined;
const close = () => {
  release?.();
  release = undefined;
  delete window.galeStudy;
};
if (import.meta.hot) import.meta.hot.dispose(close);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) close();
});

function failed(err: unknown) {
  console.error(err);
  close();
  status.hidden = false;
  status.textContent = "三维预览加载失败";
  const retry = document.createElement("button");
  retry.textContent = "重新加载";
  retry.onclick = () => location.reload();
  status.appendChild(retry);
}

async function start() {
  for (const button of controls) button.disabled = true;
  const runtime = acquirePreviewRuntime({
    canvas,
    antialias: false,
    alpha: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: capture,
  });
  const { renderer, signal } = runtime;
  release = () => runtime.dispose(false);
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "library");
  runtime.defer(studio.dispose);
  const orbit = new OrbitControls(camera, canvas);
  configureStudioOrbit(orbit, 0.5, 22);
  orbit.enableDamping = false;
  orbit.enablePan = false;
  studio.setLightOrbit(orbit);
  runtime.defer(() => orbit.dispose());

  const actor = await createGaleCombo();
  if (signal.aborted) {
    actor.dispose();
    return;
  }
  runtime.defer(() => {
    studio.detachSubject(actor.root);
    actor.dispose();
  });
  const paths = measureStrikes(actor);
  const impact = createImpact(paths);
  runtime.defer(() => {
    studio.detachSubject(impact.root);
    impact.dispose();
  });
  scene.add(actor.root, impact.root);
  studio.attachSubject(
    [actor.root, impact.target],
    new T.Box3(new T.Vector3(-0.93, 0, -0.62), new T.Vector3(0.81, 2.48, 3.66)),
    0,
  );
  // A full-body silhouette should still read in the restrained floor reflection.
  const shadow = studio.shadowLight.shadow;
  shadow.mapSize.set(1024, 1024);
  shadow.radius = 3;
  shadow.intensity = 0.85;
  await studio.settleEnvironment();
  if (signal.aborted) return;

  let frame = 0,
    running = false,
    dirty = true,
    custom = false,
    mode: Mode = "full",
    view: View = "hero";
  const buttons: HTMLButtonElement[] = [];
  const direction = new T.Vector3();
  function orient() {
    custom = false;
    const [yaw, pitch] = views[view];
    const ratio = camera.aspect;
    const wide = mode !== "solo";
    const targetZ = wide && view !== "front" ? 1.22 : 0.59;
    const height = (capture ? 3.16 : 3.65) * (innerHeight < 510 && !capture ? 1.15 : 1);
    const size = Math.max(height, (wide ? 4.62 : 3.42) / ratio);
    camera.fov = 30;
    const d = size / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    orbit.target.set(0, (wide ? 1.19 : 1.17) - (capture ? 0 : Math.min(0.28, size * 0.047)), targetZ);
    direction.setFromSphericalCoords(d, Math.PI / 2 - T.MathUtils.degToRad(pitch), T.MathUtils.degToRad(yaw));
    camera.position.copy(orbit.target).add(direction);
    orbit.maxDistance = d * 3;
    camera.near = 0.04;
    camera.far = 180;
    camera.updateProjectionMatrix();
    orbit.update();
    camera.updateMatrixWorld(true);
    studio.resetHistory();
    dirty = true;
  }
  function resize() {
    const w = capture ? 1920 : canvas.clientWidth,
      h = capture ? 1080 : canvas.clientHeight;
    const dpr = capture ? 1 : Math.min(devicePixelRatio, 2);
    renderer.setDrawingBufferSize(w, h, dpr);
    camera.aspect = w / h;
    studio.resize(w, h, dpr);
    if (!custom) orient();
    else {
      camera.updateProjectionMatrix();
      studio.resetHistory();
      dirty = true;
    }
  }
  function draw() {
    actor.sample(frame / fps);
    impact.target.visible = mode !== "solo";
    impact.fx.visible = mode === "full";
    impact.sample(frame, camera);
    scene.userData.studioTime = frame / fps;
    scene.userData.studioPaused = !running;
    studio.render();
    dirty = false;
  }
  function showTime() {
    seek.value = String(frame);
    seek.style.setProperty("--done", (100 * frame) / last + "%");
    seek.setAttribute("aria-valuetext", `第 ${Math.round(frame)} 帧`);
    counter.textContent = Math.round(frame) + " / " + last;
    buttons.forEach((b, i) =>
      b.setAttribute("aria-current", String(frame >= beats[i].start && frame < beats[i].end + 6)),
    );
  }
  function animate(on: boolean) {
    running = on;
    play.setAttribute("aria-label", on ? "暂停" : "播放");
    play.title = (on ? "暂停" : "播放") + "（空格）";
    play.querySelector("path")!.setAttribute("d", on ? "M6 5h4v14H6ZM14 5h4v14h-4Z" : "M6 4 20 12 6 20Z");
    dirty = true;
  }
  function seekTo(f: number) {
    animate(false);
    frame = T.MathUtils.clamp(f, 0, last);
    studio.resetHistory();
    showTime();
    draw();
  }
  function toggle() {
    if (!running && frame >= last) frame = 0;
    animate(!running);
  }
  function choose(selected: Mode) {
    const changed = (mode === "solo") !== (selected === "solo");
    mode = selected;
    modes.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    if (changed && !custom) orient();
    dirty = true;
    studio.resetHistory();
  }

  for (const [i, beat] of beats.entries()) {
    const b = document.createElement("button");
    b.textContent = beat.name;
    const hit = paths.hits.find((h) => h.index === i);
    const mark = hit ? Math.ceil(hit.frame) : beat.end;
    b.onclick = () => seekTo(mark);
    buttons.push(b);
    el("beats").appendChild(b);
    const tick = document.createElement("i");
    tick.style.left = (100 * mark) / last + "%";
    el("ticks").appendChild(tick);
  }
  runtime.defer(() => {
    el("beats").replaceChildren();
    el("ticks").replaceChildren();
  });
  for (const b of controls) b.disabled = false;
  for (const b of modes) b.addEventListener("click", () => choose(b.dataset.mode as Mode), { signal });
  seek.addEventListener("input", () => seekTo(seek.valueAsNumber), { signal });
  play.addEventListener("click", toggle, { signal });
  el("prev").addEventListener("click", () => seekTo(Math.round(frame) - 1), { signal });
  el("next").addEventListener("click", () => seekTo(Math.round(frame) + 1), { signal });
  el("reset").addEventListener("click", orient, { signal });
  angle.addEventListener(
    "change",
    () => {
      view = angle.value as View;
      orient();
    },
    { signal },
  );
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
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(Math.round(frame) + (e.key === "ArrowLeft" ? -1 : 1));
      }
    },
    { signal },
  );
  reduced.addEventListener(
    "change",
    () => {
      if (reduced.matches) animate(false);
    },
    { signal },
  );
  orbit.addEventListener("start", () => {
    custom = true;
  });
  orbit.addEventListener("change", () => {
    studio.resetHistory();
    dirty = true;
  });
  canvas.addEventListener("webglcontextrestored", resize, { signal });
  if (!capture) runtime.observeSize(canvas, resize);
  resize();
  choose(mode);
  animate(!capture && !reduced.matches && !query.has("paused"));
  frame = T.MathUtils.clamp(Number(query.get("frame")) || 0, 0, last);
  showTime();
  draw();
  status.hidden = true;
  canvas.dataset.ready = "true";
  if (capture) {
    window.galeStudy = {
      hits: paths.hits.map((h) => h.frame),
      render(f, m, v) {
        if (mode !== m || view !== v) {
          mode = m;
          view = v;
          orient();
        }
        frame = T.MathUtils.clamp(f, 0, last);
        studio.resetHistory();
        draw();
      },
    };
  } else {
    runtime.startFrames((_now, elapsed) => {
      if (running) {
        frame += elapsed * fps * Number(speed.value);
        if (frame >= last) {
          frame %= last;
          studio.resetHistory();
        }
        dirty = true;
        showTime();
      }
      if (dirty || studio.needsSamples()) draw();
    });
  }
}
start().catch(failed);
