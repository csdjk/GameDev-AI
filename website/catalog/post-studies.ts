import * as T from "three";
import type { Values } from "./data";
import { setStudioEffectOverrides, studioSampleCount } from "./studio-panel";
import { cameraBody, chart, disposeStudyGroup, impeller } from "./post-study-subjects";
import { bindSubjectDrag } from "../rendering/subject-drag";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

type Study = "fxaa" | "msaa" | "smaa" | "vignette" | "film-grain" | "lens-distortion" | "image-sharpening";
export type PostStudyContext = { scene: T.Scene; canvas: HTMLCanvasElement; camera: T.PerspectiveCamera; orbit?: OrbitControls; requestDraw(): void; lang: "zh" | "en" };

const lensControl = {
  vignette: "vignette",
  "film-grain": "grain",
  "lens-distortion": "lensDistortion",
  "image-sharpening": "sharpen",
} as const;

function focusVignette(canvas: HTMLCanvasElement, iris: T.Vector3, requestDraw: () => void) {
  const home = new T.Vector3(.5,.5,1);
  const start = home.clone();
  const target = home.clone();
  const press = new T.Vector2();
  const events = new AbortController();
  const options = { signal: events.signal };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let started: number | undefined;
  let enabled = true, hovering = false;
  const comparison = () => canvas.parentElement?.querySelector<HTMLElement>("#image-comparison:not([hidden])");
  function reset() {
    hovering = false;
    started = undefined;
    iris.copy(home);
    requestDraw();
  }
  function returnHome() {
    if (reduced.matches || !enabled) return reset();
    hovering = false;
    start.copy(iris);
    started = performance.now();
    requestDraw();
  }
  // In split view a press anywhere on the image scrubs the divider. A
  // hovering mouse can explore the processed side without moving the split.
  canvas.addEventListener("pointermove", event => {
    if (!enabled || event.buttons || event.pointerType !== "mouse" || reduced.matches ||
        (!event.movementX && !event.movementY)) return;
    const overlay = comparison();
    if (!overlay) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = (event.clientX-box.left)/box.width;
    if (x*100 <= parseFloat(overlay.style.getPropertyValue("--split"))) {
      if (hovering) returnHome();
      return;
    }
    if (!hovering || started === undefined) started = performance.now();
    hovering = true;
    target.set(x,1-(event.clientY-box.top)/box.height,.875);
    requestDraw();
  },options);
  canvas.addEventListener("pointerleave", () => { if (hovering) returnHome(); },options);
  canvas.addEventListener("pointerdown", () => { if (hovering || comparison()) reset(); },options);
  reduced.addEventListener("change", () => {
    if (reduced.matches && (hovering || started !== undefined)) reset();
  }, options);
  window.addEventListener("blur", () => { if (hovering) reset(); },options);
  window.addEventListener("keydown", e => { if (hovering && e.key === "Escape") reset(); },options);
  const unbind = bindSubjectDrag(canvas, {
    hit() {
      return enabled && !comparison();
    },
    begin(p) { press.copy(p); },
    move(p) {
      if (!enabled) return;
      started = undefined;
      // Pulling further closes the stop. Retrace the same path to open it.
      const stop = .89 - .29 * T.MathUtils.smoothstep(press.distanceTo(p), .025, .88);
      iris.set(.5+.5*p.x,.5+.5*p.y,stop).clampScalar(0,1);
      requestDraw();
    },
    end(cancelled) {
      if (cancelled) reset();
      else returnHome();
    },
  });
  return {
    enable(value: boolean) {
      enabled = value;
      if (!value) reset();
    },
    update() {
      if (started === undefined) return;
      if (reduced.matches) return reset();
      const now = performance.now(), elapsed = now-started;
      if (hovering) {
        // Sample time once per frame so fast pointer streams do not keep
        // restarting the easing curve. A held pointer stops drawing.
        iris.lerp(target,1-Math.exp(-elapsed/36));
        if (iris.distanceToSquared(target)<1e-7) {
          iris.copy(target);
          started = undefined;
        } else started = now;
      } else {
        const t = Math.min(1,elapsed/360);
        iris.lerpVectors(start,home,1-(1-t)**3);
        iris.z = T.MathUtils.lerp(start.z,home.z,T.MathUtils.smootherstep(t,0,1));
        if (t === 1) started = undefined;
      }
      if (started !== undefined) requestDraw();
    },
    dispose() { events.abort(); unbind(); },
  };
}

export function createPostStudy({ scene, canvas, lang, requestDraw }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.name = "Optical test subject";
  root.rotation.y = study === "lens-distortion" ? .65 : study === "film-grain" ? .20 : .45;
  scene.add(root);
  let rotor: T.Group | undefined;
  if (study === "fxaa" || study === "msaa" || study === "smaa") rotor = impeller(root);
  else if (!scene.userData.studioReferenceImage) {
    if (study === "vignette" || study === "film-grain") cameraBody(root, study === "film-grain");
    else chart(root, study === "image-sharpening");
  }

  const focus = study === "vignette" && scene.userData.studyIris
    ? focusVignette(canvas,scene.userData.studyIris,requestDraw) : undefined;
  let speed = 0, requestedMode = 0;
  return {
    staticPreview: !rotor && study !== "film-grain",
    set(values: Values) {
      scene.userData.applyPostAdjustment?.(values);
      const enabled = values.enabled !== false;
      focus?.enable(enabled && Number(values.amount)>0);
      speed = T.MathUtils.degToRad(Number(values.speed) || 0);
      if (study === "fxaa" || study === "msaa" || study === "smaa") {
        const multisample = values.samples === "2" ? 2 : values.samples === "4" ? 3 : 4;
        root.rotation.x = T.MathUtils.degToRad(Number(values.tilt ?? 0));
        requestedMode = enabled ? study === "fxaa" ? 1 : study === "smaa" ? 6 : multisample : 0;
        setStudioEffectOverrides(canvas, { aa: requestedMode });
      } else {
        if (scene.userData.studyLensScale) scene.userData.studyLensScale.value = Number(values.lensScale ?? 1);
        setStudioEffectOverrides(canvas, { [lensControl[study]]: enabled ? Number(values.amount) : 0 });
      }
    },
    update(_time: number, delta = 0) {
      focus?.update();
      if (rotor) rotor.rotation.z += speed * delta;
    },
    metrics: study === "msaa" ? () => {
      const samples = studioSampleCount(canvas, requestedMode);
      const label = lang === "zh" ? "实际多重采样" : "Effective multisampling";
      return label + " · " + (samples > 1 ? samples + "× MSAA" : lang === "zh" ? "关闭" : "Off");
    } : undefined,
    dispose() {
      focus?.dispose();
      setStudioEffectOverrides(canvas, {});
      disposeStudyGroup(root);
    },
  };
}
