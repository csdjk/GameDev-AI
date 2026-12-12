export type Cell = { x: number; y: number };
export type FogGrid = {
  width: number; height: number;
  blocked: Uint8Array; visible: Uint8Array; explored: Uint8Array;
};

export function createFogGrid(width: number, height: number): FogGrid {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 65536)
    throw new RangeError("Fog grid dimensions must be positive bounded integers");
  return { width, height, blocked: new Uint8Array(width * height),
    visible: new Uint8Array(width * height), explored: new Uint8Array(width * height) };
}

export function indexOf(grid: FogGrid, x: number, y: number): number {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < grid.width && y < grid.height
    ? x + y * grid.width : -1;
}

export function isWalkable(grid: FogGrid, x: number, y: number): boolean {
  const index = indexOf(grid, x, y);
  return index >= 0 && grid.blocked[index] === 0;
}

// Supercover line traversal. Corner-touching walls block vision on both sides,
// so opposing corner blockers never leak a diagonal view.
export function lineOfSight(grid: FogGrid, start: Cell, end: Cell): boolean {
  if (!isWalkable(grid, start.x, start.y) || !isWalkable(grid, end.x, end.y)) return false;
  const dx = end.x - start.x, dy = end.y - start.y;
  const nx = Math.abs(dx), ny = Math.abs(dy);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let x = start.x, y = start.y, ix = 0, iy = 0;
  while (ix < nx || iy < ny) {
    const decision = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx;
    if (decision === 0) {
      if (!isWalkable(grid, x + sx, y) || !isWalkable(grid, x, y + sy)) return false;
      x += sx; y += sy; ix++; iy++;
    } else if (decision < 0) {
      x += sx; ix++;
    } else {
      y += sy; iy++;
    }
    if (!isWalkable(grid, x, y)) return false;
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
      if ((x - viewer.x) ** 2 + (y - viewer.y) ** 2 > radius2 || !isWalkable(grid, x, y)) continue;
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
    for (const next of [{ x: x + 1, y }, { x, y: y + 1 }, { x: x - 1, y }, { x, y: y - 1 }]) {
      const index = indexOf(grid, next.x, next.y);
      if (index < 0 || parents[index] !== -1 || grid.blocked[index]) continue;
      parents[index] = here; queue[tail++] = index;
    }
  }
  if (parents[last] < 0) return [];
  const path: Cell[] = [];
  for (let index = last; index !== first; index = parents[index])
    path.push({ x: index % grid.width, y: Math.floor(index / grid.width) });
  return path.reverse();
}
