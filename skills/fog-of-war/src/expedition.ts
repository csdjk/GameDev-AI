import { clearSegment, createFogGrid, findPath, indexOf, isWalkable, type Cell, type FogGrid } from "./visibility.ts";

// The original 96 × 96 district occupies the north-west corner at its old scale.
export const columns = 176, rows = 128, cellSize = 1 / 15;
export const start = { x: 91, y: 76 };
export const bridges = [24, 76, 111];
export const patrol: Cell[] = [
  { x: 126, y: 76 }, { x: 155, y: 64 }, { x: 157, y: 18 }, { x: 121, y: 24 },
  { x: 87, y: 24 }, { x: 51, y: 52 }, { x: 20, y: 10 }, { x: 35, y: 58 },
  { x: 21, y: 105 }, { x: 69, y: 117 }, { x: 131, y: 111 }, { x: 157, y: 102 }, start,
];
export const enemies: Cell[] = [
  { x: 20, y: 34 }, { x: 66, y: 30 }, { x: 76, y: 72 }, { x: 52, y: 14 },
  { x: 118, y: 76 }, { x: 156, y: 31 }, { x: 151, y: 90 }, { x: 33, y: 113 },
  { x: 85, y: 108 }, { x: 132, y: 16 },
];

export type Obstacle = { kind: "fort" | "pines" | "ridge"; x: number; y: number; w: number; h: number };
function obstacle(kind: Obstacle["kind"], x: number, y: number, w: number, h: number): Obstacle {
  return { kind, x, y, w, h };
}
export const obstacles = [
  obstacle("fort",40,24,6,44), obstacle("fort",60,56,24,6), obstacle("ridge",10,16,18,6),
  // Southern woodland, with a passage behind the long limestone ridge.
  obstacle("pines",6,97,12,17), obstacle("ridge",27,97,27,8), obstacle("pines",42,111,13,12),
  obstacle("pines",64,97,10,13), obstacle("ridge",79,116,17,6), obstacle("pines",85,96,11,8),
  // Western bank and the three bridge approaches.
  obstacle("pines",96,9,7,10), obstacle("ridge",96,34,5,12),
  obstacle("pines",96,49,3,9), obstacle("pines",96,85,7,13),
  obstacle("ridge",121,33,12,13), obstacle("pines",118,52,9,15),
  obstacle("pines",121,85,15,9), obstacle("ridge",127,98,9,8),
  // A broken keep in the east. Leave the north and south gates open.
  obstacle("fort",137,21,5,31), obstacle("fort",150,43,19,5),
  obstacle("ridge",151,9,17,7), obstacle("pines",157,54,11,8),
  obstacle("fort",138,71,19,5), obstacle("ridge",160,78,9,25),
  obstacle("pines",141,101,9,15), obstacle("ridge",153,115,15,6),
];

export function river(y: number) {
  return 108 + 4.5 * Math.sin(.081 * y) + 1.6 * Math.sin(.16 * y);
}
export function bridgeAt(y: number) {
  return bridges.some(center => y >= center - 4 && y < center + 4);
}
export function bankDistance(x: number, y: number) {
  return Math.abs(x - river(y)) - (5.2 + .8 * Math.sin(.18 * y));
}
export function createExpedition() {
  const grid = createFogGrid(columns, rows);
  for (const r of obstacles) {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) grid.blocked[indexOf(grid,x,y)] = 1;
  }
  for (let y = 0; y < rows; y++) {
    if (bridgeAt(y)) continue;
    for (let x = 0; x < columns; x++)
      if (bankDistance(x+.5,y+.5) < 0) grid.water[indexOf(grid,x,y)] = 1;
  }
  return grid;
}

// Pull the grid path taut only across genuinely clear ground. Supercover also
// checks the two neighbouring cells at a diagonal contact with a wall.
export function travelPath(grid: FogGrid, from: Cell, to: Cell) {
  if (!isWalkable(grid, from.x, from.y) || !isWalkable(grid, to.x, to.y)) return [];
  if (from.x === to.x && from.y === to.y) return [];
  if (clearSegment(grid, from, to, true)) return [to];
  const cells = findPath(grid, from, to);
  const turns: Cell[] = [];
  for (let i = 0; i < cells.length; i++) {
    let j = cells.length - 1;
    while (j > i && !clearSegment(grid, from, cells[j], true)) j--;
    from = cells[j];
    turns.push(from);
    i = j;
  }
  return turns;
}

// Snap a tap on a cliff, canopy or river to the nearest free bank or footpath.
export function destinationAt(grid: FogGrid, cell: Cell) {
  if (indexOf(grid,cell.x,cell.y) < 0) return;
  if (isWalkable(grid,cell.x,cell.y)) return cell;
  let best: Cell | undefined, distance = Infinity;
  for (let r = 1; r*r < distance && r < Math.max(grid.width,grid.height); r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
      const x = cell.x + dx, y = cell.y + dy, d = dx*dx + dy*dy;
      if (d < distance && isWalkable(grid,x,y)) { best = {x,y}; distance = d; }
    }
  }
  return best;
}
