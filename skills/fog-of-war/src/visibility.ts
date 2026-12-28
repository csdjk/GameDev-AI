export type Cell = { x: number; y: number };
export type FogGrid = {
  width: number; height: number;
  blocked: Uint8Array; water: Uint8Array; visible: Uint8Array; explored: Uint8Array;
};

export function createFogGrid(width: number, height: number): FogGrid {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 65536)
    throw new RangeError("Fog grid dimensions must be positive bounded integers");
  return { width, height, blocked: new Uint8Array(width * height), water: new Uint8Array(width * height),
    visible: new Uint8Array(width * height), explored: new Uint8Array(width * height) };
}

export function indexOf(grid: FogGrid, x: number, y: number): number {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < grid.width && y < grid.height
    ? x + y * grid.width : -1;
}

export function isWalkable(grid: FogGrid, x: number, y: number): boolean {
  const index = indexOf(grid, x, y);
  return index >= 0 && !grid.blocked[index] && !grid.water[index];
}

// Supercover line traversal. Corner-touching walls block vision on both sides,
// so opposing corner blockers never leak a diagonal view.
export function lineOfSight(grid: FogGrid, start: Cell, end: Cell): boolean {
  return clearSegment(grid, start, end, false);
}

// River cells transmit sight but the scout must use a bridge to cross them.
export function clearSegment(grid: FogGrid, start: Cell, end: Cell, walking: boolean,
                             offsetX = 0, offsetY = 0): boolean {
  const clear = (x: number, y: number) => {
    const i = indexOf(grid, x, y);
    return i >= 0 && !grid.blocked[i] && !(walking && grid.water[i]);
  };
  if (!clear(start.x, start.y) || !clear(end.x, end.y)) return false;
  const dx = end.x - start.x, dy = end.y - start.y;
  const nx = Math.abs(dx), ny = Math.abs(dy);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  // Mid-stride retargets start at a subcell position. Compare the distances
  // to the next vertical and horizontal grid planes along that same ray.
  const ox = offsetX*sx, oy = offsetY*sy;
  let x = start.x, y = start.y, ix = 0, iy = 0;
  while (ix < nx || iy < ny) {
    const decision = (.5+ix-ox)*(ny-oy) - (.5+iy-oy)*(nx-ox);
    if (Math.abs(decision)<1e-9 && ix<nx && iy<ny) {
      if (!clear(x + sx, y) || !clear(x, y + sy)) return false;
      x += sx; y += sy; ix++; iy++;
    } else if (iy===ny || (decision < 0 && ix<nx)) {
      x += sx; ix++;
    } else {
      y += sy; iy++;
    }
    if (!clear(x, y)) return false;
  }
  return true;
}

export function reveal(grid: FogGrid, viewer: Cell, radius: number, occlusion = true): void {
  grid.visible.fill(0);
  if (!isWalkable(grid, viewer.x, viewer.y) || !Number.isFinite(radius) || radius < 0) return;
  const bounded = Math.min(radius, Math.hypot(grid.width, grid.height));
  const limit = Math.ceil(bounded), radius2 = bounded * bounded;
  for (let y = Math.max(0, viewer.y - limit); y <= Math.min(grid.height - 1, viewer.y + limit); y++)
    for (let x = Math.max(0, viewer.x - limit); x <= Math.min(grid.width - 1, viewer.x + limit); x++) {
      if ((x - viewer.x) ** 2 + (y - viewer.y) ** 2 > radius2 || grid.blocked[y * grid.width + x]) continue;
      if (occlusion && !lineOfSight(grid, viewer, { x, y })) continue;
      const index = x + y * grid.width;
      grid.visible[index] = 1;
      grid.explored[index] = 1;
    }
}

export function clearExploration(grid: FogGrid): void {
  grid.visible.fill(0);
  grid.explored.fill(0);
}

// Each byte stores one explored/unexplored run of 1–128 cells. Share the
// observed cells, since the same endpoint can be reached along many routes.
export function packExploration(cells: Uint8Array): string {
  let runs = "";
  for (let i = 0; i < cells.length;) {
    const start = i++, bit = cells[start];
    while (i < cells.length && i - start < 128 && cells[i] === bit) i++;
    runs += String.fromCharCode((bit << 7) | (i - start - 1));
  }
  return btoa(runs).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function unpackExploration(value: string, size: number): Uint8Array | undefined {
  if (value.length > Math.ceil(size * 4 / 3) || !/^[\w-]+$/.test(value)) return;
  let runs: string;
  try { runs = atob(value.replaceAll("-", "+").replaceAll("_", "/")); } catch { return; }
  const cells = new Uint8Array(size);
  let offset = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs.charCodeAt(i), end = offset + (run & 127) + 1;
    if (end > size) return;
    cells.fill(run >> 7, offset, end);
    offset = end;
  }
  return offset === size ? cells : undefined;
}

// Reuse the offsets when dragging the patrol target across the grid.
const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
// Four-neighbour BFS is sufficient for this small uniform-cost preview map.
// Traversal and visibility use separate logic, so disabling occlusion never
// lets the scout walk through solid geometry.
export function findPath(grid: FogGrid, start: Cell, goal: Cell): Cell[] {
  if (!isWalkable(grid, start.x, start.y) || !isWalkable(grid, goal.x, goal.y)) return [];
  const first = indexOf(grid, start.x, start.y), last = indexOf(grid, goal.x, goal.y);
  if (first === last) return [];
  const parents = new Int32Array(grid.width * grid.height);
  parents.fill(-1);
  const queue = new Int32Array(parents.length);
  let head = 0, tail = 0;
  parents[first] = first; queue[tail++] = first;
  while (head < tail && parents[last] < 0) {
    const here = queue[head++], x = here % grid.width, y = Math.floor(here / grid.width);
    for (let direction = 0; direction < 4; direction++) {
      const index = indexOf(grid, x + dx[direction], y + dy[direction]);
      if (index < 0 || parents[index] !== -1 || grid.blocked[index] || grid.water[index]) continue;
      parents[index] = here; queue[tail++] = index;
    }
  }
  if (parents[last] < 0) return [];
  const path: Cell[] = [];
  for (let index = last; index !== first; index = parents[index])
    path.push({ x: index % grid.width, y: Math.floor(index / grid.width) });
  return path.reverse();
}
