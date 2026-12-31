import * as T from "three";
import {
  createInkSlash,
  duration,
  preset,
  styles,
  eventTime,
  motionTime, beats, chamber,
  ease,
  type Style,
} from "../src";
import { pipeline, createInkStudio, paperFlash } from "../src/render";
import { createInkCamera } from "../src/camera";
import { createFighters } from "../src/fighters";
import { loadQuinn } from "../../../website/catalog/preview-model";
const world = new T.Scene(),
  camera = new T.PerspectiveCamera(42, 1, 0.08, 85);
const focus = new T.Vector3(0, 1.35, 0);
const direction = new T.Vector3(1.08,1.65,8.65);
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
studio.controls.grid.apply(0);
studio.controls.stageBrightness.apply(.81);
function resize() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.fov = T.MathUtils.radToDeg(
    2 * Math.atan(Math.max(3.85 / aspect, 2.21) / 8.9),
  );
  camera.updateProjectionMatrix();
  post.resize(innerWidth, innerHeight);
}
resize();
window.addEventListener("resize", resize);
const fx = createInkSlash(world),
  origin = new T.Vector3(-.94, 0, 0),
  forward = new T.Vector3(1, 0, 0);
const contacts = beats.map(b=>new T.Vector3(2.39,b.height,0));
const fighters = createFighters(await loadQuinn(), new T.Vector3(1.45, 0, 0));
world.add(fighters.root);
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
  const dt = Math.min((now - last) / 1000, 0.12);
  last = now;
  if (fx.time >= duration) play();
  fx.update(dt);
  fighters.sample(fx.time, fx.settings, fx.root, contacts);
  const t = motionTime(fx.time, contacts);
  const lift=reduced?.5:ease(1.55,1.91,t)*(1-ease(2.15,2.56,t));
  focus.set(0,1.08+.38*lift,0);
  orbit.place(camera,focus,distance,distance);
  projected.copy(contacts[2]).add(origin).project(camera);
  const u = post.u,
    age = fx.time - eventTime(2, contacts);
  u.center.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
  const blade = fighters.sword.group;
  blade.updateWorldMatrix(true, false);
  projected.set(0, 0, 0).applyMatrix4(blade.matrixWorld).project(camera);
  u.anchor.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
  projected.set(1.45, 0, 0).applyMatrix4(blade.matrixWorld).project(camera);
  u.wake.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
  u.age.value = age;
  u.phase.value = fx.time;
  u.paperBeat.value=paperFlash(age,1,reduced);
  u.contrastBeat.value=reduced?0:.32*chamber(t);
  u.strength.value = reduced || age < 0 ? 0 : 1 - ease(0.06, 0.53, age);
  post.draw(world, camera);
});
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) {
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", resize);
    orbit.dispose();
    fx.dispose();
    fighters.dispose();
    studio.dispose();
    post.dispose();
    renderer.dispose();
  }
});
