import { random } from "../src/motion";

// Close evergreens have forked boughs and gaps between clumps of needles.
// Keep their random sequence local so a change in a tree cannot move a ridge.
export function fir(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  col: string,
) {
  const rng = random(Math.abs(Math.round(15831 * x + 751 * y + 7823 * h)));
  c.save();
  c.translate(x, y);
  c.scale(h, h);
  c.rotate((rng() - 0.5) * 0.092);
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(-0.014, 0);
  c.lineTo(-0.003, 0.94);
  c.lineTo(0, 1);
  c.lineTo(0.011, 0);
  c.closePath();
  c.fill();
  const tilt = 0.2 + rng() * 0.28,
    radius = 0.119 + rng() * 0.106;
  const levels = h > 210 ? 41 : 26;
  for (let j = 0; j < levels; j++) {
    const u = (0.955 * (j + 0.54)) / levels;
    for (const side of [-1, 1]) {
      const at = 1 - u + ((0.54 - rng()) * 0.93) / levels;
      if (rng() > 0.972) continue;
      const width = radius * Math.pow(u, 0.779) * (0.53 + 0.67 * rng());
      const drop = width * (tilt + 0.39 * rng());
      const trunk = 0.005 + 0.023 * u;
      c.save();
      c.scale(side, 1);
      c.beginPath();
      c.moveTo(0.0, at + trunk * 0.64);
      c.quadraticCurveTo(0.63 * width, at - drop * 0.091, width, at - drop);
      c.quadraticCurveTo(0.63 * width, at - drop * 0.24 - trunk, 0, at - trunk);
      c.fill();
      const twigs = Math.max(4, Math.ceil(width * (h > 150 ? 66 : 39)));
      for (let m = 0; m < twigs; m++) {
        const u1 = (m + 0.3) / twigs;
        const x1 = width * u1,
          y1 = at - drop * (0.17 * u1 + 0.83 * u1 * u1);
        const length =
          (0.016 + width * 0.38) * (0.62 + rng() * 0.71) * (0.96 - 0.29 * u1);
        const cant = -0.18 - rng() * 0.759 + 0.21 * u1;
        c.save();
        c.translate(x1, y1);
        c.rotate(cant);
        c.scale(length, length);
        c.beginPath();
        c.moveTo(-0.25, 0.16);
        c.quadraticCurveTo(0.39, 0.32, 1.25, -0.31);
        c.quadraticCurveTo(0.71, -0.18, 0.39, -0.29);
        c.lineTo(-0.45, -0.18);
        c.fill();
        c.lineWidth = h > 194 ? 0.036 : 0.068;
        c.strokeStyle = col;
        c.beginPath();
        const count = h > 149 ? 9 : 5;
        for (let k = 0; k < count; k++) {
          const s = k / count,
            yy = -0.192 * s * s;
          c.moveTo(0.04 + s, yy - 0.044);
          c.lineTo(s + 0.074 + rng() * 0.36, yy - 0.33 - rng() * 0.292);
          c.moveTo(s, yy + 0.024);
          c.lineTo(s + 0.314 + rng() * 0.27, yy + 0.113 + rng() * 0.238);
        }
        c.stroke();
        c.restore();
      }
      c.restore();
    }
  }
  c.restore();
}

export const shrineX = 0.492;
export function shore(c: CanvasRenderingContext2D) {
  const rand = random(3182);
  c.save();
  c.translate(shrineX * 1000, 0);
  function polygon(col: string, coords: number[][]) {
    c.fillStyle = col;
    c.beginPath();
    for (const [x, y] of coords) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }
  function box(x: number, y: number, w: number, h: number, col: string) {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  }
  // Shoreline rock with two lit edges.
  polygon("#0e2137", [
    [-162, 0],
    [-109, 11],
    [-35, 15],
    [40, 15],
    [121, 9],
    [185, 0],
  ]);
  for (let i = 0; i < 86; i++) {
    const x = (rand() - 0.5) * 307;
    const y =
      (0.38 + rand() * 0.62) * 15 * Math.max(0.06, 1 - Math.abs(x) * 0.006);
    const size = 4 + rand() * 17;
    polygon(rand() < 0.5 ? "#14283d" : "#0c1b2d", [
      [x - size, -1],
      [x - size * 0.56, y * 0.94],
      [x, y * 1.17],
      [x + size, y * 0.54],
      [x + size * 1.14, -1],
    ]);
    if (rand() > 0.61)
      polygon("#465065", [
        [x - 0.41 * size, y * 0.81],
        [x, y],
        [x + 0.6 * size, y * 0.8],
        [x, y * 0.83],
      ]);
  }
  const wood = "#351f2c",
    edge = "#814041",
    shadow = "#171c2c";
  for (const f of [-1, 1]) {
    c.save();
    c.scale(f, 1);
    polygon(wood, [
      [29, 11],
      [37, 11],
      [32, 79],
      [25, 79],
    ]);
    polygon(f === 1 ? edge : "#572b32", [
      [30, 11],
      [31.3, 11],
      [27, 79],
      [25, 79],
    ]);
    polygon(shadow, [
      [28, 8],
      [39, 8],
      [37.5, 26],
      [27, 26],
    ]);
    box(27, 26, 11, 2, "#715052");
    box(24, 67, 10, 3, "#101929");
    c.restore();
  }
  box(-43, 55, 86, 6, wood);
  box(-43, 59.6, 86, 1.2, edge);
  box(-4, 55, 8, 19, "#151c2a");
  c.beginPath();
  c.moveTo(-49, 70);
  c.quadraticCurveTo(0, 63, 49, 70);
  c.lineTo(51, 76);
  c.quadraticCurveTo(0, 70, -51, 76);
  c.closePath();
  c.fillStyle = wood;
  c.fill();
  c.beginPath();
  c.moveTo(-57, 82);
  c.quadraticCurveTo(0, 72, 57, 82);
  c.lineTo(54, 75);
  c.quadraticCurveTo(0, 67, -54, 75);
  c.closePath();
  c.fillStyle = "#0d192b";
  c.fill();
  c.beginPath();
  c.moveTo(-57, 82);
  c.quadraticCurveTo(0, 72, 57, 82);
  c.lineWidth = 1.3;
  c.strokeStyle = "#6b707b";
  c.stroke();
  c.strokeStyle = "#66494b";
  c.lineWidth = 1.32;
  c.beginPath();
  c.moveTo(-27, 54);
  c.quadraticCurveTo(0, 40, 27, 54);
  c.stroke();
  for (let i = -2; i <= 2; i++) {
    const x = i * 9.5,
      y = 47 + 0.0096 * x * x;
    polygon("#898480", [
      [x - 1.4, y],
      [x + 1.31, y],
      [x + 2.3, y - 4],
      [x + 0.51, y - 4],
      [x + 1.7, y - 8],
      [x - 0.76, y - 7],
      [x - 2, y - 3],
      [x - 0.69, y - 3],
    ]);
  }
  for (const x of [-55, 55]) {
    box(x - 3, 6, 6, 11, shadow);
    box(x - 5, 15, 10, 1.6, wood);
    box(x - 3.4, 17, 6.8, 7, "#ff9e55");
    box(x - 1.8, 17.6, 3.6, 6, "#fff3b5");
    polygon(shadow, [
      [x - 7, 23],
      [x, 30],
      [x + 7, 23],
    ]);
  }
  c.restore();
}
