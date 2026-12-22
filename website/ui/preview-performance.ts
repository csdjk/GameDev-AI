import * as T from "three";
import type { WebGPURenderer } from "three/webgpu";
import { localLanguage, translate } from "../language";
import { setIconAction } from "./action-icons";
import { createPreviewDiagnostics, type DebugMode, type DiagnosticBuffers } from "./preview-diagnostics";
import { mountPerformanceDrag } from "./preview-performance-drag";
import { createPreviewPopup, onPreviewHover } from "./preview-popups";
import "./preview-performance.css";

type Options = {
  scene: T.Scene; camera: T.PerspectiveCamera | T.OrthographicCamera;
  focus: T.Vector3;
  invalidate(): void;
  geometry?: boolean;
  buffers?: () => DiagnosticBuffers;
};
type Counts = { calls: number; triangles: number; points: number; lines: number; elements: number; renders: number };
type Sample = Counts & { cpu: number; debug: number; geometry: number; textures: number; programs: number; width: number; height: number; dpr: number };
type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
const empty = (): Counts => ({ calls: 0, triangles: 0, points: 0, lines: 0, elements: 0, renders: 0 });
const compact = (n: number) => Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
const mono = (n: number | undefined) => n === undefined ? "—" : n.toFixed(2);
const maxSamples = 120;

export function mountPreviewPerformance(renderer: T.WebGLRenderer | WebGPURenderer, options: Options) {
  const canvas = renderer.domElement;
  const surface = canvas.closest<HTMLElement>(".preview-workspace");
  const tools = surface?.querySelector<HTMLElement>(".preview-utilities");
  const fallback = { render(draw: () => void) { draw(); }, dispose() {} };
  if (!surface || !tools || new URLSearchParams(location.search).get("capture") === "1") return fallback;
  const lang = localLanguage(), t = (en: string, zh: string) => translate(en, zh, lang);
  const fpsBadge = document.createElement("span");
  fpsBadge.className = "preview-fps";
  fpsBadge.textContent = "— FPS";
  tools.closest(".preview-topbar")!.prepend(fpsBadge);
  const button = document.createElement("button");
  button.type = "button"; button.className = "preview-performance-toggle";
  setIconAction(button, "performance", t("Performance", "性能分析"));
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "preview-performance");
  const panel = document.createElement("section");
  panel.id = "preview-performance"; panel.className = "preview-performance";
  panel.hidden = true;
  panel.setAttribute("aria-label", t("Performance", "性能分析"));
  panel.innerHTML = `<header class="perf-heading" tabindex="0"><span class="perf-grip" aria-hidden="true"></span><strong></strong><button class="perf-close" type="button"></button></header>
    <div class="perf-body"><div class="perf-status" role="status"></div>
    <div class="perf-grid"></div>
    <div class="perf-graph-head"><span></span><span class="perf-graph-value"></span></div>
    <svg class="perf-graph" viewBox="0 0 288 52" preserveAspectRatio="none" aria-hidden="true"><path class="perf-budget" d="M0 39H288"/><path class="perf-trace"/></svg>
    <p class="perf-foot"></p></div>`;
  panel.querySelector("strong")!.textContent = t("Performance", "性能分析");
  const close = panel.querySelector<HTMLButtonElement>(".perf-close")!;
  setIconAction(close, "close", t("Close performance", "关闭性能分析"));
  const status = panel.querySelector<HTMLElement>(".perf-status")!;
  const grid = panel.querySelector<HTMLElement>(".perf-grid")!;
  const fields = new Map<string, HTMLElement>();
  const metrics = [
    ["backend", "Renderer", "渲染管线"],
    ["fps", "FPS", "FPS"], ["frame", "Frame time", "帧间隔"], ["cpu", "CPU render", "CPU 渲染"],
    ["gpu", "GPU time", "GPU 耗时"], ["calls", "Draw calls", "绘制调用"], ["triangles", "Triangles", "三角面"],
    ["renders", "Render calls", "渲染调用"], ["points", "Points", "点图元"], ["lines", "Lines", "线图元"],
    ["elements", "Vertex/index refs", "顶点/索引引用"], ["geometry", "Geometries", "几何体"], ["textures", "Textures", "纹理"],
    ["programs", "Programs", "Shader 程序"], ["resolution", "Buffer size", "缓冲区分辨率"], ["dpr", "DPR", "DPR"],
  ] as const;
  for (const [key, en, zh] of metrics) {
    const item = document.createElement("div"); item.className = "perf-metric";
    const label = document.createElement("span"); label.textContent = t(en, zh);
    const value = document.createElement("b"); value.dataset.metric = key; value.textContent = "—";
    item.append(label, value); grid.append(item); fields.set(key, value);
  }
  const graphTitle = panel.querySelector(".perf-graph-head span")!;
  graphTitle.textContent = t("Frame intervals · 120 frames", "帧间隔 · 最近 120 帧");
  const trace = panel.querySelector(".perf-trace")!;
  const graphValue = panel.querySelector(".perf-graph-value")!;
  const debugButton = document.createElement("button");
  debugButton.type = "button"; debugButton.className = "preview-debug-toggle";
  debugButton.setAttribute("aria-expanded", "false");
  debugButton.setAttribute("aria-controls", "preview-debug-menu");
  const debugMenu = document.createElement("section");
  debugMenu.id = "preview-debug-menu"; debugMenu.className = "preview-debug-menu"; debugMenu.hidden = true;
  debugMenu.setAttribute("aria-label", t("Debug view", "渲染调试"));
  debugMenu.innerHTML = `<strong class="debug-heading"></strong><div class="debug-options" role="group"></div><p class="perf-explanation"></p>`;
  debugMenu.querySelector(".debug-heading")!.textContent = t("Debug view", "渲染调试");
  const debugOptions = debugMenu.querySelector<HTMLElement>(".debug-options")!;
  debugOptions.setAttribute("aria-label", t("Render mode", "渲染模式"));
  const modeButtons = new Map<DebugMode, HTMLButtonElement>();
  const legend = document.createElement("div");
  legend.className = "perf-legend preview-debug-legend"; legend.hidden = true;
  legend.setAttribute("aria-label", t("Overdraw coverage scale", "重复覆盖色阶"));
  legend.innerHTML = `<div class="debug-legend-title"></div><div class="perf-heat"></div><div class="perf-heat-labels"><span>0</span><span>2</span><span>4</span><span>8</span><span>16+</span></div>`;
  legend.querySelector(".debug-legend-title")!.textContent = t("Overdraw · coverage", "Overdraw · 重复覆盖");
  const views: [DebugMode, string, string][] = [
    ["normal", "Beauty / normal", "正常渲染"],
    ["overdraw", "Overdraw (coverage)", "Overdraw · 重复覆盖"],
    ["wireframe", "Wireframe", "Wireframe · 线框"],
    ["normals", "View-space normals", "Normals · 视空间法线"],
    ["depth", "Linear depth", "Depth · 线性深度"],
    ["scene-color", "Scene color (pass)", "Scene Color · 场景颜色通道"],
    ["bloom", "Bloom (pass)", "Bloom · 泛光通道"],
  ];
  for (const [id, en, zh] of views) {
    const item = document.createElement("button");
    item.type = "button"; item.dataset.mode = id;
    item.textContent = t(en, zh); item.setAttribute("aria-pressed", String(id === "normal"));
    if (["overdraw","wireframe","normals","depth"].includes(id) && options.geometry === false) item.disabled = true;
    if ((id === "depth" || id === "normals") && options.camera instanceof T.OrthographicCamera) item.disabled = true;
    if (id === "scene-color" || id === "bloom") item.disabled = true;
    modeButtons.set(id, item); debugOptions.append(item);
  }
  const explanation = debugMenu.querySelector<HTMLElement>(".perf-explanation")!;
  const foot = panel.querySelector<HTMLElement>(".perf-foot")!;
  foot.textContent = t("Three.js draw submissions, including measured passes; CPU = measured render work. GPU timing is optional. Resource counts include renderer caches.", "Three.js 实际提交统计，包含采样范围内的渲染通道；CPU 为渲染区段耗时，GPU 计时依设备支持。资源数量含渲染器缓存。");
  tools.prepend(button, debugButton);
  surface.append(panel, debugMenu, legend);
  const drag = mountPerformanceDrag(surface, panel, t("Drag to move; arrow keys also move the window", "拖拽移动；方向键也可移动窗口"));
  let open = false, menuOpen = false, disposed = false, mode: DebugMode = "normal";
  const performancePopup = createPreviewPopup(surface, () => setOpen(false));
  const debugPopup = createPreviewPopup(surface, () => setMenu(false));
  let debug: ReturnType<typeof createPreviewDiagnostics> | undefined;
  let sample: Sample | undefined, last = 0, gpu: number | undefined;
  let intervals: number[] = [];
  const timer = window.setInterval(publish, 250);
  let extension: TimerExtension | null | undefined;
  let queries: WebGLQuery[] = [];
  const legacy = renderer instanceof T.WebGLRenderer;
  if (!legacy) debugButton.remove();
  const gl = legacy ? renderer.getContext() as WebGL2RenderingContext : undefined;
  const size = new T.Vector2();
  const events = new AbortController(), eventOptions = { signal: events.signal };
  canvas.addEventListener("webglcontextlost", () => {
    // Query objects and extension handles are tied to the old context generation.
    queries = [];
    gpu = extension = undefined;
  }, eventOptions);
  function clearQueries() {
    for (const q of queries) gl?.deleteQuery(q);
    queries = []; gpu = undefined;
  }
  function pollGPU() {
    if (!extension || !gl || gl.isContextLost()) return;
    if (gl.getParameter(extension.GPU_DISJOINT_EXT)) { clearQueries(); return; }
    while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = queries.shift()!;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      if (Number.isFinite(ns)) gpu = ns / 1e6;
      gl.deleteQuery(q);
    }
  }
  function setValue(key: string, text: string) { const field = fields.get(key)!; if (field.textContent !== text) field.textContent = text; }
  function publish() {
    if (disposed) return;
    const idle = !last || performance.now() - last > 600;
    const average = intervals.length ? intervals.reduce((a,b)=>a+b,0) / intervals.length : undefined;
    const rate = idle || average === undefined ? undefined : 1000 / average;
    const rounded = rate === undefined ? undefined : Math.round(rate);
    const label = (rounded ?? (idle ? "0" : "—")) + " FPS";
    if (fpsBadge.textContent !== label) fpsBadge.textContent = label;
    const band = rounded === undefined ? "idle" : rounded >= 60 ? "green" :
      rounded >= 45 ? "yellow" : rounded >= 30 ? "orange" : "red";
    if (fpsBadge.dataset.band !== band) fpsBadge.dataset.band = band;
    if (!open) return;
    pollGPU();
    panel.dataset.sampleState = idle ? "idle" : "active";
    status.textContent = idle ? t("Idle · last rendered frame", "空闲 · 最近渲染帧") :
      mode !== "normal" ? t("Debug view · FPS includes diagnostic overhead", "诊断模式 · FPS 包含诊断开销") : t("Live · actual rendered frames", "实时 · 实际渲染帧");
    const path = renderer.domElement.dataset.blackHoleBackend;
    setValue("backend", !legacy ? ("isWebGPUBackend" in renderer.backend ? "WebGPU · TSL" : "WebGL2 · TSL") : canvas.dataset.rendererFallback ? t("GL2 (fallback)", "GL2 (回退)") : path === "webgpu" ? "GL2 + WebGPU" : path === "webgl2-fallback"
      ? t("GL2 (fallback)", "GL2 (回退)") : "WebGL2");
    setValue("fps", rate?.toFixed(1) ?? "—");
    setValue("frame", idle || average === undefined ? "—" : mono(average) + " ms");
    setValue("gpu", gpu === undefined ? "—" : mono(gpu) + " ms");
    if (sample) {
      setValue("cpu", mono(sample.cpu) + " ms");
      setValue("calls", String(sample.calls)); setValue("triangles", compact(sample.triangles));
      setValue("renders", String(sample.renders)); setValue("points", compact(sample.points)); setValue("lines", compact(sample.lines));
      setValue("elements", compact(sample.elements)); setValue("geometry", String(sample.geometry));
      setValue("textures", String(sample.textures)); setValue("programs", String(sample.programs));
      setValue("resolution", sample.width + "×" + sample.height); setValue("dpr", sample.dpr.toFixed(2));
      panel.dataset.drawCalls = String(sample.calls); panel.dataset.triangles = String(sample.triangles);
      panel.dataset.debugCpu = sample.debug.toFixed(3);
    }
    const max = Math.max(33.333, ...intervals);
    trace.setAttribute("d", intervals.map((v,i) => (i?"L":"M")+(i*288/Math.max(1,maxSamples-1)).toFixed(1)+" "+(52-50*v/max).toFixed(1)).join(" "));
    panel.querySelector(".perf-budget")!.setAttribute("d", "M0 "+(52-50*16.667/max)+"H288");
    graphValue.textContent = mode !== "normal" && sample ? "Debug +" + mono(sample.debug) + " ms CPU" : average === undefined ? "—" : mono(average) + " ms";
  }
  function updateAvailability() {
    const buffers = options.buffers?.();
    modeButtons.get("scene-color")!.disabled = !buffers?.color;
    modeButtons.get("bloom")!.disabled = !buffers?.bloom;
  }
  function setMenu(value: boolean, focus = false) {
    if (disposed || menuOpen === value) return;
    if (value) debugPopup.activate(); else debugPopup.release();
    menuOpen = value; debugMenu.hidden = !value;
    debugButton.setAttribute("aria-expanded", String(value));
    if (value) {
      updateAvailability();
      if (focus) modeButtons.get(mode)?.focus({ preventScroll: true });
    } else if (focus) debugButton.focus({ preventScroll: true });
  }
  function updateExplanation() {
    legend.hidden = mode !== "overdraw";
    explanation.textContent = mode === "overdraw" ?
      t("Coverage estimate: additive fragment rasterization, depth disabled, 16+ saturates. Subject geometry only; custom deformation, alpha/discard and custom passes may differ; sprites and BatchedMesh are omitted.", "几何覆盖估算：禁用深度测试，逐片元累加，16+ 饱和。仅统计主体几何；自定义变形、透明裁剪和自定义 Pass 可能存在差异；不含 Sprite 和 BatchedMesh。") :
      mode === "wireframe" || mode === "normals" ? t("Subject geometry debug view. Custom vertex deformation and material normals may differ.", "主体几何诊断；自定义顶点变形和材质法线可能不同。") :
      mode === "depth" ? t("Linear depth from white to black. The display range extends to twice the focus distance, capped at the far plane.", "线性深度近白远黑。显示范围为相机到焦点距离的两倍，最远到远裁剪面。") :
      mode === "scene-color" || mode === "bloom" ? t("Actual intermediate texture from the active studio pipeline.", "当前 Studio 渲染管线实际输出的中间纹理。") :
      t("Choose a debug view to inspect geometry or a supported render buffer. GPU shader complexity is not available in WebGL.", "切换诊断视图可检查几何或实际中间渲染纹理。WebGL 无可靠的逐像素 Shader Complexity 数据。");
  }
  function setMode(next: DebugMode) {
    if (mode === next) return;
    mode = next;
    updateModeUI();
    if (next === "normal") { debug?.dispose(); debug = undefined; }
    options.invalidate();
  }
  function updateModeUI() {
    surface!.dataset.debugView = mode;
    canvas.dataset.debugView = mode;
    debugButton.dataset.active = String(mode !== "normal");
    const current = modeButtons.get(mode)!;
    setIconAction(debugButton, "layers", t("Debug view", "渲染调试") + " · " + current.textContent);
    for (const [id, item] of modeButtons) item.setAttribute("aria-pressed", String(id === mode));
    updateExplanation();
  }
  function setOpen(value: boolean) {
    if (disposed || open === value) return;
    if (value) performancePopup.activate(); else performancePopup.release();
    open = value; panel.hidden = !open; button.setAttribute("aria-expanded", String(open));
    if (open) {
      drag.restore();
      sample = undefined;
      if (gl && extension === undefined) extension = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExtension | null;
      panel.dataset.gpuTiming = extension ? "supported" : "unavailable";
      options.invalidate(); publish();
    } else {
      drag.end(); clearQueries();
    }
  }
  onPreviewHover(button, () => {
    setOpen(true);
    performancePopup.preview(button, panel);
  }, events.signal);
  onPreviewHover(debugButton, () => {
    setMenu(true);
    debugPopup.preview(debugButton, debugMenu);
  }, events.signal);
  button.addEventListener("click", () => {
    if (!performancePopup.pin()) setOpen(!open);
    button.focus({ preventScroll: true });
  }, eventOptions);
  close.addEventListener("click", () => { setOpen(false); button.focus(); }, eventOptions);
  debugButton.addEventListener("click", () => {
    if (debugPopup.pin()) modeButtons.get(mode)?.focus({ preventScroll: true });
    else setMenu(!menuOpen, true);
  }, eventOptions);
  for (const [id, item] of modeButtons) item.addEventListener("click", () => {
    if (!item.disabled) { setMode(id); setMenu(false, true); }
  }, eventOptions);
  document.addEventListener("pointerdown", e => {
    if (menuOpen && !debugMenu.contains(e.target as Node) && !debugButton.contains(e.target as Node)) setMenu(false);
  }, eventOptions);
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (menuOpen && (debugMenu.contains(e.target as Node) || debugButton.contains(e.target as Node))) {
      e.preventDefault(); e.stopPropagation(); setMenu(false, true);
    } else if (open && panel.contains(e.target as Node)) {
      e.preventDefault(); e.stopPropagation(); setOpen(false); button.focus();
    }
  }, { ...eventOptions, capture: true });
  updateModeUI();
  function drawDiagnostic() {
    if (mode === "normal" || !legacy) return 0;
    const debugStart = performance.now();
    const info = renderer.info;
    const { calls, triangles, points, lines } = info.render;
    // Keep the normal simulation and temporal history running independently of the monitor.
    try {
      debug ??= createPreviewDiagnostics(renderer, options.scene, options.camera, options.focus);
      if (!debug.draw(mode, options.buffers?.())) setMode("normal");
    } catch (error) { console.warn("Preview diagnostic unavailable", error); setMode("normal"); }
    finally { Object.assign(info.render, { calls, triangles, points, lines }); }
    return performance.now() - debugStart;
  }
  return {
    render(draw: () => void) {
      if (disposed) { draw(); return; }
      const start = performance.now();
      if (last) {
        const delta = start - last;
        if (delta > 0 && delta < 600) { intervals.push(delta); if (intervals.length > maxSamples) intervals.shift(); }
        else intervals = [];
      }
      last = start;
      if (!open) {
        draw();
        drawDiagnostic();
        if (menuOpen) updateAvailability();
        return;
      }
      if (!legacy) {
        const info = renderer.info;
        const auto = info.autoReset;
        info.autoReset = false;
        info.reset();
        try { draw(); } finally { info.autoReset = auto; }
        const { triangles, points, lines, drawCalls, frameCalls } = info.render;
        renderer.getDrawingBufferSize(size);
        sample = { calls: drawCalls, renders: frameCalls, points, lines, triangles,
          elements: triangles*3 + lines*2 + points, cpu: performance.now()-start, debug: 0,
          geometry: info.memory.geometries, textures: info.memory.textures, programs: info.memory.programs,
          width: size.x, height: size.y, dpr: renderer.getPixelRatio() };
        return;
      }
      if (!gl) throw Error("Missing WebGL context");
      const counts = empty();
      const info = renderer.info, oldUpdate = info.update, oldRender = renderer.render;
      // Count every Three.js draw submission instead of relying on info.render,
      // which is reset by each render pass and intentionally restored by Studio.
      info.update = function(count, primitive, instances) {
        counts.calls++;
        counts.elements += count * instances;
        if (primitive === gl.TRIANGLES) counts.triangles += count * instances / 3;
        else if (primitive === gl.POINTS) counts.points += count * instances;
        else if (primitive === gl.LINES) counts.lines += count * instances / 2;
        else if (primitive === gl.LINE_STRIP) counts.lines += Math.max(0,count-1) * instances;
        else if (primitive === gl.LINE_LOOP) counts.lines += count * instances;
        oldUpdate.call(info, count, primitive, instances);
      };
      renderer.render = function(s,c) { counts.renders++; return oldRender.call(renderer,s,c); };
      let query: WebGLQuery | null = null;
      try {
        if (extension && queries.length < 3 && !gl.isContextLost() && !gl.getQuery(extension.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
          query = gl.createQuery();
          if (query) gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
        }
      } catch {
        if (query) gl.deleteQuery(query);
        query = null;
        clearQueries(); extension = null; panel.dataset.gpuTiming = "unavailable";
      }
      try { draw(); }
      finally {
        info.update = oldUpdate; renderer.render = oldRender;
        if (query && extension) {
          try { gl.endQuery(extension.TIME_ELAPSED_EXT); queries.push(query); }
          catch { gl.deleteQuery(query); clearQueries(); extension = null; panel.dataset.gpuTiming = "unavailable"; }
        }
      }
      const cpu = performance.now() - start;
      renderer.getDrawingBufferSize(size);
      sample = { ...counts, cpu, debug: 0, geometry: info.memory.geometries, textures: info.memory.textures,
        programs: info.programs?.length ?? 0, width: size.x, height: size.y, dpr: renderer.getPixelRatio() };
      sample.debug = drawDiagnostic();
      if (menuOpen) updateAvailability();
    },
    dispose() {
      if (disposed) return;
      setOpen(false); setMenu(false); disposed = true; events.abort(); clearInterval(timer);
      drag.dispose(); debug?.dispose(); clearQueries();
      fpsBadge.remove(); panel.remove(); button.remove(); debugButton.remove(); debugMenu.remove(); legend.remove();
      delete canvas.dataset.debugView; delete surface.dataset.debugView;
    },
  };
}
