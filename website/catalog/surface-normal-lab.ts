import { translate, type Locale } from "../language";
import "./surface-normal-lab.css";

type Vector = [number, number, number];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const samples: Vector[] = Array.from({ length: 78 }, (_, i) => {
  const y = 1 - (i + .5) * 2 / 78;
  const r = Math.sqrt(1 - y * y);
  return [r * Math.cos(i * goldenAngle), y, r * Math.sin(i * goldenAngle)];
});
const axes: Vector[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

function viewBasis(yaw: number, pitch: number): [Vector, Vector, Vector] {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [[c, 0, -s], [-sp * s, cp, -sp * c], [cp * s, sp, cp * c]];
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number,
    color: string, lineWidth: number, head: number) {
  const length = Math.hypot(dx, dy);
  ctx.fillStyle = ctx.strokeStyle = color;
  if (length < 2) {
    ctx.beginPath();
    ctx.arc(x, y, lineWidth, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const ux = dx / length, uy = dy / length;
  const depth = Math.min(length * .55, head), halfWidth = depth * .48;
  const hx = x + dx - ux * depth, hy = y + dy - uy * depth;
  ctx.lineWidth = lineWidth;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hx + ux, hy + uy); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(hx - uy * halfWidth, hy + ux * halfWidth);
  ctx.lineTo(hx + uy * halfWidth, hy - ux * halfWidth);
  ctx.closePath(); ctx.fill();
}

export function mountSurfaceNormal(host: HTMLElement, lang: Locale): () => void {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const label = t("Surface normals", "表面法线");
  const keys = t("Arrow keys to orbit · Enter to sample the center · Home to reset", "方向键旋转 · Enter 在画面中央取样 · Home 复位");
  host.classList.add("surface-normal");
  host.innerHTML = `<div class="sn-toolbar"><h2>${t("Inspect the sphere", "观察球面法线")}</h2>
    <div class="sn-modes" role="group" aria-label="${t("Display mode", "显示模式")}">
      <button type="button" data-sn-mode="arrows" aria-pressed="true">${t("Normal arrows", "法线箭头")}</button>
      <button type="button" data-sn-mode="rgb" aria-pressed="false">${t("Direction RGB", "方向 RGB")}</button>
    </div></div>
    <div class="sn-stage"><canvas tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Enter Home" aria-label="${label} · ${keys}"></canvas>
      <span class="sn-key-help" aria-hidden="true">${keys}</span>
      <div class="sn-stage-tools"><label class="sn-overlay" hidden><input type="checkbox">${t("Overlay arrows", "叠加箭头")}</label>
      <button class="sn-reset" type="button" title="${t("Reset view", "复位视角")}" aria-label="${t("Reset view", "复位视角")}">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 .9 6M4 4v6h6"/></svg></button></div></div>
    <div class="sn-probe" aria-label="${t("Surface sample", "球面取样")}"><i aria-hidden="true"></i><output></output><output></output><span class="sn-behind" role="status"></span></div>
    <p class="sn-caption">${t("Drag to orbit. Click the sphere to sample a point.", "拖动旋转视角，点按球面取样。")}
    <span>${t("World axes", "世界坐标轴")} <b>X → R</b> · <b>Y → G</b> · <b>Z → B</b> <span class="sn-equation">RGB = (N × 0.5 + 0.5) × 255</span></span></p>`;
  const canvas = host.querySelector("canvas")!;
  const ctx = canvas.getContext("2d");
  const surface = document.createElement("canvas");
  const painter = surface.getContext("2d");
  if (!ctx || !painter) {
    host.textContent = t("On a unit sphere each outward normal points from the center to the surface. At +Z, N = (0, 0, 1) maps to RGB (128, 128, 255).",
      "单位球上的外法线从球心指向表面。+Z 方向的 N = (0, 0, 1)，对应 RGB (128, 128, 255)。");
    return () => {};
  }
  const buttons = host.querySelectorAll<HTMLButtonElement>("[data-sn-mode]");
  const overlay = host.querySelector<HTMLLabelElement>(".sn-overlay")!;
  const checkbox = overlay.querySelector("input")!;
  const output = host.querySelectorAll("output");
  const swatch = host.querySelector<HTMLElement>(".sn-probe i")!;
  const initialYaw = .48, initialPitch = .24;
  let yaw = initialYaw, pitch = initialPitch;
  const defaultNormal = worldPointAt(-.32, .18);
  let normal = defaultNormal;
  const behind = host.querySelector<HTMLElement>(".sn-behind")!;
  const behindLabel = t("Sample on far side", "取样点在背面");
  let rgb = false, frame = 0, disposed = false, radius = 0;
  let pixels: ImageData, depth = new Float32Array(0), rim = new Float64Array(0);
  let shadedYaw = NaN, shadedPitch = NaN, shadedRgb = false;
  const events = new AbortController();
  const listen = { signal: events.signal };

  function worldPointAt(x: number, y: number): Vector {
    const [right, up, toward] = viewBasis(yaw, pitch);
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const point: Vector = [0, 0, 0];
    for (let i = 0; i < 3; i++) point[i] = x * right[i] + y * up[i] + z * toward[i];
    return point;
  }
  function sample(point: Vector) {
    normal = point;
    const bytes = point.map(v => Math.round((v + 1) * 127.5));
    output[0].textContent = "N  (" + point.map(v => (Math.abs(v) < .005 ? 0 : v).toFixed(2)).join(", ") + ")";
    output[1].textContent = "RGB  (" + bytes.join(", ") + ")";
    swatch.style.backgroundColor = "rgb(" + bytes.join(",") + ")";
    schedule();
  }

  function sphere(side: number, right: Vector, up: Vector, toward: Vector) {
    // Probing a point and toggling arrows only change the overlay.
    if (pixels && side === surface.width && shadedYaw === yaw && shadedPitch === pitch && shadedRgb === rgb) return;
    if (side !== surface.width || !pixels) {
      surface.width = surface.height = side;
      pixels = painter!.createImageData(side, side);
      depth = new Float32Array(side * side);
      rim = new Float64Array(side * side);
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        const u = (x + .5) * 2 / side - 1, v = 1 - (y + .5) * 2 / side;
        const d = 1 - u * u - v * v;
        const k = y * side + x;
        if (d < 0) continue;
        depth[k] = Math.sqrt(d);
        rim[k] = (1 - depth[k]) ** 3;
        pixels.data[k * 4 + 3] = 255;
      }
    }
    const data = pixels.data;
    const lightDirection: Vector = [-.43, .77, .47];
    const lightX = dot(right, lightDirection), lightY = dot(up, lightDirection), lightZ = dot(toward, lightDirection);
    for (let y = 0; y < side; y++) {
      const v = 1 - (y + .5) * 2 / side;
      for (let x = 0; x < side; x++) {
        const k = y * side + x, w = depth[k];
        if (!data[k * 4 + 3]) continue;
        const u = (x + .5) * 2 / side - 1;
        const i = k * 4;
        if (rgb) {
          // Inverse orthographic projection. On a unit sphere the position is its outward normal.
          const nx = u * right[0] + v * up[0] + w * toward[0];
          const ny = v * up[1] + w * toward[1];
          const nz = u * right[2] + v * up[2] + w * toward[2];
          data[i] = (nx + 1) * 127.5;
          data[i + 1] = (ny + 1) * 127.5;
          data[i + 2] = (nz + 1) * 127.5;
        } else {
          const light = Math.max(0, u * lightX + v * lightY + w * lightZ);
          data[i] = 29 + 86 * light + 22 * rim[k];
          data[i + 1] = 43 + 101 * light + 36 * rim[k];
          data[i + 2] = 60 + 103 * light + 53 * rim[k];
        }
      }
    }
    painter!.putImageData(pixels, 0, 0);
    shadedYaw = yaw; shadedPitch = pitch; shadedRgb = rgb;
  }

  function draw() {
    frame = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || disposed) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const c = ctx!;
    c.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    c.clearRect(0, 0, w, h);
    const cx = w * .5, cy = h * .51;
    radius = Math.min(w * .35, h * .37);
    const [r, u, f] = viewBasis(yaw, pitch);
    sphere(Math.max(4, Math.min(440, Math.ceil(radius * 2 * dpr))), r, u, f);
    c.drawImage(surface, cx - radius, cy - radius, radius * 2, radius * 2);
    c.lineCap = "round";
    if (!rgb || checkbox.checked) {
      for (const n of samples) {
        if (dot(n, f) <= .015) continue;
        const x = radius * dot(n, r), y = -radius * dot(n, u);
        const width = Math.max(1.45, radius / 78);
        const color = rgb ? "#101923" : "#92f4ce";
        // A light edge keeps arrowheads legible where they cross the dark silhouette.
        if (rgb) arrow(c, cx + x, cy + y, x * .231, y * .231, "#dcf0f1", width + 1.5, 8);
        arrow(c, cx + x, cy + y, x * .225, y * .225, color, width, 6);
      }
    }
    const visible = dot(normal, f) >= 0;
    if (visible) {
      const sx = cx + radius * dot(normal, r), sy = cy - radius * dot(normal, u);
      c.beginPath(); c.arc(sx, sy, 4, 0, Math.PI * 2);
      c.strokeStyle = "#0c1720"; c.lineWidth = 4; c.stroke();
      c.strokeStyle = "#fff"; c.lineWidth = 1.7; c.stroke();
    }
    const note = visible ? "" : behindLabel;
    if (behind.textContent !== note) behind.textContent = note;
    // The axis triad follows the same camera as the surface.
    const ax = w < 390 ? 35 : 48, ay = h - 36;
    c.font = "600 11px system-ui"; c.textAlign = "center"; c.textBaseline = "middle";
    axes.forEach((axis, i) => {
      const x = dot(axis, r), y = -dot(axis, u);
      const color = ["#ff9489", "#8cdeb1", "#93bfff"][i];
      arrow(c, ax, ay, x * 19, y * 19, color, 1.6, 4.5);
      c.fillStyle = color;
      c.fillText(["+X", "+Y", "+Z"][i], ax + x * 30, ay + y * 30);
    });
  }
  function schedule() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }
  function reset() {
    yaw = initialYaw; pitch = initialPitch;
    sample(defaultNormal);
  }
  function rotate(x: number, y: number) {
    yaw -= x;
    pitch = Math.max(-1.48, Math.min(1.48, pitch + y));
    schedule();
  }
  buttons.forEach(button => button.addEventListener("click", () => {
    rgb = button.dataset.snMode === "rgb";
    buttons.forEach(other => other.setAttribute("aria-pressed", String(button === other)));
    overlay.hidden = !rgb;
    schedule();
  }, listen));
  checkbox.addEventListener("change", schedule, listen);
  host.querySelector(".sn-reset")!.addEventListener("click", reset, listen);
  canvas.addEventListener("keydown", e => {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-.13, 0], ArrowRight: [.13, 0], ArrowUp: [0, -.13], ArrowDown: [0, .13] };
    if (e.key === "Home") reset();
    else if (e.key === "Enter") sample(worldPointAt(0, 0));
    else if (steps[e.key]) rotate(...steps[e.key]);
    else return;
    e.preventDefault();
  }, listen);
  let pointer: { id: number; x: number; y: number; startX: number; startY: number; dragged: boolean } | undefined;
  canvas.addEventListener("pointerdown", e => {
    if (pointer || e.button !== 0 || !e.isPrimary) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, dragged: false };
    canvas.setPointerCapture(e.pointerId);
  }, listen);
  canvas.addEventListener("pointermove", e => {
    if (!pointer || pointer.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY) > 3) pointer.dragged = true;
    if (pointer.dragged) {
      const speed = 1.5 / Math.max(50, radius);
      rotate((e.clientX - pointer.x) * speed, (e.clientY - pointer.y) * speed);
      pointer.x = e.clientX; pointer.y = e.clientY;
    }
  }, listen);
  canvas.addEventListener("pointerup", e => {
    if (!pointer || pointer.id !== e.pointerId) return;
    if (!pointer.dragged && radius > 0) {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left - canvas.clientWidth * .5) / radius;
      const y = (rect.top + canvas.clientHeight * .51 - e.clientY) / radius;
      if (x * x + y * y <= 1) sample(worldPointAt(x, y));
    }
    pointer = undefined;
  }, listen);
  const cancel = (e: PointerEvent) => { if (pointer?.id === e.pointerId) pointer = undefined; };
  canvas.addEventListener("lostpointercapture", cancel, listen);
  canvas.addEventListener("pointercancel", cancel, listen);
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  sample(defaultNormal);
  return () => {
    disposed = true;
    if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
    events.abort(); observer.disconnect(); cancelAnimationFrame(frame);
  };
}
