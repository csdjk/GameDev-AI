import { random, PI, cos, sin } from "../src/motion";

// The near island has a wind-bent pine. Each branch forks before its
// needles collect into flattened crowns. x points out over the water.
export function headland(ctx: CanvasRenderingContext2D, side: number) {
  const r = random(side < 0 ? 62931 : 80307);
  const grain = random(side < 0 ? 371 : 2641);
  const tone = "#07111d",
    lit = "#172638";
  ctx.save();
  ctx.scale(side, 1);
  const base = -1007;
  ctx.translate(base, 1);
  function polygon(points: number[][], colour: string) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
  }
  // Tapered rock strata and occasional reflected edges around the waterline.
  polygon(
    [
      [-313, 283],
      [-266, 251],
      [-205, 243],
      [-138, 167],
      [-67, 135],
      [-57, 94],
      [32, 93],
      [78, 74],
      [127, 33],
      [201, 20],
      [227, -4],
      [-313, -4],
    ],
    tone,
  );
  for (let i = 0; i < 64; i++) {
    const x = r() * 417 - 207,
      y = 0.226 * (207 - x) * (0.38 + r() * 0.66),
      w = 7 + 42 * r();
    polygon(
      [
        [x - w, -1],
        [x - 0.79 * w, y * 0.8],
        [x - 0.37 * w, y],
        [x + 0.53 * w, y * 0.89],
        [x + w, -1],
      ],
      r() > 0.44 ? tone : "#0a1827",
    );
    if (r() > 0.6)
      polygon(
        [
          [x - 0.779 * w, y * 0.8],
          [x - 0.37 * w, y],
          [x + 0.53 * w, y * 0.89],
          [x, y * 0.884],
        ],
        lit,
      );
  }
  function limb(p: number[][], w: number, c: string) {
    ctx.strokeStyle = c;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Smooth through the first-order branch points, with smaller shifts of
    // the grain along the outside of a bend. Keep junctions exactly shared.
    for (let i = 1; i < p.length; i++) {
      const a = p[Math.max(0, i - 2)],
        b = p[i - 1],
        d = p[i],
        e = p[Math.min(p.length - 1, i + 1)];
      let x = b[0],
        y = b[1];
      for (let j = 1; j <= 6; j++) {
        const u = j / 6,
          f = u * u * (3 - 2 * u);
        const sample = (k: number) =>
          b[k] +
          (d[k] - b[k]) * f +
          0.409 * u * (1 - u) * ((d[k] - a[k]) * (1 - u) - (e[k] - b[k]) * u);
        const X = sample(0),
          Y = sample(1);
        const ripple =
          Math.sin((x + Y) * 0.41) * 0.045 + Math.cos((x - Y) * 0.091) * 0.116;
        ctx.lineWidth =
          w * (1 - ((i - 1 + u) * 0.941) / p.length) * (1 + ripple);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(X, Y);
        ctx.stroke();
        x = X;
        y = Y;
      }
    }
  }
  function pad(x: number, y: number, width: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((r() - 0.49) * 0.39);
    const points: number[][] = [];
    const lean = r() * 0.213;
    const h = (0.259 + 0.245 * r()) * width;
    for (let j = 0; j < 44; j++) {
      const th = (PI * 2 * j) / 44;
      points.push([
        cos(th) * width * (0.71 + 0.32 * r()),
        sin(th) * h * (0.432 + 0.66 * r()) + lean * width * cos(th),
      ]);
    }
    polygon(points, tone);
    ctx.lineWidth = 0.79;
    ctx.strokeStyle = tone;
    ctx.beginPath();
    for (let i = 0; i < 65; i++) {
      const th = i * 2.398,
        x = cos(th) * width * (0.62 + 0.27 * r()),
        y = sin(th) * h * 0.71 + lean * x;
      const l = 1.06 + width * (0.092 + 0.19 * r());
      for (let a = 0; a < 4; a++) {
        const t = th + 0.57 * (a - 1.61);
        ctx.moveTo(x, y);
        ctx.lineTo(x + l * cos(t), y + l * sin(t));
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  function twigs(x: number, y: number, span: number, sign: number) {
    for (let i = 0; i < 3; i++) {
      const length = span * (0.23 + 0.28 * grain());
      const lift = (grain() - 0.3) * span * 0.37;
      limb(
        [
          [x, y],
          [x + length * 0.61 * sign, y + lift * 0.634 - 2],
          [x + length * sign, y + lift],
        ],
        1 + grain() * 1.13,
        tone,
      );
      pad(x + length * sign, y + lift, span * (0.11 + 0.096 * grain()));
    }
  }
  function crown(x: number, y: number, width: number, sign: number) {
    for (let i = 0; i < 5; i++) {
      const dx = sign * width * (i / 5 - 0.4),
        dy = width * (0.12 - 0.44 * Math.abs(i / 5 - 0.45) + 0.19 * r());
      limb(
        [
          [x, y - 4],
          [x + 0.37 * dx, y + dy * 0.6],
          [x + dx, y + dy],
        ],
        3.78,
        tone,
      );
      pad(x + dx, y + dy, width * (0.214 + 0.169 * r()));
    }
  }
  function pine(x: number, y: number, scale: number, lean: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.transform(1, 0, lean, 1, 0, 0);
    const trunk = [
      [0, 0],
      [21, 71],
      [16, 101],
      [33, 152],
      [72, 185],
      [84, 213],
      [71, 237],
      [94, 293],
      [89, 314],
      [79, 326],
      [95, 355],
    ];
    limb(trunk, 21, tone);
    limb(
      trunk.map(([u, v]) => [u + 4 * (1 - v / 355), v]),
      1.3,
      lit,
    );
    for (let i = 2; i < trunk.length - 1; i++) {
      const [a, b] = trunk[i];
      const sign = i % 2 ? -1 : 1;
      const reach = sign * (0.55 + 0.54 * r()) * (151 - i * 7.39);
      const end = b + 31 * r();
      const sway = grain() * 27 - 15;
      const branch = [
        [a, b],
        [a + reach * 0.18, b + 8 + sway * 0.374],
        [a + reach * 0.419, end - 7 + sway],
        [a + reach * 0.78, end - 11 + sway * 0.48],
        [a + reach, end],
      ];
      limb(branch, 10 - i * 0.37, tone);
      for (const t of [1, 2, 3]) {
        const [u, v] = branch[t];
        const tipX = u + (0.17 + 0.27 * r()) * reach;
        const tipY = v + 7 + r() * 23;
        if (t > 1 || grain() > 0.47) twigs(u, v, 31 + 18 * grain(), sign);
        limb(
          [
            [u, v],
            [u + 0.086 * reach, v + 5],
            [u + 0.139 * reach, tipY - 6],
            [tipX, tipY],
          ],
          3.7,
          tone,
        );
        crown(tipX, tipY, (0.53 + r() * 0.62) * (53 - i * 2.46), sign);
      }
      crown(a + reach, end, 37 + r() * 31, sign);
    }
    crown(95, 355, 80, 1);
    ctx.restore();
  }
  pine(2, 51, side < 0 ? 0.929 : 1.107, side > 0 ? 0.066 : -0.07);
  pine(-172, 151, 1.491, -0.167);
  for (let i = 0; i < 75; i++) {
    const x = r() * 232 - 61;
    pad(x, (203 - x) * 0.273 + 11 * r(), 7 + 14 * r());
  }
  ctx.restore();
}
