import { localLanguage, localized, translate as t } from "../language";
import { copyText } from "../clipboard";
import { uiMotionEnabled } from "../ui/preferences";
import { setIconAction } from "../ui/action-icons";
import { listModels, resolveModel, type LibraryModel, type Motion, type Performance } from "../animation";
import { createViewer, type View } from "./viewer";
import { createLists } from "./lists";
import { el, mount } from "./view";
import "./style.css";

mount();
const main = el("main-content"), player = el("player"), canvas = el<HTMLCanvasElement>("subject");
const notice = el("notice"), retry = el("retry"), source = el<HTMLAnchorElement>("original");
const play = el<HTMLButtonElement>("play"), seek = el<HTMLInputElement>("seek");
const speed = el<HTMLSelectElement>("speed"), view = el<HTMLSelectElement>("view");
const closeUp = el<HTMLButtonElement>("close-up");
const code = el<HTMLButtonElement>("use-motion"), share = el<HTMLButtonElement>("share");
const qs = new URL(location.href).searchParams;
let model: LibraryModel | undefined, motion: Motion | undefined;
let subject: Performance | undefined, time = 0, running = false, looping = qs.get("loop") !== "0";
let generation = 0;
if ([...speed.options].some(option => option.value === qs.get("speed"))) speed.value = qs.get("speed")!;
else speed.value = "1";
code.disabled = share.disabled = true;
closeUp.hidden = true;

function url() {
  const result = new URL(location.href);
  const q = result.searchParams;
  q.set("model", model!.id);
  q.set("motion", motion?.id ?? "none");
  for (const [key, value] of Object.entries({
    paused: motion && !running ? "1" : "",
    time: motion && !running && time ? time.toFixed(6) : "",
    speed: speed.value !== "1" ? speed.value : "",
    loop: !looping ? "0" : "",
  })) {
    if (value) q.set(key, value);
    else q.delete(key);
  }
  return result;
}

function sync() {
  setIconAction(play, running ? "pause" : "play", running ? t("Pause", "暂停") : t("Play", "播放"));
  el("loop").setAttribute("aria-pressed", String(looping));
  if (model) history.replaceState(history.state, "", url());
}

function message(title: string, again?: () => void) {
  notice.hidden = !title;
  notice.querySelector("span")!.textContent = title;
  retry.hidden = !again;
  retry.onclick = again ?? null;
  player.setAttribute("aria-busy", String(!!title && !again));
}

function tick(dt: number) {
  if (!running || !subject?.duration) return;
  time += dt * Number(speed.value);
  const restart = time >= subject.duration;
  if (restart) {
    if (looping) time %= subject.duration;
    else {
      running = false;
      time = subject.duration;
      sync();
    }
  }
  draw(restart);
}

function draw(reset = true) {
  if (!subject?.duration) return;
  viewer.sample(time, running, reset);
  seek.valueAsNumber = time;
  seek.style.setProperty("--progress", 100 * time / subject.duration + "%");
  el("now").textContent = time.toFixed(2);
  seek.setAttribute("aria-valuetext", time.toFixed(2) + " / " + subject.duration.toFixed(2) + " s");
}
function scrub(value: number) {
  if (!subject?.duration) return;
  running = false;
  time = Math.max(0, Math.min(value, subject.duration));
  draw();
  sync();
}
function step(direction: number) {
  if (!subject?.duration) return;
  const keys = subject.keyTimes;
  if (!keys?.length) {
    scrub(time + direction / 30);
    return;
  }
  // The native robot clips use a different cadence than the sword studies.
  const i = keys.findIndex(t => t > time + direction * .000001);
  const target = (i < 0 ? keys.length : i) - (direction < 0 ? 1 : 0);
  scrub(keys[Math.min(keys.length - 1, Math.max(0, target))]);
}
function toggle() {
  if (!subject?.duration) return;
  if (!running && time >= subject.duration) time = 0;
  running = !running;
  draw();
  sync();
}
function expand() {
  const expanded = main.classList.toggle("expanded");
  setIconAction(el("focus"), expanded ? "collapse" : "expand",
    expanded ? t("Exit expanded view","退出放大") : t("Expand preview","放大预览"));
  el("focus").focus();
}

let viewer: ReturnType<typeof createViewer>;
async function start() {
  message(t("Loading models…","正在载入模型…"));
  const catalog = await listModels();
  viewer = createViewer(canvas, tick);
  await viewer.ready;

  async function select(nextModel: LibraryModel, nextMotion?: Motion, initial = false) {
    const request = ++generation;
    if (model === nextModel && motion === nextMotion) {
      message("");
      return;
    }
    const currentRequest = () => request === generation && !viewer.signal.aborted;
    const animate = initial ? qs.get("paused") !== "1" && uiMotionEnabled() : uiMotionEnabled();
    message(t("Loading…", "正在载入…"));
    let next: Performance | undefined;
    try {
      next = await (nextMotion ?? nextModel).create();
      if (!currentRequest()) { next.dispose(); return; }
      const at = initial ? Math.min(Math.max(0, Number(qs.get("time")) || 0), next.duration) : 0;
      viewer.show(next, at, model === nextModel);
      subject = next;
      time = at;
      running = !!subject.duration && animate;
      if (nextModel !== model) view.value = "home";
      model = nextModel;
      motion = nextMotion;
      selectRow(model, motion);
      el("actor-name").textContent = localized(model);
      el("motion-name").textContent = motion ? localized(motion) : t("Model only","仅看模型");
      el("transport").hidden = !motion;
      closeUp.hidden = !motion?.source;
      closeUp.setAttribute("aria-pressed", "false");
      source.hidden = !motion?.source;
      if (motion?.source) {
        const query = new URLSearchParams({ lang: localLanguage() });
        if (motion.sourceForm) query.set("form", motion.sourceForm);
        source.href = import.meta.env.BASE_URL + motion.source + "/?" + query;
      }
      seek.max = String(subject.duration);
      el("duration").textContent = subject.duration.toFixed(2);
      code.disabled = share.disabled = false;
      draw();
      sync();
      message("");
      player.dataset.model = model.id;
      player.dataset.motion = motion?.id ?? "none";
      player.dataset.ready = "true";
    } catch (error) {
      if (next && next !== subject) next.dispose();
      if (!currentRequest()) return;
      console.error("Model preview", nextModel.id, nextMotion?.id, error);
      message(t("Could not load this selection", "所选内容加载失败"), () => select(nextModel, nextMotion, initial));
    }
  }
  const selectRow = createLists(catalog, select);
  const first = resolveModel(qs.get("model") ?? "quinn", catalog);
  const initialMotion = qs.get("motion") ?? (first?.group === "character" ? "idle" : "none");
  const action = first?.motions.find(m => m.id === initialMotion);
  if (!first || (!action && initialMotion !== "none")) {
    message(t("This model or animation isn't available here. Choose another.", "此处无法使用该模型或动画，请重新选择。"));
  } else {
    await select(first, action, true);
  }
}

play.onclick = toggle;
el("prev").onclick = () => step(-1);
el("next").onclick = () => step(1);
seek.oninput = () => scrub(seek.valueAsNumber);
speed.onchange = sync;
el("loop").onclick = () => { looping = !looping; sync(); };
closeUp.onclick = () => {
  const enable = closeUp.getAttribute("aria-pressed") !== "true";
  closeUp.setAttribute("aria-pressed", String(enable));
  viewer.closeUp(enable);
};
el("reset-view").onclick = () => {
  if (closeUp.getAttribute("aria-pressed") === "true") closeUp.click();
  view.value = "home";
  viewer?.frame();
};
view.onchange = () => viewer?.frame(view.value as View);
el("focus").onclick = expand;
window.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || document.querySelector("dialog[open]")) return;
  if (event.key === "Escape" && main.classList.contains("expanded")) { expand(); return; }
  if ((event.target as HTMLElement)?.closest("input,select,textarea") || !subject?.duration) return;
  if (event.code === "Space" && !(event.target as HTMLElement)?.closest("button,a")) {
    event.preventDefault();
    if (!event.repeat) toggle();
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  }
});
document.addEventListener("ui-motion-change", () => { if (!uiMotionEnabled() && running) toggle(); });

const manual = el<HTMLDialogElement>("manual");
el("close-copy").onclick = () => manual.close();
let toast: number;
async function copy(value: string, text: string) {
  if (await copyText(value)) {
    const feedback = el("feedback");
    feedback.textContent = text;
    feedback.hidden = false;
    window.clearTimeout(toast);
    toast = window.setTimeout(() => { feedback.hidden = true; }, 1800);
  } else {
    manual.showModal();
    const area = manual.querySelector("textarea")!;
    area.value = value;
    area.select();
  }
}
share.onclick = () => copy(url().href, t("Link copied", "已复制链接"));
code.onclick = () => {
  const args = motion ? [model!.id, motion.id] : [model!.id];
  const text = `import { createPerformance, measurePerformance } from "../../../website/animation";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";

export async function createDemo({ scene }: WebGLContext): Promise<PreviewEffect> {
  const subject = await createPerformance(${args.map(id => JSON.stringify(id)).join(", ")});
  const bounds = measurePerformance(subject);
  scene.add(subject.root);
  return {
    layout: { kind: "grounded", motion: bounds, supportY: subject.floor ?? bounds.min.y },
    studioBounds: bounds,
    set() {},
    update(seconds) {
      ${motion ? "subject.sample(seconds % subject.duration);" : "subject.sample(0);"}
    },
    dispose: subject.dispose,
  };
}`;
  void copy(text, t("Copied for a GameDev-AI case", "已复制，可在 GameDev-AI 案例中使用"));
};
window.addEventListener("pagehide", e => { if (!e.persisted) viewer?.dispose(); });
if (import.meta.hot) import.meta.hot.dispose(() => viewer?.dispose());
start().catch(error => {
  console.error("Model library", error);
  message(t("Could not open the 3D preview", "三维预览加载失败"), () => location.reload());
});
