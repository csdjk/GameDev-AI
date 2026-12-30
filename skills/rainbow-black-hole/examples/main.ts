import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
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
const credit = document.querySelector<HTMLAnchorElement>("#credit")!;
credit.href = entry.credit.url[lang];
credit.textContent = `${entry.credit.role[lang]} · ${entry.credit.author} (${entry.credit.handle}) ↗`;
document.querySelector("#description")!.textContent = entry.summary[lang];
const host = document.querySelector<HTMLElement>("#scene")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
reset.title = reset.ariaLabel = lang === "zh" ? "重置预览" : "Reset preview";

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x101a20);
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 180);
  camera.position.set(2.6, 1.7, 3.4);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
  orbit.mouseButtons.RIGHT = THREE.MOUSE.PAN;
  renderer.domElement.addEventListener("mousedown", (event) => {
    if (event.button === 1) event.preventDefault();
  });
  orbit.enableDamping = true;
  orbit.minDistance = 2.5;
  orbit.maxDistance = 60;
  orbit.target.y = -1.5;
  orbit.update();
  orbit.saveState();
  const center = orbit.target.clone();
  const focus = document.querySelector<HTMLButtonElement>("#focus-subject")!;
  focus.title = focus.ariaLabel = lang === "zh" ? "聚焦主体" : "Focus subject";
  focus.onclick = () => {
    const offset = camera.position.clone().sub(orbit.target);
    orbit.enableDamping = false;
    orbit.update();
    orbit.target.copy(center);
    camera.position.copy(center).add(offset);
    orbit.update();
    orbit.enableDamping = true;
  };
  scene.add(new THREE.HemisphereLight(0xffffff, 0x496076, 1.7));
  const light = new THREE.DirectionalLight(0xfff4e2, 2.4);
  light.position.set(-2, 4, 3);
  scene.add(light);
  type Post = Parameters<Parameters<typeof createDemo>[0]["setPostEffect"]>[0];
  let post: Post;
  const demo = createDemo({
    THREE,
    scene,
    camera,
    renderer,
    lang,
    setPostEffect(effect) {
      post = effect;
    },
  });
  const depthTexture = new THREE.DepthTexture(1, 1);
  const frame = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture,
    type: renderer.extensions.has("EXT_color_buffer_float")
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType,
  });
  const display = new THREE.MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    map: frame.texture,
  });
  const screen = new FullScreenQuad(display);
  const message = document.querySelector<HTMLElement>("#error")!;
  const pause = document.querySelector<HTMLButtonElement>("#pause")!;
  const replay = document.querySelector<HTMLButtonElement>("#replay")!;
  let elapsed = 0,
    paused = false;
  function setPause(value: boolean) {
    paused = value;
    pause.textContent =
      lang === "zh" ? (value ? "继续" : "暂停") : value ? "Resume" : "Pause";
  }
  setPause(false);
  pause.onclick = () => {
    if (elapsed >= demo.timeline.duration) elapsed = 0;
    setPause(!paused);
  };
  replay.textContent = lang === "zh" ? "重播" : "Replay";
  replay.onclick = () => {
    elapsed = 0;
    setPause(false);
  };

  const grid = new THREE.GridHelper(96, 64, 0x34465c, 0x243548);
  scene.add(grid);
  camera.position.copy(demo.homeOffset).add(center);
  orbit.update();
  orbit.saveState();
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.default]));
  const state = { ...defaults };
  const form = document.querySelector<HTMLFormElement>("#controls")!;
  for (const c of controls) {
    const field =
      c.type === "select"
        ? document.createElement("select")
        : document.createElement("input");
    if (field instanceof HTMLSelectElement) {
      for (const option of c.options ?? [])
        field.add(
          new Option(
            option.label[lang],
            option.value,
            option.value === c.default,
            option.value === c.default,
          ),
        );
    } else {
      field.type = c.type === "toggle" ? "checkbox" : c.type;
      if (c.type === "range")
        Object.assign(field, { min: c.min, max: c.max, step: c.step });
      if (c.type === "toggle") field.defaultChecked = Boolean(c.default);
      else field.defaultValue = String(c.default);
    }

    field.id = "control-" + c.key;
    const label = document.createElement("label");
    label.htmlFor = field.id;
    label.append(
      Object.assign(document.createElement("span"), {
        textContent: c.label[lang],
      }),
    );
    const output = document.createElement("output");
    output.defaultValue = String(c.default);
    if (c.type === "range") label.append(output);
    label.append(field);
    form.append(label);
    field.addEventListener("input", () => {
      const value =
        field instanceof HTMLInputElement && field.type === "checkbox"
          ? field.checked
          : c.type === "range"
            ? Number(field.value)
            : field.value;
      state[c.key] = value;
      output.value = String(value);
      demo.set(state);
    });
  }
  reset.onclick = () => {
    replay.click();
    form.reset();
    Object.assign(state, defaults);
    demo.set(state);
    orbit.reset();
  };
  demo.set(state);
  const history = import.meta.glob<(resetCamera?: () => void) => void>(
    "../../../website/ui/standalone-parameters.ts",
    { eager: true, import: "mountExampleHistory" },
  );
  Object.values(history)[0]?.(() => orbit.reset());
  const resize = new ResizeObserver(() => {
    const width = host.clientWidth,
      height = host.clientHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    frame.setSize(renderer.domElement.width, renderer.domElement.height);
  });
  resize.observe(host);
  let previous = performance.now();
  renderer.setAnimationLoop((now: number) => {
    if (!paused) {
      elapsed = demo.timeline.advance(elapsed, (now - previous) / 1000);
      if (elapsed >= demo.timeline.duration) setPause(true);
    }
    previous = now;
    orbit.update();
    demo.update(elapsed);
    renderer.setRenderTarget(frame);
    grid.position.y = demo.studioBounds.min.y;
    renderer.render(scene, camera);
    display.map = post!(frame.texture, depthTexture, frame.width, frame.height);
    renderer.setRenderTarget(null);
    screen.render(renderer);
    const status = demo.metrics();
    if (message.textContent !== status) {
      message.hidden = !status;
      message.textContent = status;
    }
  });
  window.addEventListener(
    "pagehide",
    (event) => {
      if (event.persisted) return;
      renderer.setAnimationLoop(null);
      resize.disconnect();
      orbit.dispose();
      grid.dispose();
      demo.dispose();
      frame.dispose();
      screen.dispose();
      display.dispose();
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
