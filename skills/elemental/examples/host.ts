import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mountExampleHistory } from "../../../website/ui/standalone-parameters";
import type { Host, sequence } from "../../../website/rendering/elemental";
import layout from "./layout.html?raw";

type Label = { zh: string; en: string };
type Example = {
  title: Label;
  summary: Label;
  elemental: { peak: number };
  controls: {
    key: string;
    type: string;
    default: number | string | boolean;
    label: Label;
    min?: number;
    max?: number;
    step?: number;
  }[];
};

type Demo = ReturnType<ReturnType<typeof sequence>["finish"]> & {
  resetInteraction?(): () => void;
  renderShot?(camera: T.PerspectiveCamera, target: T.Vector3, render: () => void): void;
};

/** Give a standalone shot a ground reference without adding scenery to the effect. */
export function addExampleFloor(scene: T.Object3D, y: number) {
  const dark = [48, 57, 76, 255], pale = [65, 74, 94, 255];
  const tiles = new T.DataTexture(new Uint8Array([...dark, ...pale, ...pale, ...dark]), 2, 2);
  tiles.colorSpace = T.SRGBColorSpace;
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(60, 60);
  tiles.generateMipmaps = true;
  tiles.minFilter = T.NearestMipmapLinearFilter;
  tiles.needsUpdate = true;
  const floor = new T.Mesh(new T.PlaneGeometry(86.4, 86.4), new T.MeshBasicMaterial({ map: tiles }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = y;
  scene.add(floor);
  const stage = scene instanceof T.Scene ? scene : null;
  const previousFog = stage?.fog;
  if (stage) stage.fog = new T.Fog(0x080f20, 9, 31);
  return () => {
    floor.removeFromParent();
    floor.geometry.dispose();
    floor.material.dispose();
    tiles.dispose();
    if (stage) stage.fog = previousFog ?? null;
  };
}

export function mount(
  entry: Example,
  createDemo: (host: Host) => Demo | Promise<Demo>,
  load?: () => Promise<Host["previewModel"]>,
) {
  const lang = navigator.language.startsWith("zh") ? "zh" : "en";
  document.body.insertAdjacentHTML("afterbegin", layout);
  document.documentElement.lang = lang;
  document.title = document.querySelector("h1")!.textContent =
    entry.title[lang];
  document.querySelector("#description")!.textContent = entry.summary[lang];
  const stage = document.querySelector<HTMLElement>("#scene")!;
  const abort = new AbortController();
  const options = { signal: abort.signal };
  async function start() {
    const previewModel = await load?.();
    if (abort.signal.aborted) {
      previewModel?.dispose();
      return;
    }
    const scene = new T.Scene();
    const renderer = new T.WebGLRenderer({ antialias: true });
    const canvas = renderer.domElement;
    const camera = new T.PerspectiveCamera(37, 1, 0.03, 80);
    const orbit = new OrbitControls(camera, canvas);
    let demo: Demo;
    try {
      demo = await createDemo({ scene, previewModel, camera, canvas, orbit });
    } catch (error) {
      previewModel?.dispose();
      orbit.dispose();
      renderer.dispose();
      throw error;
    }
    if (abort.signal.aborted) {
      demo.dispose();
      orbit.dispose();
      renderer.dispose();
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0x080f20);
    stage.append(canvas);
    orbit.mouseButtons.MIDDLE = orbit.mouseButtons.RIGHT = T.MOUSE.PAN;
    canvas.addEventListener(
      "mousedown",
      (e) => {
        if (e.button === 1) e.preventDefault();
      },
      options,
    );
    const center = demo.layout.framing.getCenter(new T.Vector3());
    const size = demo.layout.framing.getSize(new T.Vector3());
    const focus = document.querySelector<HTMLButtonElement>("#focus-subject")!;
    focus.title = focus.ariaLabel =
      lang === "zh" ? "聚焦主体" : "Focus subject";
    focus.onclick = () => {
      camera.position.add(center).sub(orbit.target);
      orbit.target.copy(center);
      orbit.update();
    };
    const resize = new ResizeObserver(() => {
      const width = stage.clientWidth,
        height = Math.max(stage.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      orbit.target.copy(center);
      const d =
        1.83 * Math.max(size.y, size.x / camera.aspect, size.z * 0.78) +
        size.z * 0.42;
      camera.position.copy(demo.homeOffset).setLength(d).add(center);
      orbit.update();
      orbit.saveState();
    });
    resize.observe(stage);
    const values = Object.fromEntries(
      entry.controls.map((c) => [c.key, c.default]),
    );
    const form = document.querySelector("#controls")!;
    for (const c of entry.controls) {
      const label = document.createElement("label"),
        field = document.createElement("input"),
        out = document.createElement("output");
      field.type = c.type === "toggle" ? "checkbox" : c.type;
      if (c.type === "range")
        Object.assign(field, { min: c.min, max: c.max, step: c.step });
      if (field.type === "checkbox") field.checked = Boolean(c.default);
      else field.value = out.value = String(c.default);
      field.id = "control-" + c.key;
      label.append(
        Object.assign(document.createElement("span"), {
          textContent: c.label[lang],
        }),
        ...(field.type === "checkbox" ? [] : [out]),
        field,
      );
      form.append(label);
      field.addEventListener(
        "input",
        () => {
          if (field.type === "checkbox") values[c.key] = field.checked;
          else {
            values[c.key] =
              field.type === "range" ? field.valueAsNumber : field.value;
            out.value = field.value;
          }
          demo.set(values);
        },
        options,
      );
    }
    demo.set(values);
    mountExampleHistory(() => orbit.reset());
    let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let elapsed = entry.elemental.peak,
      last = performance.now();
    const play = document.querySelector<HTMLButtonElement>("#play")!;
    function sync() {
      play.textContent = playing
        ? lang === "zh"
          ? "暂停"
          : "Pause"
        : lang === "zh"
          ? "播放"
          : "Play";
    }
    play.onclick = () => {
      playing = !playing;
      sync();
    };
    sync();
    const restart = document.querySelector<HTMLButtonElement>("#replay")!;
    restart.textContent = lang === "zh" ? "重播" : "Replay";
    restart.onclick = () => {
      demo.resetInteraction?.();
      elapsed = 0;
      playing = true;
      sync();
    };
    let press: PointerEvent | undefined;
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        press = !e.defaultPrevented && e.isPrimary && e.button === 0 ? e : undefined;
      },
      options,
    );
    canvas.addEventListener(
      "pointerup",
      (e) => {
        if (
          press?.pointerId === e.pointerId &&
          Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) < 5
        )
          restart.click();
        press = undefined;
      },
      options,
    );
    const renderScene = () => renderer.render(scene, camera);
    renderer.setAnimationLoop((now) => {
      if (playing)
        elapsed = demo.timeline.advance(
          elapsed,
          Math.min(0.06, (now - last) / 1000),
        );
      last = now;
      orbit.update();
      demo.update(elapsed);
      if (demo.renderShot) demo.renderShot(camera, orbit.target, renderScene);
      else renderScene();
    });
    abort.signal.addEventListener("abort", () => {
      renderer.setAnimationLoop(null);
      resize.disconnect();
      orbit.dispose();
      demo.dispose();
      renderer.dispose();
    });
  }
  window.addEventListener(
    "pagehide",
    (e) => {
      if (!e.persisted) abort.abort();
    },
    options,
  );
  start().catch((error) => {
    console.error(error);
    const message = document.querySelector<HTMLElement>("#error")!;
    message.textContent =
      lang === "zh"
        ? "预览加载失败，请刷新重试。"
        : "Preview failed to load. Reload to retry.";
    message.hidden = false;
  });
}
