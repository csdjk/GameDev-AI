import * as T from "three";
import { PI, sin, cos, random } from "./motion";
import { finish, gold, dark, type Workshop } from "./forge";

function menuki(work: Workshop, x: number, z: number, f: number) {
  // A chasing in low relief. Its inner counter-curve and the lower broken
  // glint should remain distinct when the viewer looks along the hilt.
  const place = (dx: number, y: number, h: number) =>
    new T.Vector3(x + dx, y, z + f * h);
  const plate = new T.Shape();
  plate.moveTo(-0.044, -0.003);
  plate.bezierCurveTo(-0.023, 0.002, -0.021, 0.031, 0.016, 0.022);
  plate.bezierCurveTo(0.035, 0.019, 0.032, 0.006, 0.041, 0.002);
  plate.bezierCurveTo(0.02, -0.025, -0.016, -0.026, -0.044, -0.003);
  const swirl = new T.Shape();
  swirl.moveTo(-0.043, -0.003);
  swirl.bezierCurveTo(-0.021, 0.003, -0.025, 0.024, 0.004, 0.022);
  swirl.bezierCurveTo(0.016, 0.02, 0.017, 0.01, 0.01, 0.008);
  swirl.bezierCurveTo(0.012, 0.014, 0.002, 0.016, -0.002, 0.012);
  swirl.bezierCurveTo(-0.011, 0.007, -0.002, -0.003, 0.013, 0.0);
  swirl.bezierCurveTo(0.027, 0.003, 0.023, 0.015, 0.021, 0.019);
  swirl.bezierCurveTo(0.034, 0.011, 0.036, 0.003, 0.023, -0.007);
  swirl.bezierCurveTo(0.013, -0.015, -0.014, -0.004, -0.015, -0.0);
  swirl.bezierCurveTo(-0.025, -0.004, -0.033, -0.009, -0.043, -0.003);
  const chiselled = (s: T.Shape, c: number, h: number, depth: number) => {
    const g = new T.ExtrudeGeometry(s, {
      depth,
      bevelThickness: 0.00082,
      bevelSize: 0.00058,
      bevelSegments: 2,
      curveSegments: 8,
    });
    if (f < 0) g.rotateY(PI);
    work.add(g.translate(x, 0, z + h * f), c, finish.gold);
  };
  chiselled(plate, 0x563624, -0.004, 0.0045);
  chiselled(swirl, 0xbe873b, 0.00042, 0.00291);
  work.line(
    [
      place(-0.028 * f, -0.009, 0.0009),
      place(-0.012 * f, -0.01, 0.0024),
      place(0.011 * f, -0.014, 0.0016),
      place(0.029 * f, -0.007, 0.0011),
    ],
    0.00149,
    gold,
    finish.gold,
    18,
  );
  work.bead(place(0.003 * f, 0.008, 0.004), 0.00279, gold);
  work.bead(place(0.028 * f, 0.016, 0.003), 0.00257, gold);
}

const pitch = 1.34 / 8;
const first = -0.148;
const waist = (x: number) => 1 - 0.041 * sin((PI * (first - x)) / 1.34);

// Opposite lengths of ito tighten against the edges, then widen and fold
// as they cross each face. Offset the crossing order every other turn.
export function braid(work: Workshop) {
  const { skin, sleeve, bead, line } = work;
  skin(
    36,
    52,
    (u, v) => {
      const x = first + 0.012 - 1.371 * u,
        a = 2 * PI * v,
        w = waist(x);
      return [x, 0.084 * w * sin(a), 0.068 * w * cos(a)];
    },
    0xa00e1a,
    finish.ray,
  );
  const rng = random(2812);
  for (const side of [-1, 1]) {
    for (let i = 1; i < 8; i++) {
      const xc = first - pitch * i;
      // Each node of the red ray skin has its own low, rounded relief.
      for (let j = -6; j <= 6; j++)
        for (let k = -5; k <= 5; k++) {
          const dx = (k + (j % 2) * 0.47 + 0.73 * (rng() - 0.5)) * 0.0092;
          const y = (j + 0.71 * (rng() - 0.5)) * 0.00995;
          if (Math.abs(dx) + Math.abs(y) * 0.727 > 0.055) continue;
          const x = xc + dx,
            w = waist(x),
            r = 0.00414 + 0.00192 * rng();
          const z = 0.068 * w * Math.sqrt(1 - (y / (0.084 * w)) ** 2);
          const c = [0xb41623, 0xc7212a, 0xbc1925, 0xa6151f][
            Math.floor(rng() * 4)
          ];
          const g = new T.SphereGeometry(r, 7, 4, 0, 2 * PI, 0, 1.69)
            .rotateX(side * PI * 0.5)
            .scale(1, 1, 0.237)
            .translate(x, y, side * (z - 0.00014));
          work.add(g, c, finish.ray);
        }
      // A pair of small wave-shaped menuki sit below the braid.
      if (side === 1 ? i === 2 : i === 6) {
        const z = side * (0.068 * waist(xc) + 0.0046);
        menuki(work, xc, z, side);
      }
    }
  }

  for (let i = 0; i < 8; i++)
    for (const side of [-1, 1]) {
      skin(
        80,
        28,
        (u, v) => {
          const a = 2 * PI * u;
          const y = sin(a),
            z = cos(a);
          const front = side * (i % 2 ? 1 : -1) * z;
          const fold = Math.pow(Math.abs(z), 7);
          const upper = v <= 22 / 28;
          const q = upper ? (v * 28) / 22 : ((1 - v) * 28) / 6;
          const across = 0.5 * cos(q * PI);
          const reach =
            Math.sign(y) *
            (1 - Math.pow(1 - Math.min(1, Math.abs(y) / 0.84), 1.55));
          const w = pitch * (0.511 - 0.164 * fold);
          const x =
            first -
            pitch * (i + 0.5) +
            side * 0.25 * pitch * reach +
            across * w;
          const top = Math.sqrt(Math.max(0, sin(q * PI)));
          const cord = upper
            ? (0.0084 +
                0.00079 * cos(12 * PI * across) +
                0.00061 * cos(6 * PI * across)) *
              top
            : -0.0031 * top;
          const crossing = 0.0153 * fold * (0.5 + 0.5 * front);
          const rise = 0.0037 + crossing + 0.0046 * (1 - fold) + cord;
          // Roll the outer ridge over the crossing without exposing the core.
          const tilt = across * front * fold * (0.0068 + 0.0031 * y);
          return [
            x,
            (0.084 * waist(x) + rise + tilt) * y,
            (0.068 * waist(x) + rise + tilt) * z,
          ];
        },
        0x141722,
        finish.braid,
      );
    }
  for (const x of [-0.175, -1.458]) {
    sleeve(x, 0.1, 0.061, 0x171925, 0.811, finish.braid);
    for (let i = -3; i <= 3; i++)
      sleeve(
        x + i * 0.008,
        0.1 + 0.0014 * sin(1.4 * i),
        0.0082,
        0x20202c,
        0.819,
        finish.braid,
      );
  }
  // Folded terminal knot, secured through a metal-lined opening.
  for (const f of [-1, 1]) {
    const x = -1.433;
    const v = (dx: number, y: number, z: number) =>
      new T.Vector3(x + dx, y, z * f);
    bead(v(-0.022, 0, 0.086), 0.03, dark, finish.braid, 1.25, 1, 0.12);
    for (const side of [-1, 1]) {
      const pts = [
        v(0.05, side * 0.035, 0.074),
        v(0.018, 0.017 * side, 0.086),
        v(-0.006, 0.025 * side, 0.093),
        v(-0.046, 0.009 * side, 0.086),
        v(-0.049, 0, 0.082),
      ];
      line(pts, 0.0124, 0x1b1b29, finish.braid, 16);
      line(
        pts.map((p) =>
          p.clone().add(new T.Vector3(0, -side * 0.005, 0.009 * f)),
        ),
        0.0034,
        0x2b2e43,
        finish.braid,
        16,
      );
    }
  }
}
