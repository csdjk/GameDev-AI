import { translate, message, localized, type Locale } from "../language";
import {
  normalizeHex, relativeLuminance, contrastRatio, easingSample, difficultyCurve, resourceEconomy,
  attackPhase, guardState, springSample, frameBudget, clampUnit, type EasingKind, type GuardState,
} from "./concept-lab-models";
import "./concept-labs.css";

type Words = { en: string; zh: string };
type Point = readonly [number, number];
let sequence = 0;
const mounted = new WeakMap<HTMLElement, () => void>();
const svgNS = "http://www.w3.org/2000/svg";
const number = (value: number, digits = 2) => value.toFixed(digits).replace(/\.?0+$/, "") || "0";
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}
function scope(host: HTMLElement, slug: string, locale: Locale, title: Words, introduction: Words) {
  const root = el("section", "concept-lab");
  root.dataset.conceptLab = slug;
  const stage = el("div", "concept-stage");
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", localized(title, locale));
  const controls = el("div", "cl-controls");
  root.append(el("h2", "", localized(title, locale)), el("p", "cl-intro", localized(introduction, locale)), stage, controls);
  host.replaceChildren(root);
  const controller = new AbortController(), cleanups: (() => void)[] = [];
  return {
    root, stage, controls, locale,
    tr: (en: string, zh: string) => translate(en, zh, locale),
    words: (value: Words) => localized(value, locale),
    on(target: EventTarget, type: string, listener: EventListener) {
      target.addEventListener(type, listener, { signal: controller.signal });
    },
    cleanup(fn: () => void) { cleanups.push(fn); },
    dispose() {
      controller.abort();
      for (const cleanup of cleanups) cleanup();
      root.remove();
    },
  };
}
type Scope = ReturnType<typeof scope>;
function note(s: Scope, words: Words) { s.root.append(el("p", "cl-note", s.words(words))); }
function source(s: Scope, url: string, words: Words) {
  const link = el("a", "cl-source", s.words(words));
  link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
  s.root.append(link);
}
function action(s: Scope, parent: HTMLElement, words: Words, run: () => void) {
  const button = el("button", "cl-button", s.words(words));
  button.type = "button"; s.on(button, "click", run); parent.append(button);
  return button;
}
function range(s: Scope, key: string, words: Words, min: number, max: number, step: number, value: number, unit = "", parent = s.controls) {
  const label = el("label", "cl-field"), input = el("input"), output = el("output", "cl-value");
  input.type = "range"; input.id = "cl-" + (++sequence); input.dataset.control = key;
  input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value);
  label.htmlFor = input.id; output.htmlFor = input.id;
  const line = el("span", "cl-field-line");
  line.append(el("span", "", s.words(words)), output); label.append(line, input); parent.append(label);
  const update = () => { output.value = number(input.valueAsNumber) + unit; };
  s.on(input, "input", update); update();
  return { input, output, value: () => input.valueAsNumber, update };
}
function select(s: Scope, key: string, words: Words, choices: { value: string; label: Words }[], value: string) {
  const label = el("label", "cl-field"), input = el("select");
  input.id = "cl-" + (++sequence); input.dataset.control = key; label.htmlFor = input.id;
  for (const choice of choices) {
    const option = el("option", "", s.words(choice.label)); option.value = choice.value; input.append(option);
  }
  input.value = value; label.append(el("span", "", s.words(words)), input); s.controls.append(label);
  return input;
}
function readouts(s: Scope, entries: { key: string; label: Words }[], parent = s.stage) {
  const dl = el("dl", "cl-readouts"), values: Record<string, HTMLElement> = {};
  for (const item of entries) {
    const cell = el("div"), dd = el("dd");
    dd.dataset.readout = item.key; values[item.key] = dd;
    cell.append(el("dt", "", s.words(item.label)), dd); dl.append(cell);
  }
  parent.append(dl); return values;
}
function legend(s: Scope, parent: HTMLElement, rows: { label: Words; className: string; dashed?: boolean }[]) {
  const list = el("ul", "cl-legend");
  for (const row of rows) {
    const item = el("li"), swatch = el("span", "cl-swatch " + row.className + (row.dashed ? " cl-dashed" : ""));
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, el("span", "", s.words(row.label))); list.append(item);
  }
  parent.append(list);
}
function runway(parent: HTMLElement, title: string, className: string, spring = false) {
  const row = el("div", "cl-runway-row"), heading = el("div", "cl-runway-label"), value = el("output", "cl-value");
  heading.append(el("span", "", title), value);
  const track = el("div", "cl-track" + (spring ? " cl-spring-track" : "")), dot = el("i", "cl-dot " + className);
  dot.setAttribute("aria-hidden", "true");
  const inner = el("div", "cl-runway"); inner.append(dot); track.append(inner); row.append(heading, track); parent.append(row);
  return { dot, value };
}
function plot(s: Scope, parent: HTMLElement, description: Words, xLabel: Words, yLabel: Words, maximumX: number, minimumY: number, maximumY: number) {
  const figure = el("figure", "cl-plot");
  const drawing = svg("svg", { viewBox: "0 0 480 224", role: "img", "aria-label": s.words(description) });
  const grid = svg("g", { class: "cl-grid" }), paths = svg("g"), marks = svg("g");
  drawing.append(grid, paths, marks);
  const axes = el("figcaption", "cl-axes");
  axes.append(el("span", "", s.words(yLabel) + " ↑"), el("span", "", s.words(xLabel) + " →"));
  figure.append(drawing, axes); parent.append(figure);
  let xMax = maximumX, yMin = minimumY, yMax = maximumY;
  const left = 40, right = 464, top = 14, bottom = 194;
  const x = (value: number) => left + value / Math.max(0.001, xMax) * (right - left);
  const y = (value: number) => bottom - (value - yMin) / Math.max(0.001, yMax - yMin) * (bottom - top);
  const series = new Map<string, { path: SVGPathElement; points: Point[] }>();
  const circles = new Map<string, SVGCircleElement>();
  const cursor = svg("line", { class: "cl-cursor", y1: top, y2: bottom, visibility: "hidden" });
  marks.append(cursor);
  const drawPath = (path: SVGPathElement, points: Point[]) =>
    path.setAttribute("d", points.map((point, index) => (index ? "L" : "M") + x(point[0]).toFixed(2) + " " + y(point[1]).toFixed(2)).join(" "));
  const refreshGrid = () => {
    grid.replaceChildren();
    for (let i = 0; i <= 4; i++) {
      const value = yMin + (yMax - yMin) * i / 4, py = y(value);
      const label = svg("text", { x: left - 7, y: py + 4, "text-anchor": "end" });
      label.textContent = number(value, 2);
      grid.append(svg("line", { x1: left, x2: right, y1: py, y2: py }), label);
    }
    for (let i = 0; i <= 4; i++) {
      const value = xMax * i / 4, px = x(value), label = svg("text", { x: px, y: bottom + 19, "text-anchor": "middle" });
      label.textContent = number(value, 2);
      grid.append(svg("line", { x1: px, x2: px, y1: top, y2: bottom }), label);
    }
    for (const item of series.values()) drawPath(item.path, item.points);
  };
  refreshGrid();
  return {
    element: drawing,
    setRange(maxX: number, minY: number, maxY: number) { xMax = maxX; yMin = minY; yMax = maxY; refreshGrid(); },
    series(key: string, points: Point[], className: string, dashed = false) {
      let item = series.get(key);
      if (!item) {
        const path = svg("path", { class: "cl-curve " + className + (dashed ? " cl-dashed" : ""), "data-series": key });
        item = { path, points }; series.set(key, item); paths.append(path);
      }
      item.points = points; drawPath(item.path, points);
    },
    cursor(value: number) { cursor.setAttribute("x1", String(x(value))); cursor.setAttribute("x2", String(x(value))); cursor.setAttribute("visibility", "visible"); },
    mark(key: string, px: number, py: number, className = "cl-a") {
      let circle = circles.get(key);
      if (!circle) { circle = svg("circle", { r: 4.5, class: "cl-mark " + className }); circles.set(key, circle); marks.append(circle); }
      circle.setAttribute("class", "cl-mark " + className);
      circle.setAttribute("cx", String(x(px))); circle.setAttribute("cy", String(y(py)));
    },
  };
}
function timeline(s: Scope, duration: () => number, draw: (progress: number) => void, initial = 0) {
  const panel = el("div", "cl-timeline"), buttons = el("div", "cl-buttons");
  const control = range(s, "timeline", { en: "Timeline", zh: "时间轴" }, 0, 1, 0.001, initial, "", panel);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let progress = clampUnit(initial), running = false, raf = 0, previous = 0, disposed = false;
  const play = action(s, buttons, { en: "Play", zh: "播放" }, () => running ? pause() : start());
  const replay = action(s, buttons, { en: "Replay", zh: "重播" }, () => { pause(); progress = 0; refresh(); if (!reduced.matches) start(); });
  play.dataset.action = "play"; replay.dataset.action = "replay";
  panel.append(buttons);
  const hint = el("p", "cl-motion-note", s.tr("Reduced motion is enabled. Inspect each moment with the timeline.", "已启用减少动态效果，请拖动时间轴查看各个时刻。"));
  panel.append(hint); s.controls.append(panel);
  function refresh() {
    if (disposed) return;
    control.input.value = String(progress);
    const reading = message("{time} s / {duration} s", { time: (progress * duration()).toFixed(2), duration: duration().toFixed(2) }, "{time} 秒 / {duration} 秒", s.locale);
    control.output.value = reading; control.input.setAttribute("aria-valuetext", reading);
    draw(progress);
  }
  function pause() {
    running = false; cancelAnimationFrame(raf); raf = 0;
    play.textContent = s.tr("Play", "播放"); play.setAttribute("aria-pressed", "false");
  }
  function tick(now: number) {
    raf = 0;
    if (!running || disposed || document.hidden || reduced.matches) { pause(); return; }
    progress = Math.min(1, progress + Math.max(0, Math.min(0.1, (now - previous) / 1000)) / Math.max(0.001, duration()));
    previous = now; refresh();
    if (progress >= 1) pause(); else raf = requestAnimationFrame(tick);
  }
  function start() {
    if (disposed || document.hidden || reduced.matches) return;
    if (progress >= 1) progress = 0;
    running = true; previous = performance.now();
    play.textContent = s.tr("Pause", "暂停"); play.setAttribute("aria-pressed", "true");
    refresh(); raf = requestAnimationFrame(tick);
  }
  function motion() { pause(); play.disabled = reduced.matches; hint.hidden = !reduced.matches; }
  s.on(control.input, "input", () => { pause(); progress = clampUnit(control.value()); refresh(); });
  s.on(document, "visibilitychange", () => { if (document.hidden) pause(); });
  s.on(reduced, "change", motion);
  s.cleanup(() => { pause(); disposed = true; });
  motion(); refresh();
  return { refresh, pause, seek(value: number) { pause(); progress = clampUnit(value); refresh(); } };
}

function mountContrast(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Find a readable color pair", zh: "找到容易阅读的颜色组合" },
    { en: "Change the text and background colors. The same pair is tested at two text sizes.", zh: "改变文字与背景颜色，对照同一组颜色在两种字号下的表现。" });
  const preview = el("div", "cl-contrast-preview");
  preview.append(el("h3", "", s.tr("Quest complete", "任务完成")), el("p", "", s.tr("Collect your reward and continue the journey.", "领取奖励，继续下一段旅程。")));
  s.stage.append(preview);
  const values = readouts(s, [
    { key: "ratio", label: { en: "Contrast ratio", zh: "对比度" } },
    { key: "text-luminance", label: { en: "Text luminance", zh: "文字相对亮度" } },
    { key: "background-luminance", label: { en: "Background luminance", zh: "背景相对亮度" } },
  ]);
  const checks = el("div", "cl-checks"), normal = el("p"), large = el("p");
  normal.dataset.check = "normal"; large.dataset.check = "large"; checks.append(normal, large); s.stage.append(checks);
  let foreground = "#888888", background = "#ffffff";
  const controls: { picker: HTMLInputElement; hex: HTMLInputElement; set: (value: string) => void }[] = [];
  function colorField(key: string, words: Words, value: string, update: (color: string) => void) {
    const field = el("div", "cl-field"), label = el("label", "", s.words(words)), group = el("div", "cl-color-field");
    const picker = el("input"), hex = el("input"), error = el("small", "cl-color-error");
    picker.type = "color"; picker.value = value; picker.id = "cl-" + (++sequence); picker.dataset.control = key;
    label.htmlFor = picker.id;
    error.id = picker.id + "-error"; error.hidden = true; hex.setAttribute("aria-describedby", error.id);
    hex.type = "text"; hex.value = value; hex.maxLength = 7; hex.spellcheck = false; hex.inputMode = "text";
    hex.dataset.control = key + "-hex";
    hex.setAttribute("aria-label", message("{label} hexadecimal value", { label: s.words(words) }, "{label}的十六进制值", locale));
    const validation = s.tr("Enter a six-digit hexadecimal color, such as #245b73.", "请输入六位十六进制颜色，例如 #245b73。");
    function set(color: string) { picker.value = color; hex.value = color; hex.setCustomValidity(""); hex.removeAttribute("aria-invalid"); error.hidden = true; error.textContent = ""; }
    s.on(picker, "input", () => { set(picker.value); update(picker.value); });
    s.on(hex, "input", () => {
      const color = normalizeHex(hex.value);
      hex.setCustomValidity(color ? "" : validation); hex.setAttribute("aria-invalid", color ? "false" : "true");
      error.textContent = color ? "" : validation; error.hidden = Boolean(color);
      if (color) { picker.value = color; update(color); }
    });
    group.append(picker, hex); field.append(label, group, error); s.controls.append(field);
    controls.push({ picker, hex, set });
  }
  function render() {
    preview.style.color = foreground; preview.style.backgroundColor = background;
    const ratio = contrastRatio(foreground, background);
    values.ratio.textContent = ratio.toFixed(3) + ":1";
    values["text-luminance"].textContent = relativeLuminance(foreground).toFixed(4);
    values["background-luminance"].textContent = relativeLuminance(background).toFixed(4);
    const pass = s.tr("Meets AA", "达到 AA"), fail = s.tr("Below AA", "低于 AA");
    normal.textContent = message("Normal text · 4.5:1 · {result}", { result: ratio >= 4.5 ? pass : fail }, "普通文字 · 4.5:1 · {result}", locale);
    large.textContent = message("Large text · 3:1 · {result}", { result: ratio >= 3 ? pass : fail }, "大号文字 · 3:1 · {result}", locale);
    normal.dataset.pass = String(ratio >= 4.5); large.dataset.pass = String(ratio >= 3);
  }
  colorField("text-color", { en: "Text color", zh: "文字颜色" }, foreground, value => { foreground = value; render(); });
  colorField("background-color", { en: "Background color", zh: "背景颜色" }, background, value => { background = value; render(); });
  const buttons = el("div", "cl-buttons"); s.controls.append(buttons);
  const preset = (text: string, bg: string) => { foreground = text; background = bg; controls[0].set(text); controls[1].set(bg); render(); };
  action(s, buttons, { en: "Low contrast", zh: "低对比度" }, () => preset("#b8b8b8", "#ffffff"));
  action(s, buttons, { en: "Large text only", zh: "仅适合大字" }, () => preset("#888888", "#ffffff"));
  action(s, buttons, { en: "High contrast", zh: "高对比度" }, () => preset("#19323d", "#f7faf7"));
  action(s, buttons, { en: "Swap colors", zh: "交换颜色" }, () => preset(background, foreground));
  note(s, { en: "WCAG 2.2 AA uses 4.5:1 for normal text and 3:1 for large text. Large means at least 18 pt (24 CSS px), or 14 pt bold (about 18.67 CSS px). Decisions use the unrounded ratio.", zh: "WCAG 2.2 AA 对普通文字要求 4.5:1，大字要求 3:1。大字指至少 18 pt（24 CSS px），或 14 pt 粗体（约 18.67 CSS px）。是否达标按未舍入的对比度判断。" });
  note(s, { en: "This opaque sRGB example tests text contrast only. Readable typography, keyboard access, labels and information that does not rely only on color still matter.", zh: "这个不透明 sRGB 示例只检查文字对比度。清晰的字体排版、键盘操作、标签和不只依赖颜色传达的信息仍然必不可少。" });
  source(s, "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html", { en: "Read the W3C contrast guidance", zh: "阅读 W3C 对比度说明" });
  render(); return s.dispose;
}

function mountEasing(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Feel how timing changes motion", zh: "感受时间分配如何改变运动" },
    { en: "Both markers travel the same distance in the same duration. Change the curve and compare position with instantaneous speed.", zh: "两个标记在相同时间内走过相同距离。切换曲线，对照位移与瞬时速度。" });
  const curves: { value: EasingKind; label: Words }[] = [
    { value: "in-quad", label: { en: "Quadratic ease-in", zh: "二次缓入" } },
    { value: "out-quad", label: { en: "Quadratic ease-out", zh: "二次缓出" } },
    { value: "smoothstep", label: { en: "Smoothstep ease-in-out", zh: "平滑步缓入缓出" } },
  ];
  const selected = select(s, "easing", { en: "Easing curve", zh: "缓动曲线" }, curves, "smoothstep");
  const duration = range(s, "duration", { en: "Duration", zh: "持续时间" }, 0.5, 4, 0.1, 2, " s");
  const lanes = el("div", "cl-lanes"), linear = runway(lanes, s.tr("Linear", "匀速"), "cl-b"), eased = runway(lanes, s.tr("Selected curve", "所选曲线"), "cl-a");
  s.stage.append(lanes);
  const chart = plot(s, s.stage, { en: "Easing position compared with linear motion", zh: "缓动位移与匀速运动的对照图" },
    { en: "Normalized time", zh: "归一化时间" }, { en: "Distance (%)", zh: "位移（%）" }, 1, 0, 100);
  legend(s, s.stage, [{ label: { en: "Selected curve", zh: "所选曲线" }, className: "cl-a" }, { label: { en: "Linear", zh: "匀速" }, className: "cl-b", dashed: true }]);
  const values = readouts(s, [
    { key: "position", label: { en: "Selected position", zh: "缓动位移" } },
    { key: "speed", label: { en: "Selected speed", zh: "缓动速度" } },
    { key: "linear-speed", label: { en: "Linear speed", zh: "匀速速度" } },
  ]);
  function paths() {
    chart.series("linear", [[0, 0], [1, 100]], "cl-b", true);
    chart.series("easing", Array.from({ length: 81 }, (_, i) => [i / 80, easingSample(selected.value as EasingKind, i / 80).position * 100] as Point), "cl-a");
  }
  paths();
  const time = timeline(s, duration.value, progress => {
    const sample = easingSample(selected.value as EasingKind, progress);
    linear.dot.style.left = progress * 100 + "%"; eased.dot.style.left = sample.position * 100 + "%";
    linear.value.value = (progress * 100).toFixed(1) + "%"; eased.value.value = (sample.position * 100).toFixed(1) + "%";
    values.position.textContent = (sample.position * 100).toFixed(1) + " / 100";
    values.speed.textContent = message("{value} units/s", { value: (sample.velocity * 100 / duration.value()).toFixed(1) }, "{value} 单位/秒", locale);
    values["linear-speed"].textContent = message("{value} units/s", { value: (100 / duration.value()).toFixed(1) }, "{value} 单位/秒", locale);
    chart.cursor(progress); chart.mark("linear", progress, progress * 100, "cl-b"); chart.mark("eased", progress, sample.position * 100);
  }, 0.35);
  s.on(selected, "change", () => { time.pause(); paths(); time.refresh(); });
  s.on(duration.input, "input", () => { time.pause(); time.refresh(); });
  note(s, { en: "These are polynomial examples: t², 1−(1−t)² and 3t²−2t³. Speed is the curve slope multiplied by distance / duration; they are not the CSS ease keywords.", zh: "这里使用多项式示例：t²、1−(1−t)² 和 3t²−2t³。速度等于曲线斜率乘以距离/持续时间；它们并非 CSS 的 ease 关键字曲线。" });
  source(s, "https://www.w3.org/TR/css-easing-1/", { en: "Read the W3C easing specification", zh: "阅读 W3C 缓动规范" });
  return s.dispose;
}


function mountDifficulty(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Shape a challenge and recovery rhythm", zh: "安排挑战与恢复的节奏" },
    { en: "Inspect a 20-level example. A rising baseline sets the challenge, and recurring recovery levels lower it temporarily.", zh: "观察一个 20 关的示例：上升的基线提供挑战，定期安排的恢复关暂时降低强度。" });
  const growth = range(s, "growth", { en: "Growth per level", zh: "每关增长量" }, 0, 1, 0.05, 0.35);
  const interval = range(s, "recovery-interval", { en: "Recovery interval (levels)", zh: "恢复间隔（关）" }, 2, 8, 1, 5);
  const recovery = range(s, "recovery-amount", { en: "Recovery reduction", zh: "恢复关降幅" }, 0, 0.8, 0.05, 0.5);
  const level = range(s, "level", { en: "Inspect level", zh: "查看关卡" }, 1, 20, 1, 10);
  const chart = plot(s, s.stage, { en: "Challenge and baseline over twenty levels", zh: "二十关的挑战值与基线" },
    { en: "Level", zh: "关卡" }, { en: "Illustrative challenge", zh: "示意挑战值" }, 20, 0, 10);
  legend(s, s.stage, [{ label: { en: "Actual example curve", zh: "示例挑战曲线" }, className: "cl-a" }, { label: { en: "Rising baseline", zh: "上升基线" }, className: "cl-b", dashed: true }, { label: { en: "Recovery level", zh: "恢复关" }, className: "cl-c" }]);
  const values = readouts(s, [
    { key: "level", label: { en: "Selected level", zh: "当前关卡" } },
    { key: "challenge", label: { en: "Challenge value", zh: "挑战值" } },
    { key: "baseline", label: { en: "Baseline value", zh: "基线值" } },
  ]);
  const status = el("p", "cl-status"); s.stage.append(status);
  function render() {
    const points = difficultyCurve(growth.value(), recovery.value(), interval.value());
    const inspected = points[level.value() - 1];
    const max = Math.max(4, Math.ceil(Math.max(...points.map(point => point.baseline)) * 1.12));
    chart.setRange(20, 0, max);
    chart.series("baseline", points.map(point => [point.level, point.baseline]), "cl-b", true);
    chart.series("challenge", points.map(point => [point.level, point.challenge]), "cl-a");
    for (const point of points) chart.mark("level-" + point.level, point.level, point.challenge, point.recovery ? "cl-c" : "cl-a");
    chart.cursor(inspected.level); chart.mark("selected", inspected.level, inspected.challenge, "cl-selected");
    values.level.textContent = String(inspected.level); values.challenge.textContent = inspected.challenge.toFixed(2); values.baseline.textContent = inspected.baseline.toFixed(2);
    recovery.output.value = Math.round(recovery.value() * 100) + "%";
    const kind = inspected.recovery ? s.tr("Recovery level", "恢复关") : s.tr("Challenge level", "挑战关");
    status.textContent = message("{kind} · recovery every {interval} levels · reduction {amount}%", { kind, interval: interval.value(), amount: Math.round(recovery.value() * 100) },
      "{kind} · 每 {interval} 关恢复一次 · 降幅 {amount}%", locale);
  }
  for (const field of [growth, interval, recovery, level]) s.on(field.input, "input", render);
  note(s, { en: "This is a fixed teaching model, not an automatic balancing algorithm. It does not predict player skill, frustration, learning or completion rates; those need playtesting.", zh: "这是固定的教学模型，不是自动平衡算法。它不会预测玩家技巧、挫败感、学习过程或通关率，这些仍需要试玩验证。" });
  note(s, { en: "Try setting recovery reduction to zero, then increase it. The baseline stays the same while the pacing changes.", zh: "试着先把恢复降幅设为零，再逐渐增大。基线保持不变，但体验节奏会改变。" });
  render(); return s.dispose;
}

function mountEconomy(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Balance a resource source and sink", zh: "平衡资源的产出与回收" },
    { en: "Receive resources, satisfy demand, and inspect the remaining inventory. Unaffordable demand is shown rather than creating negative stock.", zh: "先获得资源，再满足消耗需求，观察剩余库存。无法支付的需求会单独显示，库存不会变成负数。" });
  const sourceRate = range(s, "source", { en: "Source per turn", zh: "每回合产出" }, 0, 20, 1, 6);
  const sink = range(s, "sink", { en: "Planned sink per turn", zh: "每回合计划消耗" }, 0, 20, 1, 8);
  const initial = range(s, "initial-stock", { en: "Initial inventory", zh: "初始库存" }, 0, 100, 1, 30);
  const turn = range(s, "turn", { en: "Inspect turn", zh: "查看回合" }, 1, 24, 1, 18);
  const flow = el("div", "cl-resource-flow");
  const sourceCard = el("div"), stockCard = el("div"), sinkCard = el("div");
  const sourceValue = el("strong"), stockValue = el("strong"), sinkValue = el("strong");
  sourceCard.append(el("span", "", s.tr("Source", "产出")), sourceValue);
  stockCard.append(el("span", "", s.tr("Inventory", "库存")), stockValue);
  sinkCard.append(el("span", "", s.tr("Actual sink", "实际消耗")), sinkValue);
  flow.append(sourceCard, el("span", "cl-flow-arrow", "→"), stockCard, el("span", "cl-flow-arrow", "→"), sinkCard); s.stage.append(flow);
  const chart = plot(s, s.stage, { en: "Resource inventory across twenty-four turns", zh: "二十四回合内的资源库存趋势" },
    { en: "Turn", zh: "回合" }, { en: "Inventory", zh: "库存" }, 24, 0, 40);
  const values = readouts(s, [
    { key: "balance", label: { en: "Planned balance / turn", zh: "计划净收支/回合" } },
    { key: "earned", label: { en: "Total received", zh: "累计获得" } },
    { key: "spent", label: { en: "Total spent", zh: "累计消耗" } },
    { key: "unmet", label: { en: "Unmet demand this turn", zh: "本回合未满足需求" } },
  ]);
  const status = el("p", "cl-status"); s.stage.append(status);
  function render() {
    const points = resourceEconomy(sourceRate.value(), sink.value(), initial.value()), selected = points[turn.value()];
    chart.setRange(24, 0, Math.max(10, Math.ceil(Math.max(...points.map(point => point.stock)) * 1.12)));
    chart.series("inventory", points.map(point => [point.turn, point.stock]), "cl-a");
    chart.cursor(selected.turn); chart.mark("stock", selected.turn, selected.stock);
    sourceValue.textContent = "+" + sourceRate.value(); stockValue.textContent = number(selected.stock); sinkValue.textContent = "−" + number(selected.spent);
    const balance = sourceRate.value() - sink.value();
    values.balance.textContent = (balance > 0 ? "+" : "") + balance;
    values.earned.textContent = number(selected.totalEarned); values.spent.textContent = number(selected.totalSpent); values.unmet.textContent = number(selected.unmet);
    status.textContent = selected.unmet > 0
      ? message("Turn {turn}: only {spent} of {demand} requested units can be spent.", { turn: selected.turn, spent: selected.spent, demand: sink.value() }, "第 {turn} 回合：计划消耗 {demand}，实际只能支付 {spent}。", locale)
      : message("Turn {turn}: demand is fully paid; {stock} units remain.", { turn: selected.turn, stock: selected.stock }, "第 {turn} 回合：消耗已全部支付，剩余 {stock}。", locale);
    status.dataset.warning = String(selected.unmet > 0);
  }
  for (const field of [sourceRate, sink, initial, turn]) s.on(field.input, "input", render);
  note(s, { en: "Fixed rates over 24 turns, with income applied before spending each turn. No trading, price changes, capacity limit, interest or debt is modeled.", zh: "本例在 24 回合内保持固定参数，每回合先收入后支出。没有模拟交易、价格变化、容量上限、利息或借贷。" });
  note(s, { en: "Try making planned spending larger than income. Initial inventory delays depletion but does not remove the recurring deficit.", zh: "试着把计划消耗调得高于产出。初始库存只能推迟耗尽时间，不能消除持续的收支缺口。" });
  render(); return s.dispose;
}


function mountAttack(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Read an attack before it lands", zh: "在攻击命中前读懂预警" },
    { en: "Tune preparation, the active hit window and recovery separately. Scrub the timeline to see which phase can deal damage.", zh: "分别调整预备、生效判定与收招时间。拖动时间轴，查看哪个阶段可以造成伤害。" });
  const windup = range(s, "windup", { en: "Preparation time", zh: "预备时间" }, 0.1, 2, 0.05, 0.8, " s");
  const active = range(s, "active", { en: "Active hit time", zh: "生效时间" }, 0.05, 1, 0.05, 0.2, " s");
  const recovery = range(s, "recovery", { en: "Recovery time", zh: "收招时间" }, 0.1, 2, 0.05, 0.6, " s");
  const phaseNames = {
    windup: { en: "Preparation", zh: "预备" },
    active: { en: "Active hit", zh: "生效判定" },
    recovery: { en: "Recovery", zh: "收招" },
    complete: { en: "Complete", zh: "完成" },
  };
  const descriptions = {
    windup: { en: "Warning visible · no damage yet", zh: "预警可见 · 尚未造成伤害" },
    active: { en: "Hit window open · danger area active", zh: "判定窗口开启 · 危险区域生效" },
    recovery: { en: "Hit window closed · attacker recovering", zh: "判定窗口关闭 · 攻击者正在收招" },
    complete: { en: "Attack finished · replay or inspect another moment", zh: "攻击结束 · 可重播或查看其他时刻" },
  };
  const arena = svg("svg", { viewBox: "0 0 480 188", role: "img", class: "cl-attack-arena" });
  const ground = svg("line", { x1: 35, x2: 445, y1: 137, y2: 137, class: "cl-ground" });
  const danger = svg("ellipse", { cx: 340, cy: 103, rx: 66, ry: 39, class: "cl-danger" });
  const beam = svg("path", { d: "M122 94 L281 79 L281 127 L122 112 Z", class: "cl-attack-beam" });
  const attacker = svg("circle", { cx: 108, cy: 108, r: 25, class: "cl-attacker" });
  const target = svg("rect", { x: 324, y: 84, width: 32, height: 48, rx: 9, class: "cl-target" });
  const attackerLabel = svg("text", { x: 108, y: 170, "text-anchor": "middle", class: "cl-svg-label" });
  const targetLabel = svg("text", { x: 340, y: 170, "text-anchor": "middle", class: "cl-svg-label" });
  attackerLabel.textContent = s.tr("Attacker", "攻击者"); targetLabel.textContent = s.tr("Target", "目标");
  arena.append(ground, danger, beam, attacker, target, attackerLabel, targetLabel); s.stage.append(arena);
  const phaseBar = el("div", "cl-phase-bar"), parts = [el("span", "cl-windup"), el("span", "cl-active"), el("span", "cl-recovery")];
  const marker = el("i", "cl-phase-marker"); marker.setAttribute("aria-hidden", "true");
  phaseBar.setAttribute("aria-hidden", "true"); phaseBar.append(...parts, marker); s.stage.append(phaseBar);
  const phases = el("ol", "cl-phase-list");
  const durationOutputs = [el("output"), el("output"), el("output")];
  (["windup", "active", "recovery"] as const).forEach((key, index) => {
    const item = el("li", "cl-" + key); item.dataset.phase = key;
    item.append(el("span", "", s.words(phaseNames[key])), durationOutputs[index]); phases.append(item);
  });
  s.stage.append(phases);
  const values = readouts(s, [
    { key: "phase", label: { en: "Current phase", zh: "当前阶段" } },
    { key: "elapsed", label: { en: "Elapsed time", zh: "已过时间" } },
    { key: "duration", label: { en: "Total duration", zh: "总时长" } },
  ]);
  const status = el("p", "cl-status"); s.stage.append(status);
  const total = () => windup.value() + active.value() + recovery.value();
  const time = timeline(s, total, progress => {
    const state = attackPhase(progress, windup.value(), active.value(), recovery.value());
    arena.dataset.phase = state.phase;
    arena.setAttribute("aria-label", message("Attack phase: {phase}", { phase: s.words(phaseNames[state.phase]) }, "攻击阶段：{phase}", locale));
    attacker.setAttribute("cx", state.phase === "active" ? "130" : state.phase === "windup" ? "100" : "108");
    state.durations.forEach((duration, index) => {
      parts[index].style.width = duration / state.total * 100 + "%";
      durationOutputs[index].value = duration.toFixed(2) + " s";
      phases.children[index].classList.toggle("is-current", ["windup", "active", "recovery"][index] === state.phase);
    });
    marker.style.left = progress * 100 + "%";
    values.phase.textContent = s.words(phaseNames[state.phase]); values.elapsed.textContent = state.time.toFixed(2) + " s"; values.duration.textContent = state.total.toFixed(2) + " s";
    status.textContent = s.words(descriptions[state.phase]); status.dataset.phase = state.phase;
  }, 0.25);
  for (const field of [windup, active, recovery]) s.on(field.input, "input", () => { time.pause(); time.refresh(); });
  note(s, { en: "A longer warning gives more preparation time, but fairness also depends on readability, player movement, latency and context. This timeline does not simulate hit detection or reaction ability.", zh: "更长的预警提供更多准备时间，但公平性也取决于辨识度、玩家移动能力、延迟和情境。这条时间轴没有模拟实际碰撞判定或反应能力。" });
  return s.dispose;
}

function mountStateMachine(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Move between three explicit states", zh: "在三个明确状态之间切换" },
    { en: "Move the target or hide it. Exactly one guard state is active, selected by the visible conditions below.", zh: "改变目标距离或隐藏目标。守卫始终只有一个活动状态，并根据下面的明确条件切换。" });
  const distance = range(s, "distance", { en: "Target distance", zh: "目标距离" }, 0, 20, 0.1, 8, " m");
  const visibleLabel = el("label", "cl-checkbox"), visible = el("input");
  visible.type = "checkbox"; visible.checked = true; visible.dataset.control = "visible";
  visibleLabel.append(visible, el("span", "", s.tr("Target is visible", "目标可见"))); s.controls.append(visibleLabel);
  const labels: Record<GuardState, Words> = {
    patrol: { en: "Patrol", zh: "巡逻" }, chase: { en: "Chase", zh: "追逐" }, attack: { en: "Attack", zh: "攻击" },
  };
  const rules: Record<GuardState, Words> = {
    patrol: { en: "Target hidden, or distance > 12 m", zh: "目标不可见，或距离 > 12 m" },
    chase: { en: "Visible target, 3 m < distance ≤ 12 m", zh: "目标可见，3 m < 距离 ≤ 12 m" },
    attack: { en: "Visible target, distance ≤ 3 m", zh: "目标可见，距离 ≤ 3 m" },
  };
  const diagram = el("ol", "cl-state-list"), stateNodes = {} as Record<GuardState, HTMLLIElement>;
  for (const key of ["patrol", "chase", "attack"] as const) {
    const item = el("li"); item.dataset.state = key;
    item.append(el("strong", "", s.words(labels[key])), el("span", "", s.words(rules[key])));
    diagram.append(item); stateNodes[key] = item;
  }
  s.stage.append(diagram);
  const arena = svg("svg", { viewBox: "0 0 480 135", role: "img", "aria-label": s.tr("Target distance relative to attack and detection ranges", "目标距离与攻击、侦测范围的关系") });
  arena.append(svg("rect", { x: 40, y: 55, width: 60, height: 32, class: "cl-zone-attack" }),
    svg("rect", { x: 100, y: 55, width: 180, height: 32, class: "cl-zone-chase" }),
    svg("rect", { x: 280, y: 55, width: 160, height: 32, class: "cl-zone-patrol" }),
    svg("circle", { cx: 40, cy: 71, r: 11, class: "cl-guard" }));
  const target = svg("circle", { cx: 200, cy: 71, r: 10, class: "cl-guard-target" }); arena.append(target);
  for (const [value, px] of [[0, 40], [3, 100], [12, 280], [20, 440]]) {
    const text = svg("text", { x: px, y: 111, "text-anchor": "middle", class: "cl-svg-label" }); text.textContent = value + " m"; arena.append(text);
  }
  const markerLabel = svg("text", { x: 200, y: 36, "text-anchor": "middle", class: "cl-svg-label" }); arena.append(markerLabel);
  s.stage.append(arena);
  const values = readouts(s, [
    { key: "state", label: { en: "Active state", zh: "活动状态" } },
    { key: "distance", label: { en: "Distance", zh: "距离" } },
    { key: "visibility", label: { en: "Visibility", zh: "可见性" } },
  ]);
  const condition = el("p", "cl-status"), transition = el("p", "cl-transition");
  transition.setAttribute("aria-live", "polite"); s.stage.append(condition, transition);
  let previous: GuardState = "patrol";
  function render() {
    const state = guardState(distance.value(), visible.checked);
    for (const key of ["patrol", "chase", "attack"] as const) {
      stateNodes[key].classList.toggle("is-current", state === key);
      stateNodes[key].setAttribute("aria-current", state === key ? "true" : "false");
    }
    const px = 40 + distance.value() * 20;
    target.setAttribute("cx", String(px)); target.style.opacity = visible.checked ? "1" : "0.22";
    markerLabel.setAttribute("x", String(Math.max(65, Math.min(415, px))));
    markerLabel.textContent = visible.checked ? s.tr("Visible target", "可见目标") : s.tr("Hidden target", "隐藏目标");
    values.state.textContent = s.words(labels[state]); values.distance.textContent = distance.value().toFixed(1) + " m";
    values.visibility.textContent = visible.checked ? s.tr("Visible", "可见") : s.tr("Hidden", "不可见");
    condition.textContent = message("Condition: {condition}", { condition: s.words(rules[state]) }, "当前条件：{condition}", locale);
    if (previous !== state || !transition.textContent) {
      transition.textContent = previous === state
        ? message("State remains {state}.", { state: s.words(labels[state]) }, "状态保持为{state}。", locale)
        : message("Last transition: {from} → {to}", { from: s.words(labels[previous]), to: s.words(labels[state]) }, "最近一次切换：{from} → {to}", locale);
    }
    previous = state; s.stage.dataset.state = state;
  }
  s.on(distance.input, "input", render); s.on(visible, "change", render);
  note(s, { en: "This deterministic example checks visibility first, then distance. It has no pathfinding, cooldown, memory or hysteresis; real characters often need those extra rules.", zh: "这个确定性示例先检查可见性，再检查距离。它没有寻路、冷却、记忆或滞回机制；实际角色通常还需要这些额外规则。" });
  render(); return s.dispose;
}


function mountSpring(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Compare springs with the same starting point", zh: "比较从同一初始条件出发的弹簧" },
    { en: "Compare your damping ratio with underdamped, critical and overdamped references. Every curve starts at displacement 1 with zero velocity.", zh: "把自选阻尼比与欠阻尼、临界阻尼、过阻尼对照。所有曲线都从位移 1、速度 0 开始。" });
  const damping = range(s, "damping-ratio", { en: "Damping ratio ζ", zh: "阻尼比 ζ" }, 0, 3, 0.05, 0.45);
  const frequency = range(s, "frequency", { en: "Natural frequency", zh: "固有频率" }, 0.5, 2.5, 0.1, 1, " Hz");
  const definitions = [
    { key: "selected", label: { en: "Selected damping", zh: "自选阻尼" }, className: "cl-a", ratio: () => damping.value() },
    { key: "under", label: { en: "Underdamped (ζ = 0.25)", zh: "欠阻尼（ζ = 0.25）" }, className: "cl-b", ratio: () => 0.25 },
    { key: "critical", label: { en: "Critical (ζ = 1)", zh: "临界阻尼（ζ = 1）" }, className: "cl-c", ratio: () => 1 },
    { key: "over", label: { en: "Overdamped (ζ = 2)", zh: "过阻尼（ζ = 2）" }, className: "cl-d", ratio: () => 2 },
  ];
  const lanes = el("div", "cl-lanes cl-spring-lanes");
  const runners = definitions.map(definition => runway(lanes, s.words(definition.label), definition.className, true));
  s.stage.append(lanes);
  const chart = plot(s, s.stage, { en: "Four damped spring displacements over time", zh: "四组阻尼弹簧的位移随时间变化" },
    { en: "Time (s)", zh: "时间（秒）" }, { en: "Displacement", zh: "位移" }, 4, -1, 1);
  const values = readouts(s, [
    { key: "regime", label: { en: "Selected damping regime", zh: "自选阻尼类型" } },
    { key: "displacement", label: { en: "Selected displacement", zh: "自选曲线位移" } },
    { key: "velocity", label: { en: "Selected velocity", zh: "自选曲线速度" } },
  ]);
  function paths() {
    for (const definition of definitions) chart.series(definition.key,
      Array.from({ length: 181 }, (_, i) => [i / 45, springSample(i / 45, definition.ratio(), frequency.value()).displacement] as Point),
      definition.className, definition.key !== "selected");
  }
  paths();
  const time = timeline(s, () => 4, progress => {
    const seconds = progress * 4, selected = springSample(seconds, damping.value(), frequency.value());
    definitions.forEach((definition, index) => {
      const sample = springSample(seconds, definition.ratio(), frequency.value());
      runners[index].dot.style.left = (50 + sample.displacement * 43) + "%";
      runners[index].value.value = sample.displacement.toFixed(3);
      chart.mark(definition.key, seconds, sample.displacement, definition.className);
    });
    chart.cursor(seconds);
    values.regime.textContent = damping.value() === 0 ? s.tr("Undamped", "无阻尼")
      : damping.value() < 1 ? s.tr("Underdamped", "欠阻尼")
      : damping.value() === 1 ? s.tr("Critical", "临界阻尼") : s.tr("Overdamped", "过阻尼");
    values.displacement.textContent = selected.displacement.toFixed(3);
    values.velocity.textContent = message("{value} units/s", { value: selected.velocity.toFixed(3) }, "{value} 单位/秒", locale);
  }, 0.18);
  for (const field of [damping, frequency]) s.on(field.input, "input", () => { time.pause(); paths(); time.refresh(); });
  const equation = el("p", "cl-equation"); equation.append(el("code", "", "x″ + 2ζω₀x′ + ω₀²x = 0   ·   ω₀ = 2πf")); s.root.append(equation);
  note(s, { en: "All curves share the same natural frequency and equilibrium x = 0. For unit mass, stiffness is k = (2πf)². These are analytic solutions of a linear spring, not a collision or joint solver.", zh: "所有曲线使用相同固有频率，平衡位置都是 x = 0。单位质量下刚度 k = (2πf)²。这里使用线性弹簧的解析解，不是碰撞或关节求解器。" });
  note(s, { en: "ζ = 0 has no damping. With these initial conditions, ζ < 1 can overshoot, ζ = 1 returns without overshooting, and ζ > 1 returns more slowly without overshooting.", zh: "ζ = 0 时没有阻尼。在这些初始条件下，ζ < 1 会越过平衡点；ζ = 1 不越过平衡点；ζ > 1 同样不越过平衡点，但回位更慢。" });
  source(s, "https://www.physics.hmc.edu/~saeta/courses/p111/uploads/Y2013/lec131023-DSHO.pdf", { en: "Read the damped oscillator derivation", zh: "阅读阻尼振子推导" });
  return s.dispose;
}

function mountFrameBudget(host: HTMLElement, slug: string, locale: Locale) {
  const s = scope(host, slug, locale,
    { en: "Find which stage uses the frame budget", zh: "找出哪个环节占满帧预算" },
    { en: "Change CPU and GPU work times and the target frame rate. Compare each stage with the time available for one frame.", zh: "调整 CPU、GPU 工作耗时和目标帧率，对照每个环节是否装得进一帧的时间。" });
  const cpu = range(s, "cpu-time", { en: "CPU work per frame", zh: "每帧 CPU 工作耗时" }, 1, 40, 0.5, 8, " ms");
  const gpu = range(s, "gpu-time", { en: "GPU work per frame", zh: "每帧 GPU 工作耗时" }, 1, 40, 0.5, 20, " ms");
  const target = select(s, "target-fps", { en: "Target frame rate", zh: "目标帧率" },
    [30, 60, 90, 120, 144].map(value => ({ value: String(value), label: { en: value + " FPS", zh: value + " FPS" } })), "60");
  const budgetLabel = el("p", "cl-budget-label"); s.stage.append(budgetLabel);
  const pipeline = el("div", "cl-pipeline");
  function row(label: string, className: string) {
    const group = el("div", "cl-budget-row"), heading = el("div", "cl-runway-label"), output = el("output", "cl-value");
    heading.append(el("span", "", label), output);
    const track = el("div", "cl-budget-track"), bar = el("div", "cl-budget-bar " + className), marker = el("i", "cl-budget-marker");
    track.setAttribute("aria-hidden", "true"); track.append(bar, marker); group.append(heading, track); pipeline.append(group);
    return { bar, marker, output };
  }
  const cpuRow = row(s.tr("CPU · frame n + 1", "CPU · 第 n + 1 帧"), "cl-b");
  const gpuRow = row(s.tr("GPU · frame n", "GPU · 第 n 帧"), "cl-a");
  const scale = el("div", "cl-budget-scale"), scaleEnd = el("span"); scale.append(el("span", "", "0 ms"), scaleEnd);
  pipeline.append(scale); s.stage.append(pipeline);
  const values = readouts(s, [
    { key: "budget", label: { en: "Budget per frame", zh: "每帧预算" } },
    { key: "fps", label: { en: "Ideal capped throughput", zh: "理想限帧吞吐量" } },
    { key: "limiting", label: { en: "What sets the pace", zh: "决定节奏的环节" } },
    { key: "headroom", label: { en: "Budget minus longest stage", zh: "预算减去最慢环节" } },
  ]);
  const status = el("p", "cl-status"); s.stage.append(status);
  function render() {
    const model = frameBudget(cpu.value(), gpu.value(), Number(target.value));
    const maximum = Math.max(20, model.budget, model.cpu, model.gpu) * 1.12;
    budgetLabel.textContent = message("Target {fps} FPS · budget marker at {budget} ms", { fps: target.value, budget: model.budget.toFixed(2) }, "目标 {fps} FPS · 预算线位于 {budget} ms", locale);
    [[cpuRow, model.cpu], [gpuRow, model.gpu]].forEach(([rowValue, milliseconds]) => {
      const item = rowValue as typeof cpuRow, value = milliseconds as number;
      item.bar.style.width = value / maximum * 100 + "%"; item.marker.style.left = model.budget / maximum * 100 + "%"; item.output.value = value.toFixed(1) + " ms";
    });
    scaleEnd.textContent = maximum.toFixed(1) + " ms";
    values.budget.textContent = model.budget.toFixed(2) + " ms"; values.fps.textContent = model.fps.toFixed(1) + " FPS";
    values.limiting.textContent = model.withinBudget ? s.tr("Target cap", "目标帧率上限")
      : model.limiting === "balanced" ? s.tr("CPU and GPU", "CPU 与 GPU") : model.limiting.toUpperCase();
    values.headroom.textContent = (model.headroom >= 0 ? "+" : "") + model.headroom.toFixed(2) + " ms";
    values.headroom.dataset.warning = String(model.headroom < 0);
    status.textContent = model.withinBudget
      ? s.tr("Both work stages fit the budget. In this idealized model, the target cap sets the pace.", "两个工作环节都在预算内。在这个理想模型中，目标帧率上限决定输出节奏。")
      : message("The longest stage exceeds the frame budget by {time} ms.", { time: (-model.headroom).toFixed(2) }, "最慢环节超出帧预算 {time} ms。", locale);
    status.dataset.warning = String(!model.withinBudget);
  }
  s.on(cpu.input, "input", render); s.on(gpu.input, "input", render); s.on(target, "change", render);
  const equation = el("p", "cl-equation"); equation.append(el("code", "", "budget = 1000 / targetFPS   ·   FPS ≈ min(targetFPS, 1000 / max(CPU, GPU))")); s.root.append(equation);
  note(s, { en: "The rows show a filled pipeline: the CPU prepares a later frame while the GPU renders an earlier one. Their work times overlap, so this steady-state estimate uses the larger time, not their sum.", zh: "两行表示流水线已填满：CPU 准备后续帧，GPU 渲染前一帧。两者的工作时间可以重叠，因此这个稳态估算取较大值，而不是相加。" });
  note(s, { en: "This simplified throughput model omits stalls, synchronization, frame pacing and VSync behavior. It does not measure input latency; verify a real game with profiling on its target device.", zh: "这个简化吞吐量模型未模拟阻塞、同步、帧节奏或垂直同步行为。它不代表输入延迟；真实游戏需要在目标设备上进行性能分析。" });
  source(s, "https://unity.com/how-to/best-practices-for-profiling-game-performance", { en: "Read Unity's frame profiling guidance", zh: "阅读 Unity 帧性能分析说明" });
  render(); return s.dispose;
}

const laboratories: Record<string, (host: HTMLElement, slug: string, locale: Locale) => () => void> = {
  "color-contrast": mountContrast,
  "easing-functions": mountEasing,
  "difficulty-curve": mountDifficulty,
  "resource-sources-sinks": mountEconomy,
  "attack-telegraph": mountAttack,
  "finite-state-machine": mountStateMachine,
  "spring-damping": mountSpring,
  "frame-budget": mountFrameBudget,
};
/** Mount one isolated laboratory. Dispose removes its listeners, RAF and owned DOM.
 * Mounting again on the same host disposes the previous laboratory first.
 */
export function mountConceptLab(host: HTMLElement, slug: string, locale: Locale): () => void {
  mounted.get(host)?.();
  const mount = laboratories[slug];
  if (!mount) return () => {};
  const release = mount(host, slug, locale);
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true; release();
    if (mounted.get(host) === dispose) mounted.delete(host);
  };
  mounted.set(host, dispose);
  return dispose;
}
