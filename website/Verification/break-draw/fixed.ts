import * as T from "three";
import { createStudio, createStudioCamera } from "../../catalog/studio";
import { setStudioEffectOverrides } from "../../catalog/studio-panel";
import { acquirePreviewRuntime } from "../../ui/preview-runtime";
import { createFirstDraw } from "../../animation/first-draw/performer";
import { createBreakDraw } from "../../animation/break-draw/performer";

const get = (id: string) => document.getElementById(id)!;
const query = new URLSearchParams(location.search);
const capture = query.has("capture");
const frost = query.get("pair") === "frost";
const passes = frost ? [34, 42] : [66, 34];
const anchor = Math.max(...passes);
const last = frost ? 180 : 240;
const canvas = get("stage") as HTMLCanvasElement;
const runtime = acquirePreviewRuntime({
  canvas,
  preserveDrawingBuffer: capture,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});
const { renderer, signal } = runtime;
const finish = () => runtime.dispose(false);
if (import.meta.hot) import.meta.hot.dispose(finish);
window.addEventListener("pagehide", finish, { signal });
async function start() {
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, frost ? "frost-draw" : "break-draw");
  setStudioEffectOverrides(canvas, { bloom: 0 });
  runtime.defer(() => studio.dispose());
  const old = frost ? await createBreakDraw() : await createFirstDraw();
  runtime.defer(() => old.dispose());
  const next = frost
    ? await (await import("../../animation/frost-draw/performer")).createFrostDraw()
    : await createBreakDraw();
  runtime.defer(() => next.dispose());
  if (signal.aborted) return;
  scene.add(old.root, next.root);
  studio.attachSubject(
    [old.root, next.root],
    new T.Box3(
      new T.Vector3(-2.6, 0, -1.86),
      frost ? new T.Vector3(2.18, 3.12, 5.1) : new T.Vector3(1.97, 2.56, 4.23),
    ),
    0,
  );
  studio.shadowLight.shadow.mapSize.set(1536, 1536);
  const w = capture ? 1920 : 1280,
    h = capture ? 1080 : 720;
  renderer.setDrawingBufferSize(w, h, 1);
  studio.resize(w, h, 1);
  camera.aspect = w / h;
  camera.fov = frost ? 10 : 13;
  camera.updateProjectionMatrix();
  await studio.settleEnvironment();
  if (signal.aborted) return;
  const cuts = frost
    ? {
        hero: [36, 3.5, 3.55, -0.617, 1.345, 1.623],
        side: [81, 5, 3.89, -0.14, 1.32, 1.55],
        front: [13, 4, 3.75, -0.49, 1.265, 1.44],
        reverse: [-48, 5, 3.82, 0.117, 1.269, 1.41],
        high: [53, 26, 4.44, -0.28, 1.15, 1.4],
      }
    : {
        hero: [37, 6, 3.32, -0.414, 1.088, 1.167],
        side: [84, 7, 3.63, -0.14, 1.12, 1.12],
        front: [14, 6, 3.24, -0.46, 1.016, 1.08],
        reverse: [-58, 6, 3.48, 0.015, 1.076, 1.14],
        high: [52, 24, 4.16, -0.31, 0.94, 1.24],
      };
  const at = new T.Vector3(),
    origin = new T.Vector3();
  // Fixed offsets in the pelvis frame, for matching the two takes in the arm study.
  const inspection: Record<string, number[]> = {
    arm: [-54, 16, 1.48, -0.25, 0.43, 0.48],
    palm: [-101, 7, 1.18, -0.28, 0.46, 0.51],
    reach: [32, 8, 1.4, -0.21, 0.44, 0.43],
    highArm: [-9, 63, 1.57, -0.23, 0.44, 0.56],
    shoulder: [-129, 19, 1.5, -0.24, 0.44, 0.38],
    near: [-73, 13, 1.74, -0.19, 0.39, 0.43],
  };
  function render(f: number, mode: string, key: string) {
    old.root.visible = mode === "old";
    next.root.visible = mode === "new";
    const take = old.root.visible ? old : next;
    take.sample(T.MathUtils.clamp(f / 60, 0, take.duration));
    const closeup = capture ? inspection[key] : undefined;
    const [yaw, pitch, size, x, y, z] = closeup ?? cuts[key as keyof typeof cuts];
    at.set(x, y, z);
    if (closeup) at.add(take.root.getObjectByName("pelvis")!.getWorldPosition(origin));
    const d = size / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.position.setFromSphericalCoords(d, ((90 - pitch) * Math.PI) / 180, (yaw * Math.PI) / 180).add(at);
    camera.lookAt(at);
    camera.updateMatrixWorld(true);
    scene.userData.studioTime = 0;
    scene.userData.studioPaused = true;
    studio.resetHistory();
    studio.render();
    return take;
  }
  get("msg").hidden = true;
  canvas.hidden = false;
  if (capture) {
    render(0, "new", "hero");
    Object.assign(window, {
      drawStudy: {
        render,
        passes,
        bloomActive: () => !!studio.diagnosticBuffers().bloom,
        check(f: number, mode: string, view: string, fn: (x: object) => number) {
          const take = render(f, mode, view);
          const actor = take.root.getObjectByName("SKM_Quinn_Simple_LOD2")! as T.SkinnedMesh;
          const saved = actor.receiveShadow;
          if (renderer.shadowMap.type === T.VSMShadowMap) actor.receiveShadow = false;
          try {
            return fn({ actor, renderer, camera, scene });
          } finally {
            actor.receiveShadow = saved;
          }
        },
      },
    });
    return;
  }
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;opacity:0;pointer-events:none";
  document.querySelector("main")!.hidden = false;
  document.querySelector("section")!.hidden = false;
  const views = Object.keys(cuts),
    names = ["斜前方", "侧面", "正面", "反侧", "俯看"];
  const targets = ["before", "after"].map((id) => {
    const c = get(id) as HTMLCanvasElement;
    c.width = w;
    c.height = h;
    return c.getContext("2d")!;
  });
  const bar = document.querySelector<HTMLInputElement>('section input[type="range"]')!,
    out = document.querySelector("output")!;
  if (frost) {
    const captions = document.querySelectorAll("main figcaption");
    captions[0].textContent = "上一版 · 掠影拔刀";
    captions[1].textContent = "新版 · 飞霜拔刀";
    document.title = "飞霜拔刀 · 固定机位对比";
    bar.max = String(last);
  }
  const rates = [1, 0.5, 0.25, 0.1];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let running = !reduce.matches,
    rate = 0,
    angle = 0,
    aligned = false,
    dirty = true,
    f = running ? 0 : passes[1];
  function paint() {
    render(f - (aligned ? anchor - passes[0] : 0), "old", views[angle]);
    targets[0].drawImage(canvas, 0, 0);
    render(f - (aligned ? anchor - passes[1] : 0), "new", views[angle]);
    targets[1].drawImage(canvas, 0, 0);
    get("play").textContent = running ? "暂停" : "播放";
    get("anchor").textContent = aligned ? "同步过刃" : "同步起手";
    get("camera").textContent = names[angle];
    get("speed").textContent = rates[rate] + "×";
    bar.value = String(Math.round(f));
    out.value = (f / 60).toFixed(2) + " s";
    dirty = false;
  }
  const jump = (t: number) => {
    running = false;
    f = T.MathUtils.clamp(t, 0, last);
    dirty = true;
  };
  const click = (id: string, fn: () => void) =>
    get(id).addEventListener(
      "click",
      () => {
        fn();
        dirty = true;
      },
      { signal },
    );
  click("play", () => {
    running = !running;
  });
  click("camera", () => {
    angle = (angle + 1) % views.length;
  });
  click("speed", () => {
    rate = (rate + 1) % rates.length;
  });
  click("anchor", () => {
    aligned = !aligned;
    jump(aligned ? anchor : 0);
  });
  click("next", () => jump(Math.floor(f + 0.0001) + 1));
  click("prev", () => jump(Math.ceil(f - 0.0001) - 1));
  bar.addEventListener("input", () => jump(Number(bar.value)), { signal });
  reduce.addEventListener(
    "change",
    () => {
      if (reduce.matches) jump(f);
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;
      if (event.code === "Space") {
        running = !running;
        dirty = true;
      } else if (event.code === "ArrowLeft") jump(Math.ceil(f) - 1);
      else if (event.code === "ArrowRight") jump(Math.floor(f) + 1);
      else return;
      event.preventDefault();
    },
    { signal },
  );
  paint();
  runtime.startFrames((_, dt) => {
    if (running) f = (f + dt * 60 * rates[rate]) % last;
    if (running || dirty) paint();
  });
}
start().catch((err) => {
  console.error(err);
  get("msg").hidden = false;
  get("msg").textContent = "加载失败，请刷新后重试";
  finish();
});
