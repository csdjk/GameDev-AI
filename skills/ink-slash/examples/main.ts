import * as T from "three";
import {
  createInkSlash,
  duration,
  preset,
  styles,
  eventTime,
  motionTime,
  travel,
  airTurn,
  ease,
  type Style,
} from "../src";
import { pipeline, createInkStudio } from "../src/render";
import { createInkCamera } from "../src/camera";
const world = new T.Scene(),
  camera = new T.PerspectiveCamera(42, 1, 0.08, 85);
const focus = new T.Vector3(0, 1.35, 0);
const direction = new T.Vector3(2.35, 5.5, 7.6).sub(focus);
const distance = direction.length();
const renderer = new T.WebGLRenderer();
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute("aria-label", "Ink Slash / 水墨挥斩");
document.body.append(renderer.domElement);
const mobile = matchMedia("(pointer:coarse)").matches;
const post = pipeline(renderer, mobile);
const orbit = createInkCamera(renderer.domElement, direction, () => play(), post.resetHistory);
const focusButton = document.querySelector<HTMLButtonElement>("#focus-subject")!;
const zh = navigator.language.toLowerCase().startsWith("zh");
focusButton.title = focusButton.ariaLabel = zh ? "聚焦主体" : "Focus subject";
focusButton.lang = zh ? "zh" : "en";
focusButton.onclick = orbit.focusSubject;
renderer.domElement.title = zh ? "左键拖动环绕 · 中键或右键拖动平移 · 滚轮缩放"
  : "Left-drag to orbit · Middle/right-drag to pan · Scroll to zoom";
const studio = createInkStudio(renderer, world, post.quality.hdr, mobile);
function resize() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.fov = T.MathUtils.radToDeg(
    2 * Math.atan(Math.max(5.2 / aspect, 3.4) / 8.9),
  );
  camera.updateProjectionMatrix();
  post.resize(innerWidth, innerHeight);
}
resize();
window.addEventListener("resize", resize);
const fx = createInkSlash(world),
  origin = new T.Vector3(-1, 0, 0),
  forward = new T.Vector3(1, 0, 0);
const contacts = [0.82, 1.05, 0.84].map((y) => new T.Vector3(2.45, y, 0));
const actor = new T.Mesh(
  new T.CapsuleGeometry(0.32, 0.72),
  new T.MeshStandardMaterial({ color: 0x26272b }),
);
actor.castShadow = true;
world.add(actor);
const projected = new T.Vector3();
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
function play() {
  fx.combo(origin, forward, contacts);
}
function select(style: Style) {
  for (const button of document.querySelectorAll<HTMLButtonElement>("#presets button"))
    button.setAttribute("aria-pressed", String(button.textContent === style));
  Object.assign(fx.settings, preset(style));
  post.u.bloom.value = styles[style].bloom;
  renderer.toneMappingExposure = styles[style].exposure;
  play();
}
for (const style of Object.keys(styles) as Style[]) {
  const b = document.createElement("button");
  b.textContent = style;
  b.onclick = () => select(style);
  document.querySelector("#presets")!.append(b);
}
await fx.ready;
select("ink");
document.documentElement.lang = zh ? "zh-CN" : "en";
const history = import.meta.glob<() => void>("../../../website/ui/standalone-parameters.ts", { eager: true, import: "mountExampleHistory" });
Object.values(history)[0]?.();
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (fx.time >= duration) play();
  fx.update(dt);
  const t = motionTime(fx.time, contacts);
  travel(t, actor.position).add(origin);
  actor.position.y += 0.68;
  actor.rotation.z = airTurn(t);
  orbit.place(camera, focus, distance, distance);
  projected.copy(contacts[2]).add(origin).project(camera);
  const u = post.u,
    age = fx.time - eventTime(2, contacts);
  u.center.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
  u.anchor.value.set(-1, -1);
  u.wake.value.copy(u.anchor.value);
  u.age.value = age;
  u.phase.value = fx.time;
  u.contrastBeat.value =
    reduced || age < 0 ? 0 : 0.82 * (1 - ease(0.045, 0.19, age));
  u.strength.value = reduced || age < 0 ? 0 : 1 - ease(0.06, 0.53, age);
  post.draw(world, camera);
});
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) {
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", resize);
    orbit.dispose();
    fx.dispose();
    actor.geometry.dispose();
    actor.material.dispose();
    studio.dispose();
    post.dispose();
    renderer.dispose();
  }
});
