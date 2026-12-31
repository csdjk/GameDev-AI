import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { configureStudioOrbit, createStudio, createStudioCamera } from "../../catalog/studio";
import { acquirePreviewRuntime } from "../../ui/preview-runtime";
import { acquireForPage } from "../../rendering/resources";
import { createDemo, count, FPS } from "../../../skills/water-strike/src";
import { mountAttackSound } from "../../../skills/water-strike/src/sound";
import { createControls } from "./controls";

// The comparison stays in the local lab. No reference footage is imported by
// the gallery, the reproduction archive, or the effect itself.
const sources = import.meta.glob<string>("../../../Verification/water-attack/同步校准/reference.mp4", {
  query: "?url",
  import: "default",
});
const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
const reference = document.querySelector<HTMLCanvasElement>("#reference")!;
const loading = document.querySelector<HTMLElement>("#loading")!;
const lifetime = new AbortController();
const { signal } = lifetime;

function release() {
  lifetime.abort();
}
window.addEventListener(
  "pagehide",
  (e) => {
    if (!e.persisted) release();
  },
  { signal },
);
if (import.meta.hot) import.meta.hot.dispose(release);
function failed(error: unknown) {
  if (signal.aborted) return;
  console.error(error);
  release();
  loading.hidden = false;
  loading.textContent = "同步对照加载失败";
  const retry = document.createElement("button");
  retry.textContent = "重试";
  retry.addEventListener("click", () => location.reload());
  const full = document.querySelector<HTMLAnchorElement>(".detail")!.cloneNode(true);
  loading.append(retry, full);
}
function requestedFrame() {
  const value = new URLSearchParams(location.hash.slice(1)).get("frame");
  return value && Number.isFinite(+value) ? T.MathUtils.clamp(Math.floor(+value), 0, count - 1) : undefined;
}
async function openMovie(media: HTMLVideoElement) {
  const load = Object.values(sources)[0];
  if (!load) throw Error("Missing local comparison clip");
  const url = await load();
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    media.addEventListener("loadeddata", () => resolve(), { once: true, signal });
    media.addEventListener("error", () => reject(media.error), { once: true, signal });
    media.src = url;
  });
  if (Math.round(media.duration * FPS) !== count) throw Error("Expected a full 126-frame reference");
  media.addEventListener("error", () => failed(media.error), { signal });
}

async function start() {
  const runtime = acquirePreviewRuntime({
    canvas,
    antialias: false,
    alpha: true,
    powerPreference: "high-performance",
  });
  signal.addEventListener("abort", () => runtime.dispose(false), { once: true });
  const { renderer } = runtime;
  const original = reference.getContext("2d", { alpha: false })!;
  const media = document.createElement("video");
  media.muted = media.playsInline = media.loop = true;
  media.preload = "auto";
  runtime.defer(() => {
    media.pause();
    media.removeAttribute("src");
    media.load();
  });
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "water-strike");
  runtime.defer(() => studio.dispose());
  const orbit = new OrbitControls(camera, canvas);
  configureStudioOrbit(orbit, 3, 48);
  orbit.enableDamping = false;
  studio.setLightOrbit(orbit);
  runtime.defer(() => orbit.dispose());
  const effect = await acquireForPage(signal, createDemo({ scene }));
  runtime.defer(() => effect.dispose());
  canvas.dataset.effectLayout = effect.layout.kind;
  studio.attachSubject(undefined, effect.studioBounds, effect.layout.supportY);
  await Promise.all([studio.settleEnvironment(), openMovie(media)]);
  if (signal.aborted) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const startFrame = requestedFrame();
  const sound = mountAttackSound(canvas, (_en, zh) => zh);
  document.querySelector("#closeup")!.after(sound.button);
  runtime.defer(sound.dispose);
  let running = false,
    frame = -1,
    requested = -1,
    dirty = true,
    generation = 0;
  const controls = createControls({
    seek,
    play(on) {
      if (on) sound.onPlay();
      play(on);
    },
    speed(rate) {
      media.playbackRate = rate;
    },
    water(on) {
      effect.set({ water: on });
      invalidate();
    },
    reset() {
      home();
      closeup(false);
    },
    closeup,
  });
  runtime.defer(() => controls.dispose());
  function home() {
    const pitch = T.MathUtils.degToRad(25);
    orbit.target.set(0.39, 2.53, 0);
    camera.position.set(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(17.95).add(orbit.target);
    orbit.update();
  }
  function invalidate() {
    dirty = true;
    studio.resetHistory();
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    const zoom = document.body.classList.contains("near") ? 2.3 : 1;
    const dpr = Math.min(2 * zoom, Math.max(0.5, devicePixelRatio) * zoom, 2200 / w);
    renderer.setDrawingBufferSize(w, h, dpr);
    studio.resize(w, h, dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  }
  function closeup(on: boolean) {
    document.body.classList.toggle("near", on);
    if (on) home();
    resize();
  }
  function draw() {
    if (frame < 0) return;
    const seconds = frame / FPS;
    effect.update(seconds);
    scene.userData.studioTime = seconds;
    scene.userData.studioPaused = !running;
    studio.render();
    canvas.dataset.frame = String(frame);
    loading.hidden = true;
    dirty = false;
  }

  // Copy the decoded picture and pose from its PTS in a single browser turn.
  // A seek can finish later than the slider input. Until it does, both panels
  // keep showing the same previous pair. Neither scene runs a second clock.
  function present() {
    if (media.seeking || media.readyState < 2) return;
    const picture = new VideoFrame(media);
    try {
      const n = Math.round((picture.timestamp * FPS) / 1e6);
      if (n < 0 || n >= count) throw Error("Reference PTS outside the timeline: " + picture.timestamp);
      if (requested !== -1 && requested !== n) {
        throw Error("Reference frame mismatch: " + n + " instead of " + requested);
      }
      requested = -1;
      if (frame !== n) {
        if (n !== frame + 1) studio.resetHistory();
        original.drawImage(picture, 0, 0, reference.width, reference.height);
        frame = n;
        reference.dataset.frame = String(n);
        controls.sync(frame, running);
        dirty = true;
      }
      if (dirty) draw();
    } finally {
      picture.close();
    }
  }
  function seek(n: number) {
    play(false);
    requested = n;
    controls.sync(n, false);
    media.currentTime = (n + 0.22) / FPS;
  }
  function play(on: boolean) {
    running = on;
    if (!running) sound.stop();
    const attempt = ++generation;
    if (on && !document.hidden) {
      requested = -1;
      void media.play().catch((error) => {
        if (attempt === generation && !signal.aborted) failed(error);
      });
    } else media.pause();
    controls.sync(requested < 0 ? Math.max(frame, 0) : requested, running);
  }
  media.addEventListener(
    "seeked",
    () => {
      try {
        present();
      } catch (error) {
        failed(error);
      }
    },
    { signal },
  );
  orbit.addEventListener("change", invalidate);
  canvas.addEventListener("webglcontextrestored", invalidate, { signal });
  runtime.observeSize(canvas.parentElement!, resize);
  reduced.addEventListener(
    "change",
    () => {
      if (reduced.matches) play(false);
    },
    { signal },
  );
  window.addEventListener(
    "hashchange",
    () => {
      const f = requestedFrame();
      if (f !== undefined) seek(f);
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        generation++;
        media.pause();
      } else if (running) play(true);
    },
    { signal },
  );
  home();
  resize();
  await renderer.compileAsync(scene, camera);
  if (signal.aborted) return;
  if (startFrame !== undefined || reduced.matches) seek(startFrame ?? 90);
  else {
    present();
    play(true);
  }
  runtime.startFrames(() => {
    try {
      // The media clock keeps advancing between decoded pictures. A late
      // picture must not play the same impact twice while the GPU catches up.
      sound.sync(media.currentTime, running && !media.paused && !media.seeking && media.readyState >= 2, media.playbackRate);
      if (running || requested !== -1) present();
      if (dirty || studio.needsSamples()) draw();
    } catch (error) {
      failed(error);
    }
  });
}
void start().catch(failed);
