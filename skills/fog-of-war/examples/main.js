import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createDemo } from "../src/index.ts";
import entry from "../entry.json";

const container = document.querySelector("#stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
container.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b111b);
scene.add(new THREE.HemisphereLight(0xc6ece9, 0x29334a, 2.4));
const key = new THREE.DirectionalLight(0xfff1dc, 3);
key.position.set(-3, 7, 4); scene.add(key);
const camera = new THREE.PerspectiveCamera(40, 1, .05, 100);
const demo = createDemo({ THREE, scene, camera, renderer, container, canvas: renderer.domElement });
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0, 0);
orbit.enableRotate = false;
orbit.minDistance = 2.5;
orbit.maxDistance = 18;
orbit.maxPolarAngle = Math.PI*.48;
orbit.enableDamping = true;
orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
orbit.mouseButtons.RIGHT = THREE.MOUSE.PAN;
const values = Object.fromEntries(entry.controls.map(c => [c.key, c.default]));
demo.set(values);
const focus = document.querySelector("#focus-subject");
const settings = document.querySelector("#settings");
let lang = navigator.language.startsWith("zh") ? "zh" : "en";
let inspecting = false;
function localize() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.querySelector("h1").textContent = entry.title[lang];
  document.querySelector("#description").textContent = entry.summary[lang];
  document.querySelector("#language").textContent = lang === "zh" ? "English" : "中文";
  document.querySelector("#mode").textContent = inspecting ? (lang === "zh" ? "切换交互" : "Interact") : (lang === "zh" ? "环绕查看" : "Orbit");
  document.querySelector("#mode").setAttribute("aria-pressed", String(inspecting));
  focus.title = focus.ariaLabel = lang === "zh" ? "镜头复位" : "Reset camera";
  settings.replaceChildren();
  for (const control of entry.controls) {
    const label = document.createElement("label"), title = document.createElement("span");
    const input = document.createElement(control.type === "select" ? "select" : "input");
    if (control.type === "select") control.options.forEach(option => input.add(new Option(option.label[lang], option.value)));
    else {
      input.type = control.type === "toggle" ? "checkbox" : control.type;
      for (const property of ["min", "max", "step"]) if (control[property] !== undefined) input[property] = control[property];
    }
    if (control.type === "toggle") input.checked = values[control.key];
    else input.value = values[control.key];
    const updateLabel = () => title.textContent = control.label[lang] + (control.type === "range" ? " · " + values[control.key] : "");
    updateLabel();
    input.addEventListener("input", () => {
      values[control.key] = control.type === "toggle" ? input.checked : control.type === "range" ? Number(input.value) : input.value;
      updateLabel(); demo.set(values);
    });
    label.append(title, input); settings.append(label);
  }
}
document.querySelector("#language").onclick = () => { lang = lang === "zh" ? "en" : "zh"; localize(); };
document.querySelector("#mode").onclick = () => { inspecting = !inspecting; orbit.enableRotate = inspecting; demo.setInputEnabled(!inspecting); localize(); };
focus.onclick = () => {
  orbit.enableDamping = false;
  orbit.update();
  orbit.target.set(0,0,0);
  camera.position.copy(demo.homeOffset);
  orbit.update();
  orbit.enableDamping = true;
};
localize();
const history = import.meta.glob("../../../website/ui/standalone-parameters.ts", { eager: true, import: "mountExampleHistory" });
Object.values(history)[0]?.();
const resize = new ResizeObserver(() => {
  renderer.setSize(container.clientWidth, container.clientHeight, false);
  camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
  // Keep the full map inside the shorter axis without resetting a user's orbit.
  const fit = Math.max(.4, Math.min(1, camera.aspect));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 9) / fit));
  camera.updateProjectionMatrix();
});
resize.observe(container);
const readout = document.querySelector('#readout');
let previous;
renderer.setAnimationLoop(time => {
  const seconds = time / 1000, delta = previous === undefined ? 0 : seconds - previous;
  previous = seconds;
  demo.update(seconds, delta); orbit.update(); renderer.render(scene, camera);
  const text = demo.metrics();
  if (readout.textContent !== text) readout.textContent = text;
});
window.addEventListener("pagehide", () => {
  resize.disconnect(); renderer.setAnimationLoop(null);
  demo.dispose(); orbit.dispose(); renderer.dispose();
}, { once: true });
