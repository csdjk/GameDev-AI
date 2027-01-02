import * as T from "three";
import { clamp, ease, random } from "../../tide-cut/src/motion";
import type { FlashSettings, Performer } from "./index";
import { BLADE, spineY } from "./katana";
import type { Ink } from "./strokes";

type Knot = [number, number, number];
const { sin, cos, max, min } = Math;

// A discharge follows a stable set of turns. Short filaments split off
// those very same moving samples, never detached screen-space scratches.
function channel(rand: () => number, points: Knot[], scale: number) {
  const path = points.map(p => new T.Vector3(...p));
  const samples = [];
  let distance = 0;
  for (let i = 1; i < path.length; ++i) {
    const a = path[i - 1],
      b = path[i],
      length = a.distanceTo(b);
    const steps = Math.max(2, Math.ceil(length / (0.112 * scale)));
    for (let k = i === 1 ? 0 : 1; k <= steps; ++k) {
      const q = k / steps;
      const rest = new T.Vector3().lerpVectors(a, b, q);
      const bite = sin(q * Math.PI) * scale;
      rest.y += (rand() - 0.5) * bite * 0.093;
      rest.x += (rand() - 0.5) * bite * 0.057;
      rest.z += (rand() - 0.5) * bite * 0.136;
      samples.push({
        rest,
        p: new T.Vector3(),
        s: distance + length * q,
        phase: rand() * 6.28,
        r: 0.55 + 0.83 * rand(),
      });
    }
    distance += length;
  }
  for (const sample of samples) sample.s /= distance;
  return { samples, distance };
}

export function storm(ink: Ink, settings: FlashSettings, performer: Performer) {
  const rand = random(713);
  const point = new T.Vector3();
  const paths: ((f: number, guard: T.Vector3) => void)[] = [];
  const tip = new T.Vector3(),
    drift = new T.Vector3();
  function bolt(
    start: number,
    peak: number,
    end: number,
    radius: number,
    pts: Knot[],
    forks: number,
    gold = 0,
    anchor: "guard" | "point" | "world" = "world",
  ) {
    const phase = rand() * 6.28;
    const { samples } = channel(rand, pts, anchor === "world" ? 0.94 : 0.48);
    const branches = Array.from({ length: Math.ceil(forks * 1.6) }, (_, j) => {
      const i = Math.round((samples.length - 1) * (0.14 + 0.72 * rand()));
      const d = new T.Vector3().subVectors(samples[i + 1].rest, samples[i - 1].rest).normalize();
      const sign = rand() > 0.5 ? 1 : -1;
      const l = (0.31 + 0.58 * rand()) * (anchor === "world" ? 1 : 0.47);
      const x = l * (0.72 * d.x + sign * 0.78 * d.y),
        y = l * (0.72 * d.y - sign * 0.78 * d.x);
      const z = l * (rand() - 0.5);
      const off = channel(
        rand,
        [
          [0, 0, 0],
          [x * 0.41, y * 0.48, z * 0.28],
          [x * 0.36 - y * 0.14, y * 0.4 + x * 0.16, z * 0.51],
          [x, y, z],
        ],
        0.42,
      );
      return {
        parent: samples[i],
        points: off.samples,
        strength: 0.48 + rand() * 0.36,
        gate: (j + 0.5) / forks,
        angle: rand() * 6.28,
      };
    });
    paths.push((f, guard) => {
      if (f <= start || f >= end) return;
      const t = f - start;
      const front = clamp(t / (peak - start));
      const fall = ease(peak, end, f);
      const envelope = (1 - fall) * (0.87 + 0.13 * sin(phase + 1.64 * t));
      const w = radius * settings.boltWidth;
      const move = anchor === "world" ? 0.074 : 0.027;
      const flicker = 0.62 + 0.38 * cos(phase + t * 1.92);
      for (let i = 0; i < samples.length; i++) {
        const { rest, p, s, r, phase: offset } = samples[i];
        const m = move * min(1, s * 7, (1 - s) * 6);
        // Large turns slide together while fine ionised tips oscillate faster.
        p.copy(rest);
        if (anchor === "guard") p.add(guard);
        if (anchor === "point") p.add(point);
        p.y += m * (sin(14 * s - 0.46 * t + phase) + 0.41 * sin(offset + 0.98 * t));
        p.x += m * (0.62 * cos(17 * s - 0.43 * t) + 0.35 * cos(offset + 1.2 * t));
        p.z += m * (0.55 * sin(22 * s + phase - 0.42 * t) + 0.5 * cos(offset + 1.23 * t));
        p.y = max(0.016, p.y);
        const live = ease(-0.06, 0.07, front - s) * (1 - ease(0.13 + 0.92 * s, 0.69 + 0.44 * s, fall));
        const taper = 1 - 0.81 * ease(0.64, 1, s);
        const flash = 0.74 + 0.16 * cos(23 * s + phase - 1.3 * t) + 0.33 * flicker;
        ink.point(
          p,
          w * r * taper * (0.4 + 0.6 * live) * (1 - 0.62 * fall),
          envelope * live * flash,
          gold,
          i === 0,
        );
      }
      for (const b of branches) {
        const density = clamp((settings.branches - b.gate) * max(1, forks) + 0.5);
        const power =
          density * envelope * ease(0.01, 0.22, front - b.parent.s) * (0.71 + 0.28 * sin(b.angle + t * 1.36));
        if (power < 0.025) continue;
        for (let i = 0; i < b.points.length; i++) {
          const { rest, s, phase: offset } = b.points[i];
          drift.copy(rest).multiplyScalar(0.84 + 0.16 * cos(t * 0.56 + b.angle));
          tip.copy(b.parent.p).add(drift);
          tip.y = max(0.018, tip.y + s * 0.05 * sin(offset + t));
          tip.z += 0.071 * s * cos(s * 6 + phase + t * 0.63);
          ink.point(tip, w * b.strength * (1 - 0.92 * s), power * (1 - 0.66 * s), gold, i === 0);
        }
      }
    });
  }

  // Small discharges migrate from the loosened guard to the rear foot.
  const wind: Knot[] = [
    [0, 0, 0],
    [0.17, 0.015, 0.01],
    [0.24, 0.13, 0.04],
    [0.31, 0.088, 0.03],
    [0.52, 0.14, 0],
    [0.68, 0.16, 0.02],
  ];
  bolt(34.9, 36, 39, 0.015, wind, 1, 0.86, "guard");
  bolt(
    39,
    41.7,
    48,
    0.019,
    [
      [0, 0, 0],
      [0.12, 0.08, 0.03],
      [0.26, 0.04, 0.15],
      [0.31, 0.16, 0.21],
      [0.67, 0.25, 0.12],
      [0.59, 0.34, 0.08],
      [0.88, 0.37, -0.02],
    ],
    3,
    0,
    "guard",
  );
  bolt(
    45,
    47,
    52,
    0.018,
    [
      [0, 0, 0],
      [-0.21, -0.02, 0.04],
      [-0.34, -0.18, 0.18],
      [-0.33, -0.11, 0.2],
      [-0.46, -0.12, 0.34],
      [-0.57, -0.38, 0.41],
    ],
    2,
    0,
    "guard",
  );
  bolt(
    48,
    50.5,
    58,
    0.024,
    [
      [0, 0, 0],
      [0.17, 0.05, 0.08],
      [0.28, 0.21, 0.04],
      [0.35, 0.17, -0.03],
      [0.73, 0.28, -0.06],
      [0.81, 0.24, 0],
      [1.1, 0.31, 0.06],
    ],
    2,
    0,
    "guard",
  );
  bolt(
    49,
    52,
    59,
    0.023,
    [
      [2.62, 0.85, 0.01],
      [3.11, 0.57, 0.09],
      [3.27, 0.69, 0.12],
      [3.32, 0.45, 0.21],
      [3.72, 0.31, 0.23],
      [3.78, 0.04, 0.23],
      [4.37, 0.02, 0.42],
    ],
    3,
  );
  bolt(
    52,
    55.7,
    61,
    0.027,
    [
      [3.85, 0.07, -0.12],
      [3.71, 0.34, -0.24],
      [3.94, 0.53, -0.41],
      [3.68, 0.66, -0.52],
      [3.7, 0.94, -0.58],
      [3.17, 1.54, -0.56],
      [2.76, 1.43, -0.66],
      [2.83, 1.61, -0.66],
      [2.33, 1.85, -0.71],
    ],
    4,
  );
  bolt(
    54,
    55,
    59,
    0.019,
    [
      [2.68, 0.67, 0.08],
      [2.3, 0.4, 0.18],
      [2.38, 0.31, 0.18],
      [1.97, 0.055, 0.21],
      [1.19, 0.025, 0.6],
    ],
    2,
  );
  // The flash trails behind the body. The high and low paths have different
  // propagation times, leaving a clear channel for the straight cut.
  bolt(
    56.9,
    59.4,
    67,
    0.045,
    [
      [3.84, 0.04, -0.09],
      [4.38, 0.51, -0.16],
      [4.12, 0.55, -0.2],
      [4.71, 1.36, -0.4],
      [4.28, 1.22, -0.51],
      [4.35, 1.85, -0.6],
      [3.94, 2.03, -0.66],
      [4.27, 2.94, -0.82],
    ],
    6,
  );
  bolt(
    57.3,
    60.2,
    65.4,
    0.032,
    [
      [3.8, 0.2, -0.34],
      [3.26, 1.01, -0.85],
      [3.42, 1.42, -1],
      [2.73, 1.69, -1.12],
      [2.84, 2.12, -1.18],
      [2.11, 2.71, -1.38],
      [2.18, 3.15, -1.45],
    ],
    3,
    0.91,
  );
  bolt(
    58.1,
    63.6,
    72,
    0.056,
    [
      [4.12, 1.11, -0.44],
      [3.46, 1.78, -0.54],
      [3.21, 1.67, -0.82],
      [2.42, 2.44, -1.11],
      [2.51, 2.11, -1.19],
      [1.79, 2.28, -1.23],
      [0.68, 1.77, -1.14],
      [0.92, 2.15, -1.04],
      [0.18, 1.86, -0.83],
      [-0.72, 2.21, -0.79],
      [-0.56, 2.05, -0.83],
      [-1.27, 1.94, -0.72],
      [-2.24, 1.54, -0.43],
    ],
    9,
  );
  bolt(
    59.2,
    63.4,
    70.4,
    0.041,
    [
      [3.98, 0.24, -0.26],
      [2.83, 0.13, 0.06],
      [2.49, 0.57, 0.41],
      [1.72, 0.17, 0.52],
      [1.83, 0.38, 0.56],
      [0.94, 0.079, 0.69],
      [0.44, 0.48, 0.68],
      [0.28, 0.32, 0.72],
      [-0.49, 0.55, 0.75],
      [-0.92, 0.27, 0.98],
      [-1.83, 0.42, 0.85],
    ],
    5,
    0.09,
  );
  bolt(
    58.9,
    63.2,
    68.2,
    0.049,
    [
      [3.71, 0.4, 0.38],
      [3.17, 0.93, 0.05],
      [2.81, 0.74, 0.07],
      [2.35, 1.11, 0.19],
      [2.44, 0.79, 0.23],
      [1.84, 0.98, 0.48],
      [1.42, 0.82, 0.42],
      [0.97, 1.29, 0.68],
      [1.06, 1.04, 0.73],
      [0.17, 1.22, 0.91],
      [-0.41, 0.72, 0.92],
      [-1.25, 0.62, 0.92],
      [-1.09, 0.41, 0.89],
      [-2.22, 0.47, 1.03],
    ],
    7,
  );
  bolt(
    60.6,
    63.8,
    69.3,
    0.021,
    [
      [-0.78, 1.19, 0.57],
      [0.04, 1.29, 0.29],
      [0.57, 1.02, 0.24],
      [1.28, 1.25, 0.13],
      [1.41, 1.14, 0.15],
      [2.76, 1.33, 0.09],
      [3.57, 1.1, -0.08],
    ],
    4,
    0.95,
  );
  bolt(
    64.4,
    67.8,
    74,
    0.03,
    [
      [-2.87, 1.64, -0.37],
      [-2.5, 2.05, 0.03],
      [-2.85, 2.14, 0.22],
      [-2.32, 2.54, 0.27],
      [-3.58, 2.48, 0.28],
      [-3.94, 2.72, 0.15],
      [-5.42, 2.29, -0.02],
      [-5.71, 1.95, -0.07],
      [-6.25, 1.87, -0.11],
    ],
    6,
  );
  bolt(
    64,
    67,
    75.7,
    0.03,
    [
      [-5.95, 0.08, 0.1],
      [-5.35, 0.21, 0.58],
      [-5.11, 0.54, 0.95],
      [-4.43, 0.45, 1.11],
      [-4.03, 0.67, 1.07],
      [-3, 0.51, 0.88],
      [-3.46, 0.08, 0.69],
    ],
    3,
  );
  bolt(
    62,
    65.4,
    72.1,
    0.021,
    [
      [1.25, 2.1, -0.4],
      [0.31, 2.89, -0.7],
      [0.1, 2.46, -0.84],
      [-1.24, 3.21, -0.86],
      [-0.88, 2.91, -0.82],
      [-2.96, 3.32, -0.66],
    ],
    3,
  );
  bolt(
    65.1,
    68,
    80,
    0.034,
    [
      [3.31, 0.07, -0.13],
      [2.8, 0.59, -0.27],
      [2.3, 0.52, -0.5],
      [2.45, 0.82, -0.48],
      [1.48, 0.57, -0.53],
      [0.96, 1.11, -0.57],
      [0.2, 0.73, -0.58],
      [0.38, 0.57, -0.59],
      [-1.24, 0.43, -0.36],
      [-2.28, 0.09, -0.1],
    ],
    6,
  );
  bolt(
    69,
    73.1,
    82,
    0.029,
    [
      [-5.22, 0.05, 0.5],
      [-4.12, 0.09, 0.64],
      [-3.39, 0.49, 0.55],
      [-2.74, 0.27, 0.5],
      [-2.39, 0.72, 0.67],
      [-1.44, 0.49, 0.53],
      [0.1, 0.76, 0.56],
      [-0.46, 0.45, 0.53],
      [0.59, 0.19, 0.23],
      [1.86, 0.044, 0.16],
    ],
    4,
  );
  bolt(
    75,
    78,
    85,
    0.019,
    [
      [2.36, 0.02, -0.4],
      [1.77, 0.19, -0.27],
      [1.54, 0.09, -0.12],
      [0.86, 0.23, 0.12],
      [0.7, 0.05, 0.09],
      [-0.94, 0.025, 0.34],
    ],
    2,
  );
  bolt(
    79,
    81,
    88,
    0.014,
    [
      [-4.93, 0.013, 0.57],
      [-4.22, 0.167, 0.4],
      [-3.72, 0.083, 0.47],
      [-3.52, 0.216, 0.53],
      [-3.05, 0.03, 0.41],
    ],
    1,
  );
  bolt(110, 111.6, 115, 0.013, wind, 1, 0.45, "guard");

  // A short branch clings to the moving tip until the arm crosses the chest.
  bolt(
    60.2,
    61.7,
    63.36,
    0.028,
    [
      [0, 0, 0],
      [-0.19, -0.11, 0.08],
      [-0.46, -0.065, 0.15],
      [-0.38, -0.155, 0.18],
      [-0.77, -0.23, 0.28],
      [-0.91, -0.18, 0.35],
      [-1.17, -0.31, 0.44],
    ],
    3,
    0,
    "point",
  );
  bolt(
    60.5,
    61.5,
    62.94,
    0.021,
    [
      [0, 0, 0],
      [-0.25, 0.17, 0],
      [-0.49, 0.15, 0.06],
      [-0.46, 0.29, 0.16],
      [-0.83, 0.32, 0.11],
    ],
    2,
    0.09,
    "point",
  );
  const refined = returningCurrent(ink, settings);
  return (frame: number, guard: T.Vector3) => {
    // Both takes keep the small guard sparks at release and re-sheathing.
    if (settings.style !== "original" && frame >= 39 && frame < 88) return refined(frame, guard);
    point.set(BLADE, spineY(1), 0).applyMatrix4(performer.blade.matrixWorld);
    for (const path of paths) path(frame, guard);
  };
}

// Time is measured along each stroke, not across the whole picture. Every
// point ignites and decays locally, including the roots of secondary sparks.
function returningCurrent(ink: Ink, settings: FlashSettings) {
  const rand = random(397);
  const paths: ((frame: number, guard: T.Vector3) => void)[] = [];
  const tip = new T.Vector3();

  function trace(
    kind: "gather" | "kick" | "leader" | "floor",
    start: number, travel: number, life: number, width: number, forks: number, knots: Knot[],
  ) {
    const gather = kind === "gather", floor = kind === "floor", leader = kind === "leader";
    const { samples } = channel(rand, knots, gather ? 0.56 : 1.08);
    const branches = Array.from({ length: Math.ceil(forks * 1.6) }, (_, i) => {
      // Interleave the roots so the density control fills the entire path.
      const u = 0.1 + 0.8 * ((0.38 + i * 0.618) % 1);
      const index = Math.round((samples.length - 1) * u);
      const parent = samples[index];
      const d = new T.Vector3().subVectors(samples[index + 1].rest, samples[index - 1].rest).normalize();
      const side = i % 2 ? -1 : 1;
      const length = (0.57 + 0.63 * rand()) * (leader ? 1.14 : gather ? 0.36 : 0.75);
      const x = (d.x * 0.62 + side * d.y * 0.74) * length;
      const y = floor ? 0.035 : (d.y * 0.62 - side * d.x * 0.74) * length;
      const z = floor ? side * length : (rand() - 0.5) * length;
      const fork = channel(rand, [
        [0, 0, 0], [0.48 * x, 0.35 * y, 0.45 * z],
        [0.39 * x + 0.18 * y, 0.52 * y, 0.39 * z], [x, y, z],
      ], gather ? 0.32 : 0.58);
      return { parent, points: fork.samples, delay: 0.08 + 0.34 * rand(), power: 0.44 + rand() * 0.35 };
    });
    paths.push((frame, guard) => {
      const time = frame - start;
      if (time <= 0 || time >= travel + life) return;
      const radius = width * settings.boltWidth;
      const reach = gather ? 1 - 0.78 * ease(travel * 0.64, travel + life, time) : 1;
      for (let i = 0; i < samples.length; i++) {
        const { p, rest, s, r, phase } = samples[i];
        const age = time - travel * s;
        const fade = 1 - ease(life * (0.28 + 0.09 * sin(phase)), life, age);
        const pulse = ease(-0.04, 0.24, age) * fade;
        const movement = (gather ? 0.016 : 0.027) * min(1, 9 * s, 8 * (1 - s));
        p.copy(rest);
        if (gather) p.multiplyScalar(reach).add(guard);
        p.x += movement * cos(phase + time * 0.94);
        p.y = max(0.017, p.y + movement * sin(phase + time * 1.2));
        p.z += movement * sin(25 * s - time);
        const edge = (0.3 + 0.7 * ease(0, 0.06, s)) * (1 - 0.86 * ease(0.92, 1, s));
        const taper = leader ? 0.84 + 0.29 * cos(38 * s - time * 0.65) + 0.13 * sin(77 * s) : 1;
        const nib = (0.52 + 0.43 * r + 0.19 * sin(31 * s - time)) * (0.35 + 0.65 * pulse) * taper;
        const power = pulse * (leader ? 1.05 : floor ? 0.72 : 0.98) * (1.18 - 0.44 * ease(0, life, age));
        ink.point(p, radius * edge * nib, power, 0, i === 0);
      }
      for (let i = 0; i < branches.length; i++) {
        const density = clamp(settings.branches * forks - i);
        if (!density) break;
        const b = branches[i];
        const age = time - travel * b.parent.s - b.delay;
        const span = min(life * 0.8, leader ? 3.65 : 2.9);
        if (age <= 0 || age >= span) continue;
        const live = density * b.power * (1 - ease(span * 0.27, span, age));
        for (let j = 0; j < b.points.length; j++) {
          const { s, rest, phase } = b.points[j];
          tip.copy(b.parent.p).addScaledVector(rest, reach);
          tip.y = max(0.018, tip.y + s * 0.025 * sin(age + phase));
          const light = live * ease(0, 0.23, age - s * span * 0.31);
          ink.point(tip, radius * (0.49 - 0.43 * s), light * (1 - 0.5 * s), 0, j === 0);
        }
      }
    });
  }

  // Offsets run from the surroundings into the mouth of the scabbard.
  // The last three strands pinch shut before the foot breaks contact.
  trace("gather", 39, 2.9, 3.2, 0.016, 2, [
    [1.14, 0.43, -0.12], [0.78, 0.23, -0.04], [0.8, 0.34, 0], [0.37, 0.12, 0.03],
    [0.4, 0.2, 0.05], [0, 0, 0.05],
  ]);
  trace("gather", 43.1, 3.4, 3.1, 0.017, 2, [
    [-1.4, -0.78, 0.52], [-0.83, -0.69, 0.43], [-0.9, -0.59, 0.34],
    [-0.44, -0.24, 0.26], [-0.51, -0.21, 0.24], [0, 0, 0.05],
  ]);
  trace("gather", 46.3, 5.4, 3.8, 0.026, 4, [
    [1.95, -0.72, 0.1], [1.33, -0.67, -0.06], [1.11, -0.18, -0.1], [1.32, -0.21, -0.04],
    [0.86, 0.57, -0.24], [0.87, 0.32, -0.14], [0.5, 0.44, 0.08], [0.56, 0.33, 0.09], [0, 0, 0.06],
  ]);
  trace("gather", 47.6, 4.9, 3.2, 0.022, 3, [
    [-1.84, -0.7, 0.66], [-1.08, -0.59, 0.53], [-1.26, -0.43, 0.4],
    [-0.64, -0.38, 0.26], [-0.78, -0.17, 0.21], [-0.4, -0.2, 0.16], [0, 0, 0.05],
  ]);
  trace("gather", 48.7, 4.4, 2.9, 0.024, 3, [
    [1.7, 1.13, -0.61], [1.06, 0.93, -0.4], [1.24, 0.79, -0.23],
    [0.61, 0.66, -0.17], [0.72, 0.56, -0.08], [0.28, 0.23, 0.09], [0, 0, 0.05],
  ]);
  // One last spark runs from the guard to the braced heel on release.
  trace("kick", 56.55, 0.73, 2.1, 0.033, 4, [
    [2.6, 0.75, 0.045], [3.02, 1.02, 0.12], [2.95, 0.87, 0.13], [3.52, 1.19, 0.17],
    [3.34, 0.94, 0.19], [3.94, 0.5, 0.15], [3.68, 0.53, 0.14], [3.89, 0.04, -0.09],
  ]);
  trace("kick", 57, 1.6, 2.3, 0.037, 4, [
    [3.88, 0.035, -0.1], [4.46, 0.52, -0.12], [4.13, 0.48, -0.28],
    [4.58, 1.34, -0.41], [4.18, 1.16, -0.51], [4.24, 1.85, -0.68], [3.8, 2.52, -0.8],
  ]);
  // The main stroke climbs above the cut only after contact. A slower
  // surface wave follows the dash, passing behind the foot of the target.
  trace("leader", 60.55, 3.7, 5.4, 0.068, 15, [
    [3.88, 0.035, -0.1], [4.59, 0.83, -0.23], [4.18, 0.69, -0.39],
    [4.33, 1.62, -0.5], [4.02, 1.41, -0.62], [3.45, 2.77, -0.94], [3.33, 2.31, -0.99],
    [2.39, 2.63, -1.19], [2.04, 2.43, -1.2], [0.97, 2.74, -1.15], [1.25, 2.22, -1.1],
    [-0.65, 2.93, -1.03], [-0.56, 2.68, -1.06], [-1.93, 2.36, -0.94],
    [-1.51, 2.79, -0.85], [-2.32, 2.63, -0.66], [-3.25, 2.02, -0.58],
    [-3.1, 2.32, -0.52], [-4.17, 2.1, -0.4], [-5.58, 1.29, -0.22],
  ]);
  trace("floor", 61.9, 7.2, 5.6, 0.036, 10, [
    [3.88, 0.03, -0.1], [2.98, 0.3, -0.26], [3.17, 0.025, -0.02], [2.5, 0.068, 0.1],
    [1.75, 0.38, 0.26], [1.92, 0.04, -0.06], [0.26, 0.19, -0.65], [0.58, 0.03, -0.22],
    [-0.86, 0.17, -0.43], [-1.87, 0.026, -0.4], [-2.91, 0.33, 0.18], [-2.71, 0.06, 0.45],
    [-4.03, 0.11, 0.55], [-4.53, 0.38, 0.14], [-4.37, 0.07, 0.36], [-6.14, 0.035, 0.26],
  ]);
  trace("floor", 69.2, 6.3, 4.5, 0.016, 5, [
    [0.71, 0.024, 0.58], [-0.2, 0.14, 0.86], [0.07, 0.034, 1.06], [-1.39, 0.022, 0.91],
    [-2.76, 0.21, 0.87], [-2.43, 0.06, 1.17], [-3.94, 0.028, 0.92],
  ]);
  return (frame: number, guard: T.Vector3) => {
    for (const path of paths) path(frame, guard);
  };
}
