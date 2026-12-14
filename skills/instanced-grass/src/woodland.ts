import * as T from "three";
import {
  maxTrees,
  meadowCount,
  ridgeCount,
  type FieldValues,
} from "./field-controls";
import { randomStream, terrainHeight } from "./landscape";

// World identities never depend on frustum order, LOD or the current climate.
export function woodland(count: number) {
  const random = randomStream(2183);
  function sapling(x: number, z: number, size: number, species: number) {
    const base = new T.Vector3(x, terrainHeight(x, z) - 0.045, z);
    return {
      base,
      size,
      species,
      height: size,
      rotation: random() * Math.PI * 2,
      girth: 0.84 + random() * 0.27,
      seed: random(),
      phase: 0,
    };
  }
  const stems = [
    sapling(-5.1, -5.8, 4.9, 0),
    sapling(7.3, -11.8, 4.3, 1),
    sapling(-7.96, -6.82, 4.18, 1),
    sapling(-10.35, -8.48, 5.44, 0),
  ];
  // Pockets on the shoulders of the hills, rather than rows along the view.
  // Separate rear stands keep the reverse orbit populated as well.
  const pockets = [
    [-13, -15, 6, 0],
    [17, -23, 8, 1],
    [-28, -31, 10, 0],
    [28, -45, 13, 2],
    [-19, -57, 14, 2],
    [42, -14, 12, 1],
    [-43, -8, 16, 1],
    [19, -71, 10, 2],
    [-22, 15, 10, 0],
    [25, 16, 11, 1],
    [-8, 35, 12, 2],
    [54, 17, 12, 2],
    [-48, -52, 16, 2],
    [49, -55, 15, 0],
    [34, 43, 16, 0],
    [-39, 37, 13, 1],
  ];
  const thickets = [
    [-8, -5, 5, 0],
    [10, -8, 6, 1],
    [-8, -22, 7, 1],
    [9, -30, 8, 0],
    [-9, 9, 7, 1],
    [9, 10, 7, 0],
    [5, 21, 10, 2],
    [-14, -35, 10, 2],
  ];
  for (let i = stems.length; i < maxTrees - ridgeCount; i++) {
    if (i === meadowCount || i === meadowCount + 1) {
      stems.push(
        i === meadowCount
          ? sapling(-3.4, -0.6, 5.37, 1)
          : sapling(4.35, -2.6, 4.82, 0),
      );
      continue;
    }
    for (let attempt = 0; attempt < 512; attempt++) {
      const near = i >= meadowCount && attempt < 28 && random() < 0.76;
      const group = near ? thickets : pockets;
      const [cx, cz, r, kind] = group[Math.floor(random() * group.length)];
      const a = random() * Math.PI * 2,
        reach = r * Math.pow(random(), 0.69);
      const x = cx + Math.cos(a) * reach,
        z = cz + Math.sin(a) * reach;
      if (
        x * x + z * z < 24 ||
        (Math.abs(x) < (near ? 2.8 : 6.5) && Math.abs(z) < 42)
      )
        continue;
      const species = random() < 0.76 ? kind : Math.floor(random() * 3);
      const size = (2.9 + random() * 3.1) * (species === 2 ? 1.23 : 1);
      if (
        stems.some(
          (t) =>
            (x - t.base.x) ** 2 + (z - t.base.z) ** 2 <
            (0.29 * (size + t.size)) ** 2,
        )
      )
        continue;
      stems.push(sapling(x, z, size, species));
      break;
    }
  }
  // Cluster satellites around established ridge trees, keeping sight lines
  // open in the central valley. Test against the full layout, not only the
  // current climate, so later thickets never grow through a satellite.
  const ridgeStart = stems.length;
  const parents = stems
    .slice(0, meadowCount)
    .filter(
      ({ base }) =>
        Math.abs(base.x) > 12 && Math.abs(base.z) > 18 && Math.abs(base.z) < 67,
    );
  for (let n = 0; n < ridgeCount; n++) {
    const parent = parents[(Math.floor(n / 4) * 13) % parents.length];
    for (let trial = 0; trial < 64; trial++) {
      const a = random() * Math.PI * 2,
        r = 2.55 + random() * 4.9 + trial * 0.16;
      const x = parent.base.x + Math.sin(a) * r,
        z = parent.base.z + Math.cos(a) * r;
      if (Math.abs(x) < 9 || Math.hypot(x, z) < 24) continue;
      const h = parent.size * (0.54 + random() * 0.52);
      if (
        stems.some(
          (t) =>
            (x - t.base.x) ** 2 + (z - t.base.z) ** 2 <
            (0.24 * (h + t.size)) ** 2,
        )
      )
        continue;
      stems.push(sapling(x, z, h, random() < 0.8 ? parent.species : 0));
      break;
    }
  }
  stems.splice(meadowCount, 0, ...stems.splice(ridgeStart));
  if (stems.length !== maxTrees)
    throw Error("Forest layout cannot fit the tree budget");
  const trees = Object.assign(new T.Group(), {
    count,
    stems,
    scaleFactor: 1,
    pending: new Uint8Array(maxTrees),
  });
  trees.name = "Meadow woodland";
  return trees;
}
export type Woodland = ReturnType<typeof woodland>;

export const falloutTime = (seed: number, k: number) =>
  0.43 + 0.21 * k + 0.07 * seed;

export function falloutTarget(
  target: T.Vector2,
  tree: Woodland["stems"][number],
  k: number,
  wind: T.Vector2,
  force: number,
) {
  const bias = Math.min(1, force),
    a = tree.seed * 6.28 + k * 2.4;
  return target.set(
    tree.base.x + tree.height * (0.56 * Math.cos(a) + 0.42 * wind.x * bias),
    tree.base.z + tree.height * (0.56 * Math.sin(a) + 0.42 * wind.y * bias),
  );
}
const target = new T.Vector2();

// Advance alongside the field's fixed clock, even when a tree is offscreen.
// Only two discrete fallout events per crown; spent stems cannot relight.
export function advanceWood(
  forest: Woodland,
  dt: number,
  v: FieldValues,
  wind: T.Vector2,
  force: number,
  hot: (x: number, z: number) => boolean,
  drop: (x: number, z: number) => void,
) {
  let active = false,
    pending = false;
  for (let i = 0; i < forest.count; i++) {
    const tree = forest.stems[i],
      {
        base: { x, z },
        height,
        phase,
        seed,
      } = tree;
    if (phase >= 1) continue;
    if (!phase) {
      if (
        !v.fireSpread ||
        !(
          hot(x, z) ||
          hot(x + 0.32, z) ||
          hot(x - 0.32, z) ||
          hot(x, z + 0.32) ||
          hot(x, z - 0.32)
        )
      )
        continue;
    }
    const next = (tree.phase = Math.min(1, phase + dt / v.fireTreeTime));
    if (next < 1) active = true;
    if (!v.fireSpread) continue;
    for (let k = 0; k < 2; k++) {
      const when = falloutTime(seed, k);
      if (phase >= when || next < when) continue;
      const bias = Math.min(1, force * v.fireWind);
      const dx = wind.x * bias * 0.46,
        dz = wind.y * bias * 0.46;
      falloutTarget(target, tree, k, wind, bias);
      drop(target.x, target.y);
      // Only overlapping crowns can pass a pulse without a grass cell.
      for (let j = 0; j < forest.count; j++) {
        const other = forest.stems[j];
        if (other.phase) continue;
        const reach = (height + other.height) * 0.381 * v.canopyFill;
        if (
          (other.base.x - x - dx) ** 2 + (other.base.z - z - dz) ** 2 <
            reach * reach &&
          Math.abs(
            other.base.y + other.height * 0.65 - tree.base.y - height * 0.65,
          ) <
            reach * 0.63
        ) {
          forest.pending[j] = 1;
          pending = true;
        }
      }
    }
  }
  // A newly lit neighbour starts on the next tick regardless of draw order.
  if (pending)
    for (let j = 0; j < forest.count; j++) {
      if (forest.pending[j] && !forest.stems[j].phase)
        forest.stems[j].phase = 0.001;
      forest.pending[j] = 0;
    }
  return active || pending;
}
