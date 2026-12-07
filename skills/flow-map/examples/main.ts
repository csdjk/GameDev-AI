import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import entry from "../entry.json";
import { createDemo } from "../src/index";

type Text = { zh: string; en: string };
type Value = number | string | boolean;
type Control = {
  key: string;
  type: string;
  label: Text;
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: Text }[];
};
const lang = navigator.language.startsWith("zh") ? "zh" : "en";
const controls = entry.controls as Control[];
document.documentElement.lang = lang;
document.querySelector("h1")!.textContent = entry.title[lang];
document.querySelector("#description")!.textContent = entry.summary[lang];
const host = document.querySelector<HTMLElement>("#scene")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
reset.textContent = lang === "zh" ? "重置" : "Reset";

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x101a20);
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, 0.05, 50);
  camera.position.set(2.6, 1.7, 3.4);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.minDistance = 2.5;
  orbit.maxDistance = 7;
  orbit.update();
  orbit.saveState();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x496076, 1.7));
  const light = new THREE.DirectionalLight(0xfff4e2, 2.4);
  light.position.set(-2, 4, 3);
  scene.add(light);
  const demo = createDemo({ THREE, scene, camera, renderer });
  const state: Record<string, Value> = {};
  const rows = document.querySelector("#controls")!;
  const refreshers: (() => void)[] = [];
  for (const c of controls) {
    const label = document.createElement("label");
    const caption = document.createElement("span");
    caption.textContent = c.label[lang];
    label.append(caption);
    const field =
      c.type === "select"
        ? document.createElement("select")
        : document.createElement("input");
    if (field instanceof HTMLSelectElement) {
      for (const option of c.options ?? [])
        field.add(new Option(option.label[lang], option.value));
    } else {
      field.type = c.type === "toggle" ? "checkbox" : c.type;
      if (c.type === "range") {
        field.min = String(c.min);
        field.max = String(c.max);
        field.step = String(c.step);
      }
    }
    field.id = "control-" + c.key;
    label.htmlFor = field.id;
    const value = document.createElement("output");
    if (c.type === "range") label.append(value);
    label.append(field);
    rows.append(label);
    state[c.key] = c.default;
    const refresh = () => {
      if (field instanceof HTMLInputElement && field.type === "checkbox")
        field.checked = Boolean(state[c.key]);
      else field.value = String(state[c.key]);
      value.textContent = String(state[c.key]);
    };
    refreshers.push(refresh);
    refresh();
    field.addEventListener("input", () => {
      state[c.key] =
        field instanceof HTMLInputElement && field.type === "checkbox"
          ? field.checked
          : c.type === "range"
            ? Number(field.value)
            : field.value;
      refresh();
      demo.set(state);
    });
  }
  reset.onclick = () => {
    for (const c of controls) state[c.key] = c.default;
    refreshers.forEach((fn) => fn());
    demo.set(state);
    orbit.reset();
  };
  demo.set(state);
  const resize = new ResizeObserver(() => {
    const width = host.clientWidth,
      height = host.clientHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  });
  resize.observe(host);
  let running = true;
  const pause = document.createElement("button");
  function clockLabel() {
    pause.textContent = running
      ? lang === "zh"
        ? "暂停水流"
        : "Pause flow"
      : lang === "zh"
        ? "继续水流"
        : "Resume flow";
  }
  clockLabel();
  pause.onclick = () => {
    running = !running;
    clockLabel();
  };
  reset.before(pause);
  let elapsed = 0,
    previous = performance.now();
  renderer.setAnimationLoop((now: number) => {
    if (running) elapsed += Math.min((now - previous) / 1000, 0.1);
    previous = now;
    orbit.update();
    demo.update(elapsed);
    renderer.render(scene, camera);
  });
  window.addEventListener(
    "pagehide",
    (event) => {
      if (event.persisted) return;
      renderer.setAnimationLoop(null);
      resize.disconnect();
      orbit.dispose();
      demo.dispose();
      renderer.dispose();
    },
    { once: true },
  );
}
try {
  start();
} catch (error) {
  console.error(error);
  const notice = document.querySelector<HTMLElement>("#error")!;
  notice.hidden = false;
  notice.textContent =
    lang === "zh"
      ? "此设备无法启动 WebGL 2 预览。"
      : "WebGL 2 preview is unavailable on this device.";
}
