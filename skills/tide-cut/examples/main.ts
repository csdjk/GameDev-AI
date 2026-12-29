import * as T from "three";
import { duration, frameRate } from "./timing";
import { stage } from "./stage";
import { fullPeriod, posterTime } from "../src/continuous";
import { length } from "../src/motion";
const canvas = document.querySelector("canvas")!;
const timed =
  canvas.hasAttribute("data-timing") ||
  new URLSearchParams(location.search).has("timing");
const period = timed ? duration : fullPeriod;
const step = 1 / (timed ? frameRate : 60);
const poster = timed ? 22 / frameRate : posterTime;
const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
const cut = stage(renderer, timed);
const { camera, weapon, right, elevation } = cut;
export function set(patch: Parameters<typeof cut.set>[0]) {
  cut.set(patch);
  render();
}
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
let cursor = reduce.matches ? poster : 0,
  playing = !reduce.matches,
  previous = 0,
  scale = 1,
  yaw = 0,
  pitch = 0;
let id = 0,
  lost = false,
  warmed = false,
  generation = 0;
const focus = new T.Vector3();
const ray = new T.Raycaster();
const hilt = new T.Vector3(),
  point = new T.Vector3(),
  hit = new T.Vector3();
function render() {
  if (!lost)
    cut.draw(cursor, canvas.width / canvas.height, yaw, pitch, scale, focus);
}
function resize() {
  // The foreground must also clear to transparent after WebGL restoration.
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight), false);
  render();
}
function tick(now: number) {
  if (!playing || lost || !warmed || document.hidden) return;
  if (previous)
    cursor = (cursor + Math.min((now - previous) * 0.001, 0.06)) % period;
  previous = now;
  render();
  id = requestAnimationFrame(tick);
}
function resume() {
  cancelAnimationFrame(id);
  previous = 0;
  if (playing && warmed && !lost && !document.hidden)
    id = requestAnimationFrame(tick);
}
// Leave the opening pose on screen while the driver prepares *all* the
// materials, including those hidden until the second stroke.
function prepare(submitted = cut.prepare()) {
  const stamp = ++generation;
  warmed = false;
  requestAnimationFrame(async () => {
    if (lost || stamp !== generation) return;
    try {
      cut.initTextures();
      await submitted;
    } finally {
      if (!lost && stamp === generation) {
        warmed = true;
        resume();
      }
    }
  });
}
export function draw(t: number) {
  playing = false;
  cancelAnimationFrame(id);
  cursor = ((t % period) + period) % period;
  render();
}
function pause() {
  playing = !playing;
  resume();
}
function home() {
  yaw = pitch = 0;
  focus.set(0, 0, 0);
  scale = 1;
  draw(0);
}
window.addEventListener("resize", resize);
document.addEventListener("visibilitychange", resume);
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  lost = true;
  resume();
});
canvas.addEventListener("webglcontextrestored", () => {
  lost = false;
  resize();
  prepare();
});
reduce.addEventListener("change", () => {
  if (reduce.matches) draw(poster);
});
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.code === "Space" && !e.repeat) pause();
  if (e.code === "ArrowRight") draw(cursor + step);
  if (e.code === "ArrowLeft") draw(cursor - step);
  if (e.code === "Home") home();
});
const pointers = new Map<number, T.Vector2>();
let drag = 0;
const dragOffset = new T.Vector2();
function spread() {
  const [a, b] = pointers.values();
  return Math.max(1, a.distanceTo(b));
}
function zoom(factor: number, x: number, y: number) {
  const next = T.MathUtils.clamp(scale * factor, 0.15, 1.85);
  if (next === scale) return;
  if (next >= 1) focus.set(0, 0, 0);
  else if (next > scale) focus.multiplyScalar((1 - next) / (1 - scale));
  else {
    // Keep a pointed detail below the pointer. A nearby point on the
    // sword axis supplies its depth so an orbit stays close to that detail.
    const u = x / innerWidth - 0.5,
      v = 0.5 - y / innerHeight;
    const delta = (1 - next / Math.min(1, scale)) / Math.max(1, scale);
    ray.setFromCamera(new T.Vector2(2 * u, 2 * v), camera);
    hilt.set(-1.36, 0, 0).applyMatrix4(weapon.matrixWorld);
    point.set(length, 0.264, 0).applyMatrix4(weapon.matrixWorld);
    const d = ray.ray.distanceSqToSegment(hilt, point, undefined, hit);
    if (d < 0.19) {
      const depth = hit.sub(focus).dot(ray.ray.direction);
      focus.addScaledVector(ray.ray.direction, depth);
    }
    focus.addScaledVector(right, u * delta * (camera.right - camera.left));
    focus.addScaledVector(elevation, v * delta * (camera.top - camera.bottom));
  }
  scale = next;
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0) return;
  drag = pointers.size ? 8 : 0;
  dragOffset.set(0, 0);
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
};
canvas.onpointermove = (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  if (pointers.size >= 2) {
    const before = spread();
    p.set(e.clientX, e.clientY);
    const [a, b] = pointers.values();
    zoom(before / spread(), (a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
  } else {
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.set(e.clientX, e.clientY);
    dragOffset.x += dx;
    dragOffset.y += dy;
    drag += Math.hypot(dx, dy);
    if (drag < 4) return;
    yaw -= dragOffset.x * 0.007;
    pitch = T.MathUtils.clamp(pitch + dragOffset.y * 0.007, -1.4, 1.4);
    dragOffset.set(0, 0);
  }
  render();
};
canvas.onpointerup = (e) => {
  if (pointers.delete(e.pointerId) && drag < 4) pause();
};
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
};
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(e.deltaY * 0.001), e.clientX, e.clientY);
  render();
};
window.addEventListener("pagehide", (e) => {
  if (e.persisted) return;
  ++generation;
  cancelAnimationFrame(id);
  cut.dispose();
  renderer.dispose();
});
resize();
prepare(cut.initial);
