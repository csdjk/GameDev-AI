import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createStudio, createStudioCamera, configureStudioOrbit } from "../../catalog/studio";
import { acquirePreviewRuntime } from "../../ui/preview-runtime";
import { createGlint } from "./glint";
import { createFirstDraw } from "../../animation/first-draw/performer";
import { endFrame, fps } from "../../animation/first-draw/poses";
import { measurePerformance } from "../../animation/object";

const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
const get = (s: string) => document.getElementById(s)!;
const state = get("state"),
  seek = get("seek") as HTMLInputElement;
const capture = new URLSearchParams(location.search).has("capture");
if (capture) document.body.classList.add("capture");
const runtime = acquirePreviewRuntime({
  canvas,
  preserveDrawingBuffer: capture,
  antialias: false,
  alpha: true,
  powerPreference: "high-performance",
});
const { renderer, signal } = runtime;

async function main() {
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "first-draw");
  runtime.defer(() => studio.dispose());
  const orbit = new OrbitControls(camera, canvas);
  configureStudioOrbit(orbit, 0.5, 60);
  orbit.enableDamping = false;
  studio.setLightOrbit(orbit);
  runtime.defer(() => orbit.dispose());
  const take = await createFirstDraw();
  runtime.defer(() => take.dispose());
  if (signal.aborted) return;
  const bounds = measurePerformance(take);
  const glint = createGlint(take);
  runtime.defer(() => glint.dispose());
  scene.add(take.root, glint.root);
  studio.attachSubject([take.root], bounds, 0);
  studio.shadowLight.shadow.mapSize.set(1536, 1536);
  await studio.settleEnvironment();
  if (signal.aborted) return;
  const views = [
    ["hero", "持鞘侧", 33, 13],
    ["reverse", "持刀侧", -43, 11],
    ["hands", "鞘口近景", 63, 14],
    ["side", "正侧面", 86, 8],
    ["front", "正面", 4, 15],
    ["top", "俯视", 28, 53],
  ] as const;
  const rates = [1, 0.5, 0.25, 0.1];
  const prefersStill = matchMedia("(prefers-reduced-motion: reduce)");
  let f = capture ? 0 : prefersStill.matches ? 66 : 0;
  let running = !capture && !prefersStill.matches,
    rate = 0,
    index = 0,
    manual = false,
    lights = true,
    dirty = true;
  const dir = new T.Vector3(),
    focus = new T.Vector3();
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-at]"));
  const ramp = (a: number, b: number) => T.MathUtils.smoothstep(f, a, b);
  function frame() {
    if (manual) return;
    const [view, , yaw, pitch] = views[index];
    const stride = ramp(40, 80) - ramp(104, 178);
    const prepare = ramp(3, 40) - ramp(42, 64);
    const sweep = ramp(48, 69) - ramp(71, 101);
    const height = (view === "top" ? 4.46 : 2.91) - 0.14 * stride - 0.3 * prepare + 0.23 * sweep;
    const z = -0.465 + 1.008 * stride + 0.29 * sweep;
    const focusY = 1.141 - 0.24 * stride - 0.184 * prepare;
    const close = view === "hands";
    const tight = ramp(59, 68) - ramp(132, 162);
    const full = close ? 1.338 + tight * 1.55 : height;
    const width = close ? 2.26 + 2.38 * tight : 3.28 + 1.32 * stride + 0.23 * sweep;
    const h = capture ? full : Math.max(full * (close ? 1.1 : 1.23), width / camera.aspect);
    const d = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    orbit.target.set(-0.032 - 0.29 * stride - 0.13 * sweep, focusY - (capture ? 0 : 0.14), z);
    if (close) {
      const g = take.root.getObjectByName("sword-grip")!,
        m = take.root.getObjectByName("saya-grip")!;
      const middle = g.getWorldPosition(dir).lerp(m.getWorldPosition(focus), 0.53);
      const weight = 0.85 - 0.7 * tight;
      orbit.target.lerp(middle, weight);
      orbit.target.y += 0.027;
    }
    dir.setFromSphericalCoords(
      d,
      ((90 - pitch - (view === "hero" ? 3.8 * sweep : 0)) * Math.PI) / 180,
      ((yaw - (view === "hero" ? 13 * stride : 0)) * Math.PI) / 180,
    );
    camera.position.copy(orbit.target).add(dir);
    orbit.update();
  }
  function resize() {
    const w = capture ? 1920 : canvas.clientWidth,
      h = capture ? 1080 : canvas.clientHeight;
    const ratio = capture ? 1 : Math.min(2, devicePixelRatio);
    renderer.setDrawingBufferSize(w, h, ratio);
    camera.aspect = w / h;
    camera.fov = 31;
    camera.updateProjectionMatrix();
    studio.resize(w, h, ratio);
    studio.resetHistory();
    dirty = true;
  }
  function draw() {
    take.sample(f / fps);
    frame();
    glint.sample(f, lights);
    scene.userData.studioTime = f / fps;
    scene.userData.studioPaused = !running;
    if (capture || !running) studio.resetHistory();
    studio.render();
    if (!capture) {
      seek.value = String(Math.round(f));
      get("time").textContent = (f / fps).toFixed(2) + " s";
      get("play").textContent = running ? "暂停" : "播放";
      get("camera").textContent = views[index][1];
      get("rate").textContent = rates[rate] + "×";
      get("blade").setAttribute("aria-pressed", String(lights));
      for (const b of buttons) b.setAttribute("aria-current", String(Math.round(f) === Number(b.dataset.at)));
    }
    dirty = false;
  }
  resize();
  draw();
  state.hidden = true;
  if (capture) {
    Object.assign(window, {
      drawStudy: {
        cutFrame: 66,
        compareShadow(check: (args: {
          renderer: T.WebGLRenderer;
          scene: T.Scene;
          camera: T.PerspectiveCamera;
          actor: T.Object3D;
        }) => number) {
          const actor = take.root.getObjectByName("SKM_Quinn_Simple_LOD2")!;
          return check({ renderer, scene, camera, actor });
        },
        render(n: number, mode: string, view: string) {
          index = views.findIndex((a) => a[0] === view);
          if (index < 0) throw Error("Unknown view");
          f = n;
          lights = mode === "full";
          draw();
        },
      },
    });
    return;
  }
  const jump = (n: number) => {
    running = false;
    f = T.MathUtils.clamp(n, 0, endFrame);
    dirty = true;
  };
  const toggle = () => {
    running = !running;
    dirty = true;
  };
  const click = (id: string, doIt: () => void) =>
    get(id).addEventListener(
      "click",
      () => {
        doIt();
        dirty = true;
      },
      { signal },
    );
  click("play", toggle);
  click("step", () => jump(Math.floor(f + 0.0001) + 1));
  click("back", () => jump(Math.ceil(f - 0.0001) - 1));
  click("rate", () => {
    rate = (rate + 1) % rates.length;
  });
  click("camera", () => {
    manual = false;
    index = (index + 1) % views.length;
    studio.resetHistory();
  });
  click("blade", () => {
    lights = !lights;
    studio.resetHistory();
  });
  for (const b of buttons) b.addEventListener("click", () => jump(Number(b.dataset.at)), { signal });
  seek.addEventListener("input", () => jump(Number(seek.value)), { signal });
  orbit.addEventListener("start", () => {
    manual = true;
    dirty = true;
  });
  orbit.addEventListener("change", () => {
    dirty = true;
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.target instanceof HTMLButtonElement || e.target === seek) return;
      if (e.code === "Space") toggle();
      else if (e.code === "ArrowLeft") jump(Math.round(f) - 1);
      else if (e.code === "ArrowRight") jump(Math.round(f) + 1);
      else return;
      e.preventDefault();
    },
    { signal },
  );
  prefersStill.addEventListener(
    "change",
    () => {
      if (prefersStill.matches) jump(f);
    },
    { signal },
  );
  runtime.observeSize(canvas, resize);
  runtime.startFrames((_, dt) => {
    if (running) f = (f + dt * fps * rates[rate]) % endFrame;
    if (running || dirty) draw();
  });
}
const close = () => runtime.dispose(false);
window.addEventListener("pagehide", close, { signal });
if (import.meta.hot) import.meta.hot.dispose(close);
main().catch((e) => {
  console.error(e);
  state.textContent = "加载失败，请刷新重试";
  state.hidden = false;
  close();
});
