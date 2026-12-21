import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Spherical, MathUtils, type PerspectiveCamera } from "three";
import { perspectiveSubjectDistance } from "../catalog/subject-framing";
import type { Control } from "../catalog/data";
import type { PreviewEffect } from "../rendering/effect";
import { includeOrbitAngle, stopOrbitMotion } from "../ui/fly-camera";
import { parameterLanguage, parameterText } from "../ui/parameter-language";
import { translate } from "../language";
import { printDirection, type mountCard } from "../../skills/parallax-foil/src/card";
import { parts } from "../../skills/parallax-foil/src/index";
import markup from "./tools.html?raw";
import "./tools.css";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const prefersStill = () => reduced.matches || document.documentElement.dataset.uiMotion === "off";

// Import old lab links once, then let the gallery own all subsequent URLs.
export function readPrintLink(controls: Control[]) {
  const url = new URL(location.href);
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.slice(1));
  const legacy = query.get("v") === "3";
  for (const key of ["yaw", "pitch", "part", ...controls.map(c => c.key)]) {
    if (!hash.has(key)) continue;
    query.set(key, hash.get(key)!);
    hash.delete(key);
  }
  const angle = (key: string, fallback: number) => {
    const raw = query.get(key);
    query.delete(key);
    return raw?.trim() && Number.isFinite(Number(raw)) ? Number(raw) : fallback;
  };
  const view = !query.has("orbit") && (legacy || query.has("yaw") || query.has("pitch"));
  const yaw = angle("yaw", legacy ? 16 : -17), pitch = angle("pitch", legacy ? -3 : 4);
  if (legacy) {
    for (const [key, value] of Object.entries({ sparkle: "95", outline: "110", bloom: "115", paused: "1" }))
      if (!query.has(key)) query.set(key, value);
  }
  query.delete("v");
  const part = parts.find(key => key === query.get("part")) ?? "all";
  if (part === "all") query.delete("part");
  if (url.hash.includes("=")) url.hash = hash.toString();
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  return { part, angle: view ? { yaw, pitch } : undefined };
}

type Tools = {
  instance: PreviewEffect;
  orbit: OrbitControls;
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  signal: AbortSignal;
  printView?: ReturnType<typeof readPrintLink>;
  capture: boolean;
  t: (en: string, zh: string) => string;
  changed(): void;
  motion(still: boolean): void;
};

export function mountPrintTools({ instance, orbit, canvas, stage, signal, printView, capture, t, changed, motion }: Tools) {
  const print = instance as ReturnType<typeof mountCard>;
  // Previously shared isolated proofs still open as such, without a layer
  // selector in the gallery's material controls.
  let part = printView?.part ?? "all";
  if (part !== "all") print.set({ part });
  const camera = orbit.object as PerspectiveCamera;
  function face(yaw = 0, pitch = 0) {
    stopOrbitMotion(orbit);
    const offset = printDirection(yaw, pitch);
    const fit = (bearing: typeof offset) =>
      perspectiveSubjectDistance(print.layout.motion, bearing, camera.aspect, camera.fov);
    offset.multiplyScalar(Math.max(fit(print.homeOffset), fit(offset)));
    includeOrbitAngle(orbit, offset);
    orbit.target.set(0, 0, 0);
    camera.position.copy(offset);
    orbit.update();
    changed();
  }
  if (printView?.angle) face(printView.angle.yaw, printView.angle.pitch);
  if (capture) return;
  const options = { signal };
  const turn = document.createElement("div");
  turn.className = "foil-angles preview-hud-layer";
  turn.role = "group";
  turn.ariaLabel = t("Card views", "卡片视角");
  function addViews() {
    for (const [title, yaw, pitch] of [
      [t("Left", "左视"), -55, 0], [t("Front", "正面"), 0, 0],
      [t("Back", "背面"), 180, 16], [t("Right", "右视"), 55, 0],
    ] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = title;
      button.onclick = () => face(yaw, pitch);
      turn.append(button);
    }
  }
  if (part === "all") addViews();
  else {
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = t("Full card", "返回整卡");
    back.onclick = () => {
      const current = new URL(location.href);
      current.searchParams.delete("part");
      history.replaceState(history.state, "", current);
      part = "all";
      print.set({ part });
      parameterText(proof, "Export front", "导出正面");
      back.remove();
      addViews();
      changed();
    };
    turn.append(back);
  }
  stage.append(turn);
  canvas.tabIndex = 0;
  canvas.addEventListener("dblclick", () => face(), options);
  canvas.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Home") face();
    else if (e.code === "Space") {
      if (!e.repeat) document.getElementById("pause")!.click();
    } else if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(e.key)) {
      stopOrbitMotion(orbit);
      const offset = camera.position.clone().sub(orbit.target);
      const view = new Spherical().setFromVector3(offset);
      view.theta += MathUtils.degToRad(5) * (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"));
      view.phi += MathUtils.degToRad(5) * (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp"));
      camera.position.copy(offset.setFromSpherical(view.makeSafe())).add(orbit.target);
      orbit.update();
      changed();
    } else return;
    e.preventDefault();
  }, options);
  document.addEventListener("ui-motion-change", () => motion(prefersStill()), options);

  // Share the settled camera, including the last bit of OrbitControls damping.
  let settling = 0;
  function saveView() {
    clearTimeout(settling);
    settling = window.setTimeout(() => { settling = 0; changed(); }, 150);
  }
  const followDamping = () => { if (settling) saveView(); };
  orbit.addEventListener("end", saveView);
  orbit.addEventListener("change", followDamping);

  document.getElementById("controls")!.insertAdjacentHTML("afterend", markup);
  const tools = document.querySelector<HTMLElement>(".foil-tools")!;
  const proof = tools.querySelector<HTMLButtonElement>("[data-proof]")!;
  const view = tools.querySelector<HTMLButtonElement>("[data-view]")!;
  const message = tools.querySelector<HTMLElement>("[role=status]")!;
  if (part === "all") parameterText(proof, "Export front", "导出正面");
  else parameterText(proof, "Export layer", "导出图层");
  parameterText(view, "Save view", "保存当前视角");
  function save(current: boolean) {
    const filename = "foil-" + part + (current ? "-view" : "") + ".png";
    const fail = (error: unknown) => {
      console.error(error);
      proof.disabled = view.disabled = false;
      message.textContent = translate("Could not save PNG", "PNG 保存失败", parameterLanguage());
      message.hidden = false;
    };
    message.hidden = true;
    proof.disabled = view.disabled = true;
    try {
      print.snapshot(current ? undefined : part).toBlob(blob => {
        if (signal.aborted) return;
        if (!blob) return fail(new Error("PNG encoding failed"));
        proof.disabled = view.disabled = false;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      });
    } catch (error) { fail(error); }
  }
  proof.onclick = () => save(false);
  view.onclick = () => save(true);
  signal.addEventListener("abort", () => {
    clearTimeout(settling);
    orbit.removeEventListener("end", saveView);
    orbit.removeEventListener("change", followDamping);
    turn.remove();
    tools.remove();
  }, { once: true });
}
