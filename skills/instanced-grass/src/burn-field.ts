import * as T from "three";
import { advanceWood, type Woodland } from "./woodland";
import { terrainHeight } from "./landscape";
import type { FieldValues } from "./field-controls";

// Sparse, world-locked cells. Only the visible window is uploaded. Walking
// away never drags a patch along, and no simulation step visits a grass mesh.
const size = 192,
  scale = 5,
  capacity = 4096,
  tick = 1 / 15;
const offsets = [1, 0, 0, 1, -1, 0, 0, -1, 1, 1, -1, 1, -1, -1, 1, -1];
const keyOf = (x: number, z: number) => x + 16777216 * z;
const noise = (x: number, z: number) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

class Cell {
  x = 0;
  z = 0;
  y = 0;
  seed = 0;
  burn = 0;
  wait = 0;
  reach = 0;
  char = 0;
  cut = 0;
  heat = 0;
}
export type Patch = Readonly<Cell>;

export function burnField(forest: Woodland) {
  let burningWood = false, previousCount = forest.count;
  const data = new Uint8Array(size * size * 4);
  const map = new T.DataTexture(data, size, size);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const window = new T.Vector4(0, 0, scale / size, 0);
  const warmth = new T.Vector4(0, 0, 0, 0);
  const cells = new Map<number, Cell>();
  const pool: Cell[] = [];
  let elapsed = 0,
    dirty = false;
  const lit: Patch[] = [];
  let swept = false;

  function visit(x: number, z: number, reach: number, wait: number, cut: boolean) {
    const key = keyOf(x, z);
    let c = cells.get(key);
    if (!c) {
      if (cells.size >= (wait === 0 ? capacity : capacity - 128)) return false;
      c = pool.pop() ?? new Cell();
      c.x = x;
      c.z = z;
      c.y = terrainHeight(x / scale, z / scale);
      c.seed = noise(x, z);
      cells.set(key, c);
    }
    const fresh = cut && c.cut < 0.65 && c.char < 0.5;
    if (cut) c.cut = 1;
    if (reach > 0 && !c.burn && c.char < 0.12 && (!c.reach || wait < c.wait)) {
      c.wait = wait;
      c.reach = reach;
    }
    return fresh;
  }

  // A swept segment is stamped in small overlapping discs at impact time.
  function stamp(px: number, pz: number, radius: number, ignite: boolean, cut: boolean) {
    // At saturation reserve space for the latest interaction. Prefer retiring
    // distant, spent cells to dropping contact in front of the camera.
    if (!swept && cells.size >= capacity - 20) {
      swept = true;
      for (const [key, c] of cells) {
        if (!c.burn && !c.reach && (c.x / scale - px) ** 2 + (c.z / scale - pz) ** 2 > 64) {
          cells.delete(key);
          c.cut = c.char = 0;
          pool.push(c);
          if (cells.size < capacity - 300) break;
        }
      }
    }
    const x = px * scale,
      z = pz * scale,
      r = radius * scale;
    let fresh = 0;
    for (let j = Math.ceil(z - r); j <= z + r; j++)
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        if ((i - x) ** 2 + (j - z) ** 2 <= r * r && visit(i, j, ignite ? 13 : 0, 0, cut)) fresh++;
      }
    return fresh;
  }

  function hot(x: number, z: number) {
    return (cells.get(keyOf(Math.round(x*scale),Math.round(z*scale)))?.heat ?? 0) > .18;
  }
  function fallout(x: number, z: number) {
    // Secondary patches share the grid budget and don't evict player contact.
    visit(Math.round(x*scale), Math.round(z*scale), 8, tick, false);
  }

  function step(v: FieldValues, wind: T.Vector2, force: number) {
    // Only process the cells present at the start of this tick. Otherwise
    // propagation depends on insertion order and can cross a patch in one frame.
    let left = cells.size;
    let live = false;
    for (const c of cells.values()) {
      if (!left--) break;
      if (c.reach > 0) {
        c.wait -= tick * v.fireSpread;
        if (c.wait <= 0) {
          const range = c.reach;
          // The front inherits the wind at this tick, not the initial strike.
          c.reach = 0;
          c.burn = 1;
          if (v.fireSpread > 0)
            for (let k = 0; k < 16; k += 2) {
              const dx = offsets[k],
                dz = offsets[k + 1],
                d = k < 8 ? 1 : Math.SQRT2;
              const bias = T.MathUtils.clamp(
                ((dx * wind.x + dz * wind.y) / d) * force * v.fireWind,
                -0.95,
                0.95,
              );
              // Coherent dry lanes and damp pockets break up a uniform ring.
              const x = c.x + dx,
                z = c.z + dz;
              const patch = Math.sin(0.38 * x + 0.19 * z) * Math.sin(0.39 * z - 0.13 * x);
              const cost = d * (1.07 - 0.62 * bias) * (0.75 + 0.68 * noise(x, z) + 0.57 * patch);
              if (range > cost) visit(c.x + dx, c.z + dz, range - cost, 0.22 * cost, false);
            }
        } else if (!v.fireSpread) c.reach = 0;
      }
      if (c.burn > 0) {
        c.burn = Math.max(0, c.burn - tick / (v.fireDuration * (0.82 + 0.36 * c.seed)));
        live = true;
        c.heat = Math.min(1, (1 - c.burn) * 6, c.burn * 2.7) * (0.77 + 0.23 * c.seed);
        c.char = Math.min(1, (1 - c.burn) * 2.6);
      } else {
        c.char = Math.max(0, c.char - tick / v.cutRegrow);
        c.cut = Math.max(0, c.cut - tick / v.cutRegrow);
      }
      if (!c.burn && !c.reach && !c.char && !c.cut) {
        cells.delete(keyOf(c.x, c.z));
        pool.push(c);
      }
    }
    burningWood = (live || burningWood) && advanceWood(forest, tick, v, wind, force, hot, fallout);
  }

  function publish(p: T.Vector3) {
    dirty = swept = false;
    lit.length = 0;
    window.w = 0;
    warmth.set(0, 0, 0, 0);
    if (!cells.size) return;
    const x0 = Math.round(p.x * scale) - size / 2,
      z0 = Math.round(p.z * scale) - size / 2;
    window.x = (x0 - 0.5) / scale;
    window.y = (z0 - 0.5) / scale;
    data.fill(0);
    for (const c of cells.values()) {
      const x = c.x - x0,
        z = c.z - z0;
      if (x < 1 || z < 1 || x >= size - 1 || z >= size - 1) continue;
      window.w = 1;
      const i = 4 * (x + z * size);
      data[i] = 255 * T.MathUtils.smoothstep(c.cut, 0, 0.74);
      data[i + 1] = 255 * T.MathUtils.smoothstep(c.char, 0, 0.82);
      data[i + 2] = 255 * c.heat;
      if (c.heat > 0) {
        lit.push(c);
        const dist = (c.x / scale - p.x) ** 2 + (c.z / scale - p.z) ** 2;
        const weight = c.heat / (1 + dist * dist * 0.2);
        warmth.x += (weight * c.x) / scale;
        warmth.y += weight * (c.y + 0.44);
        warmth.z += (weight * c.z) / scale;
        warmth.w += weight;
        for (let j = -2; j <= 2; j++)
          for (let k = -2; k <= 2; k++) {
            const a = i + 4 * (k + j * size) + 3;
            if (x + k >= 0 && x + k < size && z + j >= 0 && z + j < size)
              data[a] = Math.max(data[a], 255 * c.heat * (1 - 0.12 * (k * k + j * j)));
          }
      }
    }
    if (warmth.w > 0) {
      const total = warmth.w;
      warmth.multiplyScalar(1 / total);
      warmth.w = Math.min(1, total * 0.035);
    }
    if (window.w) map.needsUpdate = true;
  }

  function snapshot() {
    const saved = Array.from(cells, ([key, c]) => [key, { ...c }] as const);
    const clock = elapsed;
    const phases = forest.stems.map(t => t.phase);
    return () => {
      reset();
      for (const [key, c] of saved) cells.set(key, Object.assign(pool.pop() ?? new Cell(), c));
      forest.stems.forEach((tree,i) => tree.phase=phases[i]);
      burningWood = phases.some(v=>v>0 && v<1);
      elapsed = clock;
      dirty = true;
    };
  }

  function reset() {
    for (const tree of forest.stems) tree.phase = 0;
    burningWood = false;
    for (const c of cells.values()) {
      c.reach = c.cut = c.heat = c.char = c.burn = 0;
      pool.push(c);
    }
    cells.clear();
    lit.length = elapsed = window.w = warmth.w = 0;
    dirty = swept = false;
  }

  return {
    map,
    window,
    warmth,
    lit,
    stamp,
    scale,
    capacity,
    snapshot,
    reset,
    update(dt: number, p: T.Vector3, v: FieldValues, wind: T.Vector2, force: number) {
      if (forest.count !== previousCount) {
        previousCount = forest.count;
        burningWood = forest.stems.some((t,i)=>i<forest.count && t.phase>0 && t.phase<1);
      }
      if (!cells.size && !dirty && !burningWood) return;
      elapsed += dt;
      while (elapsed >= tick) {
        step(v, wind, force);
        elapsed -= tick;
        dirty = true;
      }
      if (dirty) publish(p);
    },
  };
}
