import { translate, type Locale } from "../language";
import "./graphics-lab.css";

export function mountViewDirection(host: HTMLElement, lang: Locale) {
  const tr = (en: string, zh: string) => translate(en, zh, lang);
  host.classList.add("graphics-lab");
  host.innerHTML = `<h2>${tr("View one point from different angles", "从不同角度看同一点")}</h2>
    <div class="graphics-stage"><figure class="view-plot">
      <figcaption>${tr("Top view · XZ plane", "俯视图 · XZ 平面")}</figcaption>
      <canvas role="img" aria-label="${tr("The normal stays fixed as the view vector turns from the surface point toward the camera.", "法线固定，视线方向从表面取样点指向相机。")}"></canvas>
      <div class="view-legend"><span><i></i>N · ${tr("Normal", "表面法线")}</span><span><i></i>V · ${tr("View direction", "视线方向")}</span></div>
    </figure><div class="graphics-panel">
      <label class="graphics-slider" for="view-angle"><span>${tr("Camera angle", "相机角度")} <output for="view-angle"></output></span><input id="view-angle" type="range" min="-75" max="75" step="1" value="42"></label>
      <label class="graphics-slider" for="view-distance"><span>${tr("Camera distance", "相机距离")} <output for="view-distance"></output></span><input id="view-distance" type="range" min="1.4" max="3.2" step="0.1" value="2.6"></label>
      <dl class="graphics-readout"><div><dt>V (X, Y, Z)</dt><dd data-vector></dd></div><div><dt>N · V</dt><dd data-dot></dd></div></dl>
      <p>${tr("The unit vector V points from the sample point P to the camera. Move the camera closer at the same angle and V stays the same.", "单位向量 V 从取样点 P 指向相机。保持角度拉近相机，V 的方向和长度都不变。")}</p>
    </div></div>`;
  const canvas = host.querySelector("canvas")!;
  const ctx = canvas.getContext("2d");
  const [angle, distance] = host.querySelectorAll("input");
  const [angleValue, distanceValue] = host.querySelectorAll("output");
  const vector = host.querySelector<HTMLElement>("[data-vector]")!;
  const dot = host.querySelector<HTMLElement>("[data-dot]")!;

  function draw() {
    const a = angle.valueAsNumber * Math.PI / 180;
    const dx = Math.cos(a), dz = Math.sin(a);
    angleValue.value = angle.value + "°";
    distanceValue.value = distance.valueAsNumber.toFixed(1);
    vector.textContent = [dx, 0, dz].map(n => n.toFixed(2)).join(", ");
    dot.textContent = dx.toFixed(2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!ctx || !w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    const unit = Math.min(w * 0.15, (h / 2 - 20) / 3.2);
    const radius = Math.min(w * 0.185, h * 0.32);
    // Center the full orbit envelope so the sample point stays still as the camera moves.
    ctx.font = '12px system-ui, sans-serif';
    const cameraLabel = tr("Camera", "相机");
    const cameraLabelWidth = Math.ceil(ctx.measureText(cameraLabel).width) + 14;
    const cameraReach = unit * Number(distance.max) + cameraLabelWidth;
    const px = (w + 2 * radius - cameraReach) / 2;
    const py = h * 0.51;
    const cx = px + dx * unit * distance.valueAsNumber;
    const cy = py - dz * unit * distance.valueAsNumber;

    ctx.fillStyle = "#11181d"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#233038"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = px % 26; x < w; x += 26) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = py % 26; y < h; y += 26) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    const sphere = ctx.createRadialGradient(px - 1.25 * radius, py - 0.5 * radius, 0, px - radius, py, radius);
    sphere.addColorStop(0, "#648694"); sphere.addColorStop(1, "#283c46");
    ctx.fillStyle = sphere; ctx.strokeStyle = "#86a5ae";
    ctx.beginPath(); ctx.arc(px - radius, py, radius, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();

    ctx.strokeStyle = "#e2b278"; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(cx, cy); ctx.stroke(); ctx.setLineDash([]);
    function arrow(x: number, y: number, size: number, color: string) {
      if (!ctx) return;
      const tipX = px + x * size, tipY = py + y * size;
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tipX - x * 7, tipY - y * 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - 9 * x + 4 * y, tipY - 9 * y - 4 * x);
      ctx.lineTo(tipX - 9 * x - 4 * y, tipY - 9 * y + 4 * x); ctx.fill();
    }
    // The unit arrows share a scale and coincide when the camera faces the sample head-on.
    arrow(1, 0, unit, "#77dcca");
    arrow(dx, -dz, unit, "#ffc982");
    ctx.fillStyle = "#f4f6f6"; ctx.beginPath(); ctx.arc(px, py, 3, 0, 2 * Math.PI); ctx.fill();
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillText("P", px - 15, py + 18);
    ctx.fillStyle = "#77dcca"; ctx.fillText("N", px + unit + 4, py + 15);
    ctx.fillStyle = "#ffc982"; ctx.fillText("V", px + dx * unit - 4, py - dz * unit - 8);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-a);
    ctx.fillStyle = "#ffc982"; ctx.fillRect(-1, -6, 12, 12);
    ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(-1, -2); ctx.lineTo(-1, 2); ctx.lineTo(-8, 6); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f1d8bc"; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(cameraLabel, Math.min(cx + 13, w - cameraLabelWidth), cy + 4);
  }
  angle.addEventListener("input", draw);
  distance.addEventListener("input", draw);
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  draw();
  return () => {
    observer.disconnect();
    angle.removeEventListener("input", draw);
    distance.removeEventListener("input", draw);
  };
}
