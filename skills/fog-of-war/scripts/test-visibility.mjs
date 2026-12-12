import assert from "node:assert/strict";
import { createFogGrid, indexOf, isWalkable, lineOfSight, reveal, clearExploration, findPath } from "../src/visibility.ts";

let checks = 0;
function check(condition, message) { assert.ok(condition, message); checks++; }
const grid = createFogGrid(9, 7);
check(indexOf(grid, -1, 1) === -1 && indexOf(grid, 9, 0) === -1, "out-of-map coordinates never wrap into the next row");
check(indexOf(grid, .5, 0) === -1 && indexOf(grid, NaN, 0) === -1, "invalid coordinates have no index");
reveal(grid, {x: 4, y: 3}, 2);
check(grid.visible[indexOf(grid, 6, 3)] === 1, "radius boundary is included");
check(grid.visible[indexOf(grid, 6, 4)] === 0, "cells outside radius stay hidden");
const firstMemory = grid.explored.slice();
reveal(grid, {x: 0, y: 0}, 1);
check(grid.visible[indexOf(grid, 4, 3)] === 0 && grid.explored[indexOf(grid, 4, 3)] === 1, "current visibility expires while memory persists");
check(grid.explored.every((value, i) => value >= firstMemory[i]), "memory is monotone");
reveal(grid, {x: -1, y: 0}, 100);
check(grid.visible.every(value => value === 0), "invalid viewer reveals nothing");
clearExploration(grid);
check(grid.visible.every(value => value === 0) && grid.explored.every(value => value === 0), "explicit reset clears both buffers");
for (let y = 0; y < grid.height; y++) grid.blocked[indexOf(grid, 4, y)] = 1;
reveal(grid, {x: 2, y: 3}, 8);
check(grid.visible[indexOf(grid, 6, 3)] === 0, "solid wall occludes a hostile behind it");
check(findPath(grid, {x: 2, y: 3}, {x: 6, y: 3}).length === 0, "unreachable click does not cross wall");
reveal(grid, {x: 2, y: 3}, 8, false);
check(grid.visible[indexOf(grid, 6, 3)] === 1, "disabling sight occlusion reveals the other side");
check(findPath(grid, {x: 2, y: 3}, {x: 6, y: 3}).length === 0, "sight toggle does not change path collision");
const corner = createFogGrid(3, 3);
corner.blocked[indexOf(corner, 1, 0)] = corner.blocked[indexOf(corner, 0, 1)] = 1;
check(!lineOfSight(corner, {x: 0, y: 0}, {x: 1, y: 1}), "touching corner blockers do not leak a diagonal ray");
let seed = 0x17a93;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
for (let sample = 0; sample < 240; sample++) {
  const width = 5 + Math.floor(random() * 12), height = 5 + Math.floor(random() * 12);
  const map = createFogGrid(width, height);
  for (let i = 0; i < map.blocked.length; i++) map.blocked[i] = random() < .22 ? 1 : 0;
  const start = {x: Math.floor(random() * width), y: Math.floor(random() * height)};
  const end = {x: Math.floor(random() * width), y: Math.floor(random() * height)};
  map.blocked[indexOf(map, start.x, start.y)] = 0;
  map.blocked[indexOf(map, end.x, end.y)] = 0;
  check(lineOfSight(map, start, end) === lineOfSight(map, end, start), "sight is symmetric");
  const radius = random() * 8;
  reveal(map, start, radius);
  check(map.visible.every((value, i) => !value || (!map.blocked[i] && map.explored[i] === 1)), "visible cells are unblocked and explored");
  for (let i = 0; i < map.visible.length; i++) if (map.visible[i])
    check((i % width - start.x) ** 2 + (Math.floor(i / width) - start.y) ** 2 <= radius * radius + 1e-9, "visible cell stays inside radius");
  const remembered = map.explored.slice();
  reveal(map, end, radius);
  check(map.explored.every((value, i) => value >= remembered[i]), "exploration memory is monotone after movement");
  const path = findPath(map, start, end);
  let previous = start;
  for (const cell of path) {
    check(isWalkable(map, cell.x, cell.y), "path visits only walkable cells");
    check(Math.abs(cell.x - previous.x) + Math.abs(cell.y - previous.y) === 1, "path is four-neighbour connected");
    previous = cell;
  }
  if (path.length) check(previous.x === end.x && previous.y === end.y, "path terminates at the requested goal");
}
console.log("Fog-of-war properties: " + checks + " assertions passed (240 deterministic random maps).");
