import {
  openDevice,
  closeDevice,
  selectRoute,
  type Device,
  type Route,
} from "../rendering/backend";
import { pipeline, defaults } from "./pipeline";
import { cases, type Case } from "./effects";

const element = (id: string) => document.getElementById(id) as HTMLInputElement;
const status = element("status"),
  stage = document.querySelector("section")!;
type Example = Case | "pbr";
const query = new URLSearchParams(location.search);
// The standalone source archive contains only the self-contained lab.
const gallery = Object.values(
  import.meta.glob<typeof import("./studio-study")>("./studio-study.ts"),
).at(0);
const integration = query.get("studio") === "1" && !!gallery;
if (gallery) {
  const link = document.createElement("a");
  link.href = integration ? "?" : "?studio=1";
  link.textContent = integration ? "查看最小原型" : "对照项目展台";
  if (integration) {
    element("example").append(new Option("微表面 PBR 材质", "pbr"));
    document.querySelector("h1")!.textContent = "项目展台对照";
    document.querySelector("p")!.textContent =
      "A 使用效果馆展台，B 和 C 使用节点材质与 RenderPipeline。PBR 材质使用项目样球，粒子和黑洞仅展示核心算法。";
    for (const key of ["depth", "post", "reflection", "graph"])
      element(key).parentElement!.style.display = "none";
  }
  document.querySelector("p")!.append(" ", link);
}
const state = { ...defaults };
let device: Device | undefined,
  pass:
    | (Pick<ReturnType<typeof pipeline>, "compile" | "render" | "dispose"> &
        Partial<Pick<ReturnType<typeof pipeline>, "resize">>)
    | undefined;
let compiling: Promise<void> | undefined;
let playing = false,
  last = 0,
  ticket = 0,
  frameId = 0,
  selection: Example = "stage";
const names = {
  A: "WebGLRenderer · WebGL2",
  B: "WebGPURenderer · WebGL2",
  C: "WebGPURenderer · WebGPU",
};
async function release() {
  pass?.dispose();
  pass = undefined;
  const old = device;
  device = undefined;
  if (old) await closeDevice(old);
}
function pause() {
  cancelAnimationFrame(frameId);
  playing = false;
  element("play").textContent = "播放";
}
function controls() {
  for (const [k, v] of Object.entries(state)) {
    if (typeof v === "boolean") element(k).checked = v;
    else element(k).value = String(v);
  }
  element("depth").disabled = !state.post;
  element("graph").disabled = !state.post || device?.route === "A";
  element("parameter").firstChild!.textContent = {
    stage: "",
    pbr: "金属度",
    fresnel: "边缘指数",
    dissolve: "消融阈值",
    particles: "扩散距离",
    rainbow: "吸积盘亮度",
  }[selection];
  element("parameter").style.display = selection === "stage" ? "none" : "";
}
function fail(error: unknown) {
  pause();
  status.textContent = String(error);
  console.error(error);
}
async function load(
  route: Route,
  id: Example,
  w = 960,
  h = 540,
  reuse = true,
  timed = false,
) {
  const token = ++ticket;
  const previous = compiling;
  if (previous) {
    try {
      await previous;
    } catch (error) {
      console.warn("Superseded pipeline failed to compile", error);
    }
    if (token !== ticket) return;
  }
  pause();
  status.textContent = "正在准备材质…";
  const start = performance.now();
  if (!reuse || device?.route !== route) {
    await release();
    if (token !== ticket) return;
  } else {
    pass?.dispose();
    pass = undefined;
  }
  if (!device) {
    const opened = await openDevice(route, timed);
    if (token !== ticket) {
      await closeDevice(opened);
      return;
    }
    device = opened;
    const canvas = opened.renderer.domElement;
    stage.replaceChildren(canvas);
    function lost() {
      if (device !== opened) return;
      pause();
      if (route === "A") {
        status.textContent = "WebGL2 已丢失，正在等待恢复";
        canvas.addEventListener(
          "webglcontextrestored",
          () => {
            if (device === opened)
              void load("A", selection, w, h, false).catch(fail);
          },
          { once: true },
        );
        return;
      }
      void load("A", selection, w, h, false)
        .then(() => {
          if (device?.route === "A")
            status.textContent = names.A + " · 设备丢失后回退";
        })
        .catch(fail);
    }
    canvas.addEventListener("webglcontextlost", lost);
    if (opened.route !== "A") opened.renderer.onDeviceLost = lost;
  }
  const init = performance.now() - start;
  selection = id;
  element("route").value = device.route;
  element("example").value = id;
  controls();
  const create = integration ? (await gallery()).studioPipeline : undefined;
  if (token !== ticket) return;
  if (create) pass = create(device, id, w, h);
  else {
    if (id === "pbr") throw Error("PBR requires the project studio");
    const minimal = pipeline(device, id);
    minimal.resize(w, h);
    pass = minimal;
  }
  const active = pass;
  const before = performance.now();
  compiling = active.compile(state);
  try {
    await compiling;
  } finally {
    compiling = undefined;
  }
  if (token !== ticket) return;
  const compile = performance.now() - before;
  active.render(state);
  status.textContent = names[device.route];
  return {
    route: device.route,
    init,
    compile,
    first: performance.now() - start,
  };
}
async function select() {
  const id = element("example").value as Example,
    requested = element("route").value;
  const auto = requested === "auto";
  const route = auto
    ? selectRoute(
        ["B", "C"],
        matchMedia("(pointer:coarse), (max-width:700px)").matches,
        !!navigator.gpu,
      )
    : (requested as Route);
  const token = ticket + 1;
  try {
    await load(route, id);
    if (auto && token === ticket) element("route").value = "auto";
  } catch (error) {
    if (token !== ticket) return;
    if (route === "A") {
      fail(error);
      return;
    }
    console.warn(error);
    await load("A", id, 960, 540, false);
    if (token + 1 === ticket)
      status.textContent = names.A + " · " + route + " 不可用，已回退";
  }
}
function draw() {
  if (!compiling) pass?.render(state);
}
function frame(now: number) {
  if (!playing) return;
  state.time = (state.time + (now - last) / 1000) % 10;
  last = now;
  element("time").value = String(state.time);
  draw();
  frameId = requestAnimationFrame(frame);
}
element("play").onclick = () => {
  if (playing) return pause();
  playing = true;
  last = performance.now();
  element("play").textContent = "暂停";
  frameId = requestAnimationFrame(frame);
};
element("reset").onclick = () => {
  pause();
  Object.assign(state, defaults);
  controls();
  draw();
};
for (const key of ["time", "angle", "amount"] as const)
  element(key).oninput = () => {
    if (key === "time") pause();
    state[key] = Number(element(key).value);
    draw();
  };
for (const key of ["depth", "post", "reflection", "graph"] as const)
  element(key).onchange = () => {
    state[key] = element(key).checked;
    controls();
    draw();
  };
for (const id of ["example", "route"])
  element(id).onchange = () => void select().catch(fail);
const id = query.get("case") as Example,
  route = query.get("route");
if (id === "pbr" ? integration : cases.includes(id))
  element("example").value = id;
if (route === "B" || route === "C" || route === "auto")
  element("route").value = route;
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) {
    ticket++;
    pause();
    void release().catch(console.error);
  }
});
const damBreak = Object.values(
  import.meta.glob<typeof import("./dam-break/main")>("./dam-break/main.ts"),
).at(0);
const showDam = query.get("case") === "dam-break";
if (damBreak && !showDam) {
  const link = document.createElement("a");
  link.href = "?case=dam-break";
  link.textContent = "溃坝实验 · WebGPU";
  document.querySelector("p")!.append(" ", link);
}
const ready = showDam && damBreak
  ? damBreak().then(module => module.startDamBreak()).catch(fail)
  : select().catch(fail);
Object.assign(window, {
  lab: {
    load,
    ready,
    state,
    draw,
    defaults,
    integration,
    release,
    get device() {
      return device;
    },
    get pass() {
      return pass;
    },
  },
});
