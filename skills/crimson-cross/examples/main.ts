import * as T from "three";
import entry from "../entry.json";
import { createSequence } from "../src/sequence";
import { DURATION, HIT, playbackTime } from "../src/score";
import { cinema } from "./shot";
import { horizon } from "../src/floor";

export async function play(canvas: HTMLCanvasElement, model?: string, query = new URLSearchParams()) {
  const gl = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: "high-performance" });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = horizon;
  const camera = new T.PerspectiveCamera(43, 1, 0.1, 160);
  const screen = cinema(gl, scene, camera);
  const action = await createSequence(scene, model).catch((error) => {
    screen.dispose();
    gl.dispose();
    throw error;
  });
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const view = screen.view;
  view.steady = reduce.matches;
  const settings: Record<string, number> = {};
  for (const c of entry.controls) {
    if (c.type !== "range") continue;
    const raw = query.get(c.key)?.trim();
    const n = raw ? Number(raw) : Number(c.default);
    settings[c.key] = Number.isFinite(n) ? T.MathUtils.clamp(n, c.min!, c.max!) : Number(c.default);
  }
  view.wide = query.get("shot") === "wide";
  action.set(settings);
  let contextLost = false;
  let time = reduce.matches ? playbackTime(18.5) : 0,
    previous = 0,
    playing = !reduce.matches,
    id = 0,
    dirty = true;
  function draw(seconds: number) {
    time = T.MathUtils.clamp(seconds, 0, DURATION);
    action.update(time);
    screen.draw(action.frame.value);
    dirty = false;
  }
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    screen.resize(
      Math.max(1, Math.round(canvas.clientWidth * dpr)),
      Math.max(1, Math.round(canvas.clientHeight * dpr)),
    );
    dirty = true;
  }
  function tick(ms: number) {
    const dt = previous ? Math.min(0.075, (ms - previous) * 0.001) : 0;
    previous = ms;
    if (!document.hidden && !contextLost && (playing || dirty)) draw(playing ? (time + dt * settings.playRate) % DURATION : time);
    id = requestAnimationFrame(tick);
  }
  const abort = new AbortController(),
    options = { signal: abort.signal };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const touch = new Map<number, T.Vector2>();
  let travel = 0;
  const spread = () => {
    const [a, b] = [...touch.values()];
    return b ? Math.max(1, a.distanceTo(b)) : 1;
  };
  function pause() {
    playing = !playing;
    previous = 0;
  }
  function zoom(scale: number) {
    view.zoom = T.MathUtils.clamp(view.zoom * scale, 0.47, 2.9);
    dirty = true;
  }
  function reset() {
    Object.assign(view, { zoom: 1, yaw: 0, pitch: 0 });
    dirty = true;
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      travel = touch.size ? 99 : 0;
      touch.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
    },
    options,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const p = touch.get(e.pointerId);
      if (!p) return;
      const x = e.clientX - p.x,
        y = e.clientY - p.y,
        prev = spread();
      p.set(e.clientX, e.clientY);
      travel += Math.abs(x) + Math.abs(y);
      if (touch.size > 1) zoom(prev / spread());
      else if (travel > 4) {
        view.yaw -= x * 0.007;
        view.pitch = T.MathUtils.clamp(view.pitch + y * 0.006, -0.41, 0.72);
        dirty = true;
      }
    },
    options,
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (touch.delete(e.pointerId) && travel <= 4) pause();
    },
    options,
  );
  canvas.addEventListener("lostpointercapture", (e) => touch.delete(e.pointerId), options);
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.001));
    },
    { ...options, passive: false },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === "Space" && !e.repeat) pause();
      else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        playing = false;
        const length = DURATION * 60;
        const tick = Math.round(time * 60) + (e.code === "ArrowLeft" ? -1 : 1);
        time = ((tick + length) % length) / 60;
        dirty = true;
      } else if (e.code === "Home") {
        reset();
        time = 0;
        previous = 0;
      } else if (e.code === "KeyV" && !e.repeat) {
        view.wide = !view.wide;
        reset();
      } else return;
      e.preventDefault();
    },
    options,
  );
  reduce.addEventListener(
    "change",
    () => {
      view.steady = reduce.matches;
      if (reduce.matches) playing = false;
      dirty = true;
    },
    options,
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      previous = 0;
      dirty = true;
    },
    options,
  );
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      contextLost = true;
    },
    options,
  );
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      contextLost = false;
      dirty = true;
      previous = 0;
    },
    options,
  );
  let done = false;
  function dispose() {
    if (done) return;
    done = true;
    observer.disconnect();
    abort.abort();
    cancelAnimationFrame(id);
    action.dispose();
    screen.dispose();
    gl.dispose();
  }
  window.addEventListener(
    "pagehide",
    (e) => {
      if (!e.persisted) dispose();
    },
    options,
  );
  // Allocate both the trail and debris draw paths before the first
  // impact. Only the requested opening pose is sent to the canvas.
  resize();
  action.update(playbackTime(HIT + 3));
  screen.expose(HIT + 3);
  draw(time);
  id = requestAnimationFrame(tick);
  return {
    gl,
    scene,
    camera,
    action,
    screen,
    draw,
    dispose,
    get time() {
      return time;
    },
    get playing() {
      return playing;
    },
    set playing(value: boolean) {
      playing = value;
      previous = 0;
    },
  };
}
