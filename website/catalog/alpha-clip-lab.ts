import type { Language } from "../language";
import "./graphics-lab.css";

const width = 360;
const height = 200;

// A feather with a solid shaft, separated barbs and soft coverage at the edges.
function feather(u: number, v: number) {
  const x = (u - 0.47) * 2;
  const y = (0.5 - v) * 2 * height / width;
  const along = x * 0.91 + y * 0.41;
  const across = y * 0.91 - x * 0.41 - 0.045 * (1 - along * along);
  const t = (along + 0.83) / 1.67;
  const clamp = (n: number) => Math.max(0, Math.min(n, 1));
  const taper = Math.sin(Math.PI * clamp(t)) ** 0.82;
  const breadth = taper * (across >= 0 ? 0.27 : 0.23);
  const edge = clamp((breadth - Math.abs(across)) / 0.045);
  const ribs = (1 + Math.cos((along - Math.abs(across) * 1.55) * 94)) * 0.5;
  const vane = edge * (0.16 + 0.84 * Math.sqrt(ribs)) * clamp((t - 0.07) * 24);
  const shaft = clamp((0.014 - Math.abs(across)) / 0.007) * clamp(t * 75) * clamp((1 - t) * 65);
  return { alpha: Math.round(255 * Math.max(vane, shaft)), t: clamp(t), ribs };
}

export function mountAlphaClip(host: HTMLElement, lang: Language) {
  const tr = (en: string, zh: string) => lang === "zh" ? zh : en;
  host.classList.add("graphics-lab");
  host.innerHTML = `<h2>${tr("Compare a mask and its cutout", "对照遮罩与裁剪结果")}</h2>
    <div class="graphics-stage">
      <div class="alpha-pair">
        <figure><figcaption>${tr("Source alpha", "原始透明度")}</figcaption><canvas width="${width}" height="${height}" role="img" aria-label="${tr("Grayscale feather mask", "羽毛的灰度遮罩")}"></canvas></figure>
        <figure><figcaption>${tr("After alpha clipping", "裁剪结果")}</figcaption><canvas width="${width}" height="${height}" role="img" aria-label="${tr("Surviving feather pixels on a checkerboard", "保留的羽毛像素与棋盘格背景")}"></canvas></figure>
      </div>
      <div class="graphics-panel">
        <label class="graphics-slider" for="alpha-cutoff"><span>${tr("Cutoff", "裁剪阈值")} <output for="alpha-cutoff"></output></span><input id="alpha-cutoff" type="range" min="0" max="1" step="0.01" value="0.45"></label>
        <dl class="graphics-readout"><div><dt>${tr("Pixels kept", "像素保留比例")}</dt><dd data-kept></dd></div></dl>
        <p>${tr("Dark grays have lower alpha. Pixels below the cutoff reveal the checkerboard.", "颜色越暗，透明度值越低。低于阈值的像素被舍弃，露出棋盘格。")}</p>
      </div>
    </div>`;
  const [source, cutout] = Array.from(host.querySelectorAll("canvas"), canvas => canvas.getContext("2d"));
  const input = host.querySelector("input")!;
  const output = host.querySelector("output")!;
  const kept = host.querySelector<HTMLElement>("[data-kept]")!;
  const pixels = new Uint8Array(width * height);
  const tint = new Uint8Array(pixels.length * 3);
  const mask = source?.createImageData(width, height);
  const result = cutout?.createImageData(width, height);
  pixels.forEach((_, i) => {
    const { alpha, t, ribs } = feather((i % width + 0.5) / width, (Math.floor(i / width) + 0.5) / height);
    pixels[i] = alpha;
    const sheen = 0.64 + 0.36 * ribs;
    tint[3 * i] = (97 + 98 * t) * sheen;
    tint[3 * i + 1] = (195 + 12 * t) * sheen;
    tint[3 * i + 2] = (194 - 65 * t) * sheen;
    if (mask) {
      mask.data.fill(alpha, i * 4, i * 4 + 3);
      mask.data[i * 4 + 3] = 255;
    }
  });
  if (source && mask) source.putImageData(mask, 0, 0);
  const draw = () => {
    const cutoff = input.valueAsNumber;
    let count = 0;
    pixels.forEach((alpha, i) => {
      const keep = alpha / 255 >= cutoff;
      if (keep) count++;
      if (!result) return;
      const checker = (Math.floor(i % width / 12) + Math.floor(Math.floor(i / width) / 12)) % 2 ? 36 : 46;
      for (let c = 0; c < 3; c++) result.data[i * 4 + c] = keep ? tint[i * 3 + c] : checker;
      result.data[i * 4 + 3] = 255;
    });
    if (cutout && result) cutout.putImageData(result, 0, 0);
    output.value = cutoff.toFixed(2);
    kept.textContent = (count * 100 / pixels.length).toFixed(1) + "%";
  };
  input.addEventListener("input", draw);
  draw();
  return () => input.removeEventListener("input", draw);
}
