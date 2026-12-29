import { finish, type Workshop } from "./forge";
import { length, sin, cos, ease } from "./motion";

export function profile(u: number) {
  const tip = Math.min(1, Math.max(0, (u - 0.924) / (1 - 0.924)));
  const back = 0.096 + 0.168 * u * u;
  const width = (0.207 - 0.047 * u) * (1 - Math.pow(tip, 1.81));
  return { back, width, thickness: (0.027 - 0.008 * u) * (1 - tip * tip) };
}

// Undulating heat-treatment line. It follows the edge into the kissaki
// and turns toward the spine near the point. Each band has a real section,
// letting the fine polish survive when viewed outside the custom shader.
function hamon(u: number) {
  const x = length * u;
  const n = sin(x * 31 + 0.38 * cos(22 * x));
  const pool = sin(10.3 * x + 0.8 * cos(3.2 * x));
  return (
    0.767 +
    0.047 * pool +
    0.024 * n +
    0.009 * cos(56 * x) +
    0.007 * sin(89 * x) -
    0.084 * ease(0.923, 0.996, u)
  );
}
export function blade({ skin }: Workshop) {
  // v along the section, relief, display pigment, displacement by the hamon
  const bands = [
    // Symmetric roof at the mune, a narrow shinogi and a broad black ji.
    [0, 0, 0x495160],
    [0.044, 0.702, 0x232835],
    [0.05, 0.713, 0x141a25],
    [0.127, 0.812, 0x171e2b],
    [0.227, 0.966, 0x2c3443],
    [0.248, 1, 0x59616e],
    [0.255, 0.997, 0x070a12],
    [0.311, 0.948, 0x060810],
    [0.58, 0.68, 0x0a0f1b, 0.55],
    [0.72, 0.548, 0x171e2a, 1],
    [0.762, 0.502, 0x414954, 1],
    [0.77, 0.488, 0x252c39, 1],
    [0.805, 0.451, 0x141b28, 0.85],
    [0.883, 0.334, 0x2f3745],
    [0.936, 0.203, 0x475460],
    [0.958, 0.142, 0x8598a6],
    [0.973, 0.091, 0xb6ccdd],
    [0.987, 0.053, 0xf9feff],
    [1, 0, 0],
  ];
  const station = (u: number, i: number) => {
    const [v, z, , wave = 0] = bands[i];
    const border = 0.918 + 0.022 * (1 - v);
    const u1 =
      u >= 1 - 1e-10
        ? 1
        : u <= 0.918
          ? (u / 0.918) * border
          : border + ((u - 0.918) / 0.082) * (1 - border);
    const { back, width, thickness } = profile(u1);
    const offset = (hamon(u1) - 0.767) * wave;
    return {
      x: length * u1,
      y: back - width * (v + offset),
      z: thickness * (z - offset * 0.978),
    };
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < bands.length - 1; i++) {
      const tone = bands[i][2];
      for (const end of [false, true]) {
        const panel = skin(
          end ? 58 : 328,
          1,
          (s, j) => {
            const u = end ? 0.918 + s * 0.082 : s * 0.918;
            const p = station(u, i + (side === 1 ? 1 - j : j));
            return [p.x, p.y, side * p.z];
          },
          tone,
          finish.steel,
        );
        if (end) {
          const a = panel.attributes.lacquer;
          for (let j = 0; j < a.count; j++)
            a.setXYZ(
              j,
              a.getX(j) + 0.005,
              a.getY(j) + 0.008,
              a.getZ(j) + 0.012,
            );
        }
      }
    }
  }
}
