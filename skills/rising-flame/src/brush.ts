import * as T from "three";

// Unrolled edge of the fire, in brush coordinates. Each cubic runs from the
// previous end point to the next. The folds double back over the stroke:
// a single height function would fill the negative spaces inside the hooks.
const mantle = [
  [22, 21, 44, 48, 35, 61],
  [31, 68, 20, 62, 23, 54],
  [5, 67, 18, 92, 46, 92],
  [72, 92, 60, 69, 85, 69],
  [68, 79, 92, 104, 62, 117],
  [114, 111, 114, 60, 148, 45],
  [140, 51, 144, 62, 154, 64],
  [145, 51, 170, 38, 176, 47],
  [189, 64, 144, 80, 170, 103],
  [167, 77, 193, 86, 213, 59],
  [229, 38, 222, 21, 256, 21],

  [305, 21, 291, 77, 263, 64],
  [280, 87, 317, 71, 320, 54],
  [324, 40, 349, 41, 347, 57],
  [345, 77, 315, 72, 313, 92],
  [322, 83, 340, 92, 326, 107],
  [310, 123, 285, 102, 268, 133],
  [303, 109, 342, 155, 377, 96],
  [374, 112, 385, 116, 394, 112],
  [374, 103, 417, 78, 410, 58],
  [432, 69, 408, 93, 432, 99],
  [417, 83, 461, 67, 463, 36],
  [470, 51, 496, 40, 476, 63],
  [507, 57, 487, 21, 512, 21],

  [549, 21, 515, 95, 570, 83],
  [548, 72, 604, 52, 573, 38],
  [605, 38, 613, 81, 573, 97],
  [615, 98, 622, 66, 657, 59],
  [688, 52, 680, 91, 652, 82],
  [681, 116, 714, 82, 707, 60],
  [726, 75, 707, 104, 684, 119],
  [744, 101, 715, 49, 763, 40],
  [741, 40, 748, 21, 768, 21],
];
const core = [
  [46, 9, 62, 50, 39, 56],
  [57, 59, 57, 75, 39, 79],
  [72, 79, 57, 47, 82, 49],
  [93, 50, 86, 69, 99, 65],
  [93, 49, 128, 24, 155, 23],
  [148, 35, 162, 41, 170, 34],
  [186, 24, 203, 42, 181, 66],
  [214, 58, 191, 9, 256, 9],

  [301, 9, 308, 28, 304, 39],
  [318, 24, 358, 25, 362, 51],
  [365, 72, 338, 75, 347, 90],
  [353, 75, 363, 87, 351, 100],
  [383, 89, 376, 54, 396, 43],
  [385, 61, 397, 75, 406, 70],
  [395, 65, 410, 42, 420, 40],
  [435, 37, 440, 48, 429, 58],
  [452, 46, 443, 9, 512, 9],

  [549, 9, 538, 47, 553, 52],
  [548, 25, 598, 16, 607, 47],
  [620, 34, 598, 21, 623, 20],
  [654, 19, 622, 50, 603, 68],
  [655, 32, 680, 47, 694, 25],
  [686, 46, 711, 63, 695, 78],
  [724, 67, 706, 9, 768, 9],
];

// Bake just the two contour distances. One linear sample gives clean ink,
// a thin hot rim and two independent paint boundaries even at grazing angles.
export function flameBrush() {
  const scale = 2,
    width = 768 * scale,
    height = 160 * scale;
  const pixels = new Uint8Array(width * height * 2);
  const crossings = new Uint8Array(width * height);
  const distance = new Float32Array(width * height);
  const reach = 8 * scale;
  const point = (x: number, y: number) => new T.Vector2(x * scale, y * scale);

  function edge(a: T.Vector2, b: T.Vector2) {
    if (a.x > b.x) [a, b] = [b, a];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (!d2) return;
    // Vertical scan with even/odd fill handles the undercuts of each curl.
    for (let x = Math.ceil(a.x); x < b.x; x++) {
      const y = Math.ceil(a.y + (dy * (x - a.x)) / dx);
      crossings[y * width + x] ^= 1;
    }
    const bottom = Math.max(0, Math.floor(Math.min(a.y, b.y) - reach));
    const top = Math.min(height, Math.ceil(Math.max(a.y, b.y) + reach));
    for (let x = Math.floor(a.x) - reach; x < b.x + reach; x++) {
      const offset = (x + width) % width;
      for (let y = bottom; y < top; y++) {
        const t = T.MathUtils.clamp(((x - a.x) * dx + (y - a.y) * dy) / d2, 0, 1);
        const index = y * width + offset;
        const ex = x - a.x - t * dx,
          ey = y - a.y - t * dy;
        distance[index] = Math.min(distance[index], ex * ex + ey * ey);
      }
    }
  }
  function paint(curves: number[][], channel: number) {
    distance.fill(reach * reach);
    crossings.fill(0);
    let p = point(0, curves.at(-1)![5]);
    for (const [ax, ay, bx, by, x, y] of curves) {
      const curve = new T.CubicBezierCurve(p, point(ax, ay), point(bx, by), point(x, y));
      for (let i = 1; i <= 18; i++) {
        const q = curve.getPoint(i / 18);
        edge(p, q);
        p = q;
      }
    }
    for (let x = 0; x < width; x++) {
      let sign = 1;
      for (let i = x; i < distance.length; i += width) {
        if (crossings[i]) sign *= -1;
        pixels[2 * i + channel] = Math.round(127.5 + (sign * Math.sqrt(distance[i]) * 127.5) / reach);
      }
    }
  }
  paint(mantle, 0);
  paint(core, 1);
  const texture = new T.DataTexture(pixels, width, height, T.RGFormat);
  texture.name = "Flame contours";
  texture.wrapS = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
