import * as T from "three";

// The scroll spans 6000 × 1000 paper units. The valley at 3000 frames the duel.
export function landscapeTexture(): T.CanvasTexture {
  const canvas = document.createElement("canvas");
  const w = (canvas.width = 3840),
    h = (canvas.height = 640);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h),
    pixels = image.data;
  let seed = 9271;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const saturate = (t: number) => Math.max(0, Math.min(1, t));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const paper = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);

  // Each horizontal octave has an integral number of cells around the cylinder.
  function noise(x: number, y: number, cells = 256) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = smooth(x - i),
      v = smooth(y - j);
    const a = i & (cells - 1),
      b = (i + 1) & (cells - 1);
    const c = (j & 255) << 8,
      d = ((j + 1) & 255) << 8;
    return (
      (paper[c + a] * (1 - u) + paper[c + b] * u) * (1 - v) +
      (paper[d + a] * (1 - u) + paper[d + b] * u) * v
    );
  }

  function ridge(knots: number[][], foot: number, density: number, roughness: number) {
    const heights = new Float32Array(w),
      row = random() * 180;
    for (let i = 0, k = 0; i < w; i++) {
      const u = i / w,
        x = u * 6000;
      while (x > knots[k + 1][0]) k++;
      const [xa, ya] = knots[k],
        [xb, yb] = knots[k + 1];
      const t = (x - xa) / (xb - xa);
      const crags =
        54 * noise(u * 64, row, 64) +
        32 * noise(u * 128, row + 1, 128) +
        15 * noise(u * 256, row + 2) +
        8 * noise(u * 512, row + 3) +
        5 * noise(u * 1024, row + 4) +
        3 * noise(u * 2048, row + 5);
      heights[i] = ((ya + (yb - ya) * (0.65 * t + 0.35 * smooth(t)) + crags * roughness) * h) / 1000;
    }
    for (let i = 0; i < w; i++) {
      const top = heights[i],
        bottom = (foot * h) / 1000;
      if (top >= bottom) continue;
      const slope = heights[(i + 14) % w] - heights[(i + w - 14) % w];
      const face = saturate(0.5 + slope * 0.018);
      const load = density * smooth(saturate((bottom - top) / 93));
      const u = i / w;
      for (let j = Math.floor(top); j < bottom; j++) {
        const depth = (j - top) / (bottom - top);
        const cloud = noise(u * 32, row + j / 14, 32);
        const mist = 1 - smooth(saturate((depth - 0.13 + 0.43 * cloud) / 0.83));
        const pool = noise(u * 128, row + j / 25, 128);
        // Bend the broken, vertical brush tracks around the rock faces.
        const track = u * 512 + pool * 2.6 + j * 0.036;
        const grain = noise(track, j / 21) * 0.38 + noise(track * 3, j / 9) * 0.27;
        const wash = 0.73 + 0.42 * face + 0.56 * pool + grain + random() * 0.16;
        const alpha = saturate(load * wash * mist * saturate(j + 1 - top));
        const p = (j * w + i) * 4;
        const old = (pixels[p + 3] / 255) * (1 - alpha),
          total = old + alpha;
        if (!total) continue;
        const grey = 76 - 65 * density + 12 * pool;
        pixels[p] = (pixels[p] * old + grey * alpha) / total;
        pixels[p + 1] = (pixels[p + 1] * old + (grey + 21) * alpha) / total;
        pixels[p + 2] = (pixels[p + 2] * old + (grey + 23) * alpha) / total;
        pixels[p + 3] = 255 * total;
      }
    }
    return heights;
  }

  ridge(
    [
      [0, 510],
      [230, 425],
      [290, 485],
      [410, 382],
      [475, 473],
      [875, 628],
      [1250, 388],
      [1410, 480],
      [1590, 429],
      [1830, 586],
      [2090, 465],
      [2380, 408],
      [2510, 505],
      [2670, 424],
      [2750, 495],
      [2810, 454],
      [2985, 600],
      [3180, 526],
      [3235, 455],
      [3280, 493],
      [3420, 363],
      [3480, 417],
      [3600, 332],
      [3700, 492],
      [4100, 566],
      [4470, 394],
      [4600, 475],
      [4700, 411],
      [5040, 595],
      [5500, 393],
      [5720, 540],
      [6000, 510],
    ],
    719,
    0.2,
    0.82,
  );
  const cliffs = ridge(
    [
      [0, 627],
      [400, 557],
      [650, 433],
      [713, 480],
      [796, 387],
      [918, 554],
      [1230, 663],
      [1460, 585],
      [1780, 340],
      [1820, 399],
      [1910, 350],
      [2160, 607],
      [2290, 523],
      [2380, 558],
      [2450, 442],
      [2495, 460],
      [2540, 354],
      [2580, 329],
      [2620, 451],
      [2655, 429],
      [2730, 554],
      [2840, 617],
      [3010, 778],
      [3180, 662],
      [3315, 531],
      [3360, 561],
      [3450, 436],
      [3540, 505],
      [3630, 448],
      [3770, 604],
      [4120, 399],
      [4220, 478],
      [4440, 620],
      [4830, 538],
      [5100, 363],
      [5250, 528],
      [5530, 628],
      [5760, 484],
      [6000, 627],
    ],
    777,
    0.4,
    1.08,
  );
  const shore = ridge(
    [
      [0, 692],
      [250, 601],
      [720, 725],
      [1060, 528],
      [1360, 708],
      [1670, 634],
      [2100, 725],
      [2290, 588],
      [2400, 552],
      [2490, 640],
      [2610, 602],
      [2730, 716],
      [2990, 900],
      [3240, 759],
      [3370, 678],
      [3420, 637],
      [3480, 658],
      [3540, 567],
      [3690, 541],
      [3880, 714],
      [4350, 631],
      [4720, 754],
      [5110, 591],
      [5460, 680],
      [5750, 572],
      [6000, 692],
    ],
    890,
    0.56,
    0.7,
  );
  ctx.putImageData(image, 0, 0);
  ctx.scale(h / 1000, h / 1000);
  ctx.fillStyle = ctx.strokeStyle = "#172e30";
  ctx.lineCap = "round";

  // Small broken dots collect along the spurs, leaving the high faces bare.
  for (const ridgeLine of [cliffs, shore]) {
    for (let x = 16; x < 5980; x += 27 + random() * 90) {
      if (Math.abs(x - 3000) < 270) continue;
      const size = ridgeLine === shore ? 2.4 : 1.6;
      for (let n = 0; n < 16; n++) {
        const px = x + (random() - 0.5) * 25;
        const py = (ridgeLine[Math.round((px * w) / 6000)] * 1000) / h;
        ctx.globalAlpha = 0.11 + random() * 0.28;
        ctx.beginPath();
        ctx.ellipse(
          px,
          py + (random() - 0.22) * 10,
          size * (0.6 + random()),
          size * (0.5 + random()),
          random(),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }

  function pine(x: number, height: number, lean: number) {
    const base = (shore[Math.round((x * w) / 6000)] * 1000) / h + 4;
    ctx.save();
    ctx.translate(x, base);
    ctx.scale(height / 100, height / 100);
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.quadraticCurveTo(-5, -30, lean * 0.75, -51);
    ctx.lineTo(lean * 0.48, -74);
    ctx.lineTo(lean, -99);
    ctx.lineTo(lean * 0.48 + 3, -73);
    ctx.lineTo(lean * 0.75 + 3, -51);
    ctx.quadraticCurveTo(-1, -25, 3, 0);
    ctx.fill();
    for (let n = 0; n < 7; n++) {
      const y = n * 8 - 96 + random() * 6,
        side = (n % 2 ? -1 : 1) * Math.sign(lean);
      const trunk = lean * (n <= 2 ? 1 - n * 0.23 : 0.68);
      const end = trunk + side * (n ? 7 + n * 2.8 + random() * 23 : 2);
      ctx.globalAlpha = 0.67;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(trunk, y + 4);
      ctx.quadraticCurveTo((trunk + end) * 0.5, y + 8, end, y - 4);
      ctx.stroke();
      const span = 20 + random() * 32;
      for (let i = 0; i < 23; i++) {
        const a = random() - 0.5;
        ctx.globalAlpha = 0.23 + random() * 0.46;
        ctx.beginPath();
        ctx.ellipse(
          end + a * span,
          y - 8 + 17 * a * a + random() * 7,
          2 + random() * 7,
          1 + random() * 3,
          a * 0.7,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
  }
  for (const [x, height, lean] of [
    [275, 67, 15],
    [1045, 88, -15],
    [1095, 46, 18],
    [1730, 41, 20],
    [2430, 119, 23],
    [2478, 67, -13],
    [2586, 45, 21],
    [2620, 29, 13],
    [3410, 56, -17],
    [3435, 37, 21],
    [3532, 102, -26],
    [3585, 58, -15],
    [4240, 56, 9],
    [5110, 108, 14],
    [5155, 72, 20],
    [5705, 55, -16],
  ])
    pine(x, height, lean);

  for (const [x, y, size] of [
    [1480, 356, 8],
    [1520, 343, 12],
    [2720, 346, 12],
    [2759, 331, 9],
    [2792, 313, 6],
    [2838, 327, 7],
    [3260, 410, 8],
    [4750, 326, 14],
    [4810, 346, 10],
  ]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(random() * 0.57 - 0.3);
    ctx.scale(size, size);
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(-1, -0.32);
    ctx.quadraticCurveTo(-0.43, -0.45, 0, -0.14);
    ctx.quadraticCurveTo(0.35, -0.69, 1, -0.61);
    ctx.quadraticCurveTo(0.48, -0.48, 0, 0.18);
    ctx.quadraticCurveTo(-0.38, -0.17, -1, -0.32);
    ctx.fill();
    ctx.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  return texture;
}
