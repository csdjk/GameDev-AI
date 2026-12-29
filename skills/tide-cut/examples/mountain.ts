import * as T from "three";
import { headland } from "./pine";
import { fir, shore } from "./shore";
import { random, sin, cos } from "../src/motion";

// Static distance layers, from moonlit peaks down to the nearest shoreline.
// World y = 0 at the lake. Units below are thousandths of the shot height.
export function ridges() {
  const plate = document.createElement("canvas");
  plate.width = 5120;
  plate.height = 1920;
  const c = plate.getContext("2d")!;
  c.translate(plate.width / 2, plate.height);
  c.scale(2, -2);
  const rng = random(152601);
  function tree(x: number, y: number, h: number, col: string) {
    if (h > 47) return fir(c, x, y, h, col);
    c.save();
    c.translate(x, y);
    c.scale(h, h);
    c.rotate((rng() - 0.5) * 0.087);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(-0.011, 0);
    c.lineTo(0, 1);
    c.lineTo(0.011, 0);
    // A continuous tapered mass, with clumps of needles growing from
    // asymmetric boughs. The lowest branches disappear behind the bank.
    c.lineTo(0, 1);
    c.closePath();
    for (const side of [-1, 1]) {
      let last = 1.01;
      const spread = 0.152 + 0.088 * rng();
      while (last > 0.052) {
        const scale = Math.pow(1.05 - last, 0.74),
          reach = side * scale * spread * (0.65 + 0.48 * rng());
        const length = (0.052 + scale * 0.092) * (0.64 + 0.51 * rng());
        const end = last - length;
        c.moveTo(0, last + 0.014);
        for (let l = 0; l <= 11; l++) {
          const u = l / 11;
          const x = reach * u,
            y = last - length * (0.63 * u + 0.31 * u * u);
          const b = 0.007 + 0.025 * scale * rng(),
            s = (0.3 + rng()) * 0.28 * side * b;
          c.lineTo(x - s, y + 0.05 * b);
          c.lineTo(x + s, y + b);
          c.lineTo(x + s * 1.1, y - 0.45 * b);
        }
        c.lineTo(reach * 1.06, end + 0.017);
        for (let l = 9; l >= 0; l--) {
          const u = l / 10;
          const y = end + length * (1 - u) * 0.25;
          c.lineTo(reach * u, y - 0.012 * scale);
          c.lineTo(reach * (u + 0.028), y - (0.03 + 0.027 * rng()) * scale);
        }
        c.lineTo(0, end - 0.02);
        last -= length * (0.43 + 0.47 * rng());
      }
    }
    c.fill();
    c.restore();
  }
  const fog = c.createLinearGradient(0, 0, 0, 890);
  fog.addColorStop(0, "#60849b");
  fog.addColorStop(0.33, "#355979");
  fog.addColorStop(0.68, "#112239");
  fog.addColorStop(1, "#060f20");
  c.fillStyle = fog;
  c.fillRect(-1280, 0, 2560, 960);
  // Each octave displaces the silhouette with a smaller broken slope.
  function ridge(
    vertices: number[][],
    rough: number,
    tone: string,
    mist: string,
    trees: number,
    rock = false,
  ) {
    const path: number[][] = [];
    function segment(x: number, y: number, X: number, Y: number) {
      if (X - x < 3) {
        path.push([x, y]);
        return;
      }
      const r = 0.38 + 0.24 * rng(),
        mx = x + (X - x) * r,
        my = y + (Y - y) * r + rough * (rng() - 0.5) * Math.pow(X - x, 0.78);
      segment(x, y, mx, my);
      segment(mx, my, X, Y);
    }
    vertices.forEach(([a, b], i) => {
      if (i) segment(vertices[i - 1][0], vertices[i - 1][1], a, b);
    });
    const max = Math.max(...vertices.map((p) => p[1])) + 20;
    const body = c.createLinearGradient(0, 0, 0, max);
    body.addColorStop(0, mist);
    body.addColorStop(0.68, tone);
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(-1280, -1);
    for (const [x, y] of path) c.lineTo(x, y);
    c.lineTo(1280, -1);
    c.fill();
    if (rock) {
      c.save();
      c.clip();
      // Split rock into large facets and broken patches of light.
      for (let i = 0; i < path.length - 9;) {
        const [x, y] = path[i];
        const slope = path[i + 7][1] - y,
          m = x > -178 ? -1 : 1;
        const size = 3 + Math.floor(rng() * 9);
        const depth = 23 + rng() ** 1.5 * 117;
        const lit = m * slope < 0;
        for (let k = 0; k < 5; k++) {
          const dx = x + size * rng(),
            baseline = y - (k === 0 ? 0 : rng() * 32);
          const reach = depth * (0.34 + rng() * 0.7);
          c.fillStyle = lit
            ? k === 0
              ? "#8eadc731"
              : "#a7cce017"
            : k === 0
              ? "#051d3417"
              : "#0e294506";
          c.beginPath();
          c.moveTo(dx, baseline + 9);
          const lean = (0.19 + rng() * 0.68) * m;
          for (let j = 1; j < 11; j++) {
            const a = j / 10;
            c.lineTo(
              dx + lean * reach * a + (rng() - 0.5) * 9,
              baseline - reach * a,
            );
          }
          c.lineTo(dx + lean * reach * 0.31 + size, baseline - reach * 0.53);
          c.lineTo(dx + size * (k === 0 ? 2 : 1), baseline + 8);
          c.fill();
        }
        i += size;
      }
      c.restore();
    }
    if (trees) {
      const step = trees > 80 ? 6 : trees > 25 ? 3 : 1;
      for (let i = 0; i < path.length; i += step) {
        const [x, y] = path[i];
        const grove =
          0.5 +
          0.2 * sin(x * 0.019 + trees) +
          0.21 * cos(x * 0.061) +
          0.09 * cos(x * 0.147);
        const h = trees * (0.44 + 0.84 * rng()) * (0.29 + grove);
        if (y < 1 || rng() > 0.38 + grove) continue;
        tree(x, y - h * 0.21, h, tone);
        if (grove > 0.46)
          tree(x + step * 1.16, y - h * 0.3, h * (0.46 + 0.36 * rng()), tone);
      }
    }
  }
  ridge(
    [
      [-1280, 380],
      [-846, 291],
      [-740, 330],
      [-526, 190],
      [-446, 219],
      [-345, 166],
      [-270, 178],
      [-144, 89],
      [-18, 203],
      [37, 175],
      [188, 252],
      [211, 246],
      [232, 272],
      [313, 184],
      [409, 256],
      [512, 175],
      [861, 391],
      [1280, 404],
    ],
    0.98,
    "#294963",
    "#6486a2",
    0,
    true,
  );
  ridge(
    [
      [-1280, 470],
      [-820, 294],
      [-642, 246],
      [-511, 122],
      [-374, 161],
      [-240, 61],
      [-182, 43],
      [18, 97],
      [135, 129],
      [212, 120],
      [364, 193],
      [501, 136],
      [788, 276],
      [1280, 411],
    ],
    0.62,
    "#223f59",
    "#547790",
    9,
  );
  ridge(
    [
      [-1280, 420],
      [-890, 268],
      [-774, 207],
      [-647, 167],
      [-510, 90],
      [-391, 85],
      [-245, 33],
      [-130, 12],
      [29, 41],
      [187, 53],
      [344, 120],
      [407, 101],
      [632, 225],
      [738, 195],
      [989, 350],
      [1280, 405],
    ],
    0.45,
    "#182f46",
    "#3d5a71",
    24,
  );
  ridge(
    [
      [-1280, 317],
      [-888, 234],
      [-704, 130],
      [-564, 68],
      [-481, 42],
      [-264, 6],
      [-178, -42],
      [97, -15],
      [357, 43],
      [554, 122],
      [697, 168],
      [863, 271],
      [1280, 422],
    ],
    0.45,
    "#11283b",
    "#1d3b4d",
    49,
  );
  ridge(
    [
      [-1280, 285],
      [-886, 152],
      [-716, 75],
      [-531, 14],
      [-408, -47],
      [287, -114],
      [535, 18],
      [632, 46],
      [799, 161],
      [1280, 326],
    ],
    0.32,
    "#0b1c2a",
    "#0b202f",
    86,
  );
  ridge(
    [
      [-1280, 230],
      [-860, 70],
      [-773, 16],
      [-616, -57],
      [576, -88],
      [846, 39],
      [1280, 233],
    ],
    0.38,
    "#061520",
    "#061520",
    154,
  );
  for (const [x, y, h] of [
    [-911, -15, 595],
    [-867, -27, 432],
    [-752, -17, 240],
    [742, -11, 206],
    [818, -26, 336],
    [879, -6, 537],
    [963, -1, 641],
  ])
    tree(x, y, h, "#061420");
  shore(c);
  headland(c, -1);
  headland(c, 1);
  const tex = new T.CanvasTexture(plate);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
