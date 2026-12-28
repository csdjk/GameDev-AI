import { CanvasTexture, LinearFilter } from "three";
import { H } from "./film";

/** Print the lock screen at phone resolution. The optics shader samples the
 * same artwork under bare glass, bonded film and raised air pockets. */
export function displayTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = H * canvas.width;
  const ctx = canvas.getContext("2d")!;
  const map = new CanvasTexture(canvas);
  map.flipY = false;
  map.minFilter = LinearFilter;
  map.generateMipmaps = false;
  let last = "";
  function update(date: Date, locale: string) {
    const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
    if (locale + time === last) return false;
    last = locale + time;
    const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", weekday: "short" }).format(date);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.textAlign = "center";
    ctx.shadowBlur = 20;
    ctx.shadowColor = "rgba(0,10,40,0.22)";
    ctx.font = '500 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(day, 500, 278, 794);
    ctx.font = '300 224px "Segoe UI Light", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(time, 500, 476, 820);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; ++i) {
      ctx.beginPath();
      ctx.roundRect(775 + i * 10, 110 - 6 * i, 7, 9 + 6 * i, 2.5);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.roundRect(833, 94, 54, 25, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(837, 98, 41, 17, 3);
    ctx.fill();
    ctx.fillRect(892, 101, 4, 11);
    ctx.beginPath();
    ctx.roundRect(358, 2036, 284, 11, 6);
    ctx.fill();
    map.needsUpdate = true;
    return true;
  }
  return { map, update };
}
