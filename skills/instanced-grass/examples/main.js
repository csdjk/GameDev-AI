import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mountRoam } from "../src/roam.ts";
import { meadowModelSources } from "../../../website/catalog/meadow-models";
import { createDemo } from "../src/index.ts";
import entry from "../entry.json";
const container = document.querySelector("#stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
container.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x19232c);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
camera.position.set(2.6, 1.7, 3.4);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xfff7e8, 0x708e9f, 2.1));
const key = new THREE.DirectionalLight(0xfff0d7, 2.3);
key.position.set(-3, 5, 2);
scene.add(key);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
orbit.mouseButtons.RIGHT = THREE.MOUSE.PAN;
renderer.domElement.addEventListener("mousedown", event => {
  if (event.button === 1) event.preventDefault();
});
const center = new THREE.Vector3();
if (entry.category !== "performance") {
  orbit.mouseButtons.LEFT = null;
  orbit.touches.ONE = null;
  orbit.touches.TWO = null;
  center.y = entry.category === "game-feel" ? -.02 : -.04;
  orbit.target.copy(center);
}
const demo = createDemo({
  THREE,
  scene,
  camera,
  renderer,
  container,
  canvas: renderer.domElement,
});
camera.fov = 53;
camera.far = 280;
camera.position.copy(demo.eye);
center.copy(demo.target);
orbit.target.copy(center);
orbit.minDistance = 1.1;
orbit.maxDistance = 32;
orbit.maxPolarAngle = Math.PI * .477;
orbit.update();
camera.updateProjectionMatrix();
const asset = new URL("../../../website/public/models/RobotExpressive.glb", import.meta.url);
const quinn = new URL("../../../website/public/models/Quinn.glb", import.meta.url);
const sources = await meadowModelSources();
const roam = await mountRoam(scene.userData.meadowView, orbit, renderer.domElement, asset.href, () => {}, {quinnModel: quinn.href, quinn: sources.quinn});
const focus = document.querySelector("#focus-subject");
focus.onclick = () => {
  center.copy(roam.center ?? demo.target);
  const offset = camera.position.clone().sub(orbit.target);
  orbit.enableDamping = false;
  orbit.update();
  orbit.target.copy(center);
  camera.position.copy(center).add(offset);
  orbit.update();
  orbit.enableDamping = true;
};
const params = Object.fromEntries(
  entry.controls.map((c) => [c.key, c.default]),
);
demo.set(params);
const resize = new ResizeObserver(() => {
  renderer.setSize(container.clientWidth, container.clientHeight, false);
  camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
  camera.updateProjectionMatrix();
});
resize.observe(container);
let language = navigator.language.startsWith("zh") ? "zh" : "en";
function localize() {
  document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  document.querySelector("h1").textContent = entry.title[language];
  focus.title = focus.ariaLabel = language === "zh" ? "聚焦主体" : "Focus subject";
  const gesture = language === "zh" ? "拖动可环绕观察。" :
    "Drag to orbit.";
  document.querySelector("#description").textContent = entry.summary[language] + " " + gesture;
  document.querySelector("#language").textContent =
    language === "zh" ? "English" : "中文";
  const settings = document.querySelector("#settings");
  settings.replaceChildren();
  for (const control of entry.controls) {
    const label = document.createElement("label");
    const text = document.createElement("span");
    const input = document.createElement(
      control.type === "select" ? "select" : "input",
    );
    if (control.type === "select") {
      control.options.forEach((o) =>
        input.add(new Option(o.label[language], o.value)),
      );
    } else {
      input.type = control.type;
      ["min", "max", "step"].forEach((k) => {
        if (control[k] !== undefined) input[k] = control[k];
      });
    }
    input.value = params[control.key];
    function refresh() {
      text.textContent =
        control.label[language] +
        (control.type === "range" ? " · " + input.value : "");
    }
    refresh();
    input.oninput = () => {
      params[control.key] =
        control.type === "range" ? Number(input.value) : input.value;
      refresh();
      demo.set(params);
    };
    label.append(text, input);
    settings.append(label);
  }
}
document.querySelector("#language").onclick = () => {
  language = language === "en" ? "zh" : "en";
  localize();
};
localize();
const history = import.meta.glob("../../../website/ui/standalone-parameters.ts", { eager: true, import: "mountExampleHistory" });
Object.values(history)[0]?.();
let lastRead = 0, previous;
renderer.setAnimationLoop((time) => {
  orbit.update();
  roam.update(previous === undefined ? 0 : (time - previous) / 1000, false);
  previous = time;
  demo.update(time / 1000);
  renderer.render(scene, camera);
  if (time - lastRead > 180) {
    document.querySelector("#readout").textContent = demo.metrics?.() || "";
    lastRead = time;
  }
});
window.addEventListener(
  "pagehide",
  () => {
    resize.disconnect();
    renderer.setAnimationLoop(null);
    roam.dispose();
    demo.dispose();
    orbit.dispose();
    renderer.dispose();
  },
  { once: true },
);
