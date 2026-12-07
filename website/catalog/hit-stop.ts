import { t } from "./data";
const duration = 950,
  contact = 330,
  hold = 100;
export function mountHitStop(host: HTMLElement) {
  const compare = t(
    "Compare the same swing with two contact holds.",
    "比较同一次挥击在两种命中停顿下的表现。",
  );
  host.innerHTML = `<div class="hit-heading"><div><h2>${t("Contact hold comparison", "命中停顿对照")}</h2><p>${compare}</p></div><button class="share" id="hit-replay" type="button">${t("Replay", "重播")} ↻</button></div>
  <div class="hit-lanes">${[0, hold].map((val) => `<div class="hit-lane"><span>${val} ms</span><canvas data-hold="${val}" width="560" height="170" aria-label="${val} ms"></canvas></div>`).join("")}</div>
  <label class="hit-timeline" for="hit-time"><span>${t("Time", "时间")}</span><input id="hit-time" type="range" min="0" max="${duration}" step="1" value="${contact + 65}"><output id="hit-value"></output></label>`;
  const records = [...host.querySelectorAll<HTMLCanvasElement>("canvas")].map(
    (canvas) => ({
      canvas,
      pen: canvas.getContext("2d"),
      hold: Number(canvas.dataset.hold),
    }),
  );
  const field = host.querySelector<HTMLInputElement>("#hit-time")!,
    output = host.querySelector("output")!;
  let raf = 0;
  const ease = (n: number) => 1 - (1 - n) ** 3;
  function paint(clock: number) {
    field.value = String(Math.round(clock));
    output.textContent = Math.round(clock) + " ms";
    for (const r of records) {
      const ctx = r.pen;
      if (!ctx) continue;
      const moment =
        clock <= contact ? clock : Math.max(contact, clock - r.hold);
      const approach = Math.min(1, moment / contact),
        after = Math.max(0, moment - contact);
      const recoil =
        after > 0
          ? Math.sin(Math.min(1, after / 420) * Math.PI * 1.5) *
            Math.exp(-after / 130)
          : 0;
      const fist =
        after > 0
          ? 342 - 165 * ease(Math.min(1, after / 270))
          : 132 + 210 * approach ** 2;
      const flash = Math.max(0, 1 - after / 95) * (moment >= contact ? 1 : 0);
      const w = 560,
        h = 170;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#18231f";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#38473c";
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 126);
        ctx.lineTo(x, 131);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(18, 126);
      ctx.lineTo(542, 126);
      ctx.stroke();
      const target = 382 + recoil * 48;
      ctx.save();
      ctx.translate(target, 85);
      ctx.rotate(recoil * 0.22);
      ctx.fillStyle = "#415f62";
      ctx.beginPath();
      ctx.roundRect(-18, -28, 38, 60, 6);
      ctx.fill();
      ctx.fillStyle = "#a7c0b2";
      ctx.fillRect(-14, -16, 28, 4);
      ctx.fillRect(-12, 28, 7, 12);
      ctx.fillRect(7, 28, 7, 12);
      ctx.restore();
      ctx.strokeStyle = "#899773";
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fist - 63, 94);
      ctx.lineTo(fist - 15, 80);
      ctx.stroke();
      ctx.save();
      ctx.translate(fist, 77);
      ctx.rotate(-0.21);
      ctx.fillStyle = "#d6f782";
      ctx.beginPath();
      ctx.roundRect(-21, -10, 40, 20, 7);
      ctx.fill();
      ctx.restore();
      if (flash > 0) {
        ctx.save();
        ctx.globalAlpha = flash;
        ctx.strokeStyle = "#ffdb85";
        ctx.lineWidth = 3;
        for (let j = 0; j < 7; j++) {
          const a = -2.2 + j * 0.55;
          ctx.beginPath();
          ctx.moveTo(360 + 11 * Math.cos(a), 78 + 11 * Math.sin(a));
          ctx.lineTo(360 + 27 * Math.cos(a), 78 + 27 * Math.sin(a));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
  function replay() {
    cancelAnimationFrame(raf);
    const start = performance.now();
    function step(now: number) {
      const value = Math.min(duration, now - start);
      paint(value);
      if (value < duration) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }
  host.querySelector("#hit-replay")!.addEventListener("click", replay);
  field.addEventListener("input", () => {
    cancelAnimationFrame(raf);
    paint(Number(field.value));
  });
  paint(contact + 65);
}
