import assert from "node:assert/strict";
import { test } from "node:test";
import { Film, H, alignmentPoints } from "../../website/games/film.ts";

function settle(film) {
  for (let i = 0; i < 120; ++i) {
    if (!film.tick(1 / 60)) return;
  }
  assert.fail("The membrane did not settle");
}

function stroke(film, from, to, cancel = false) {
  film.begin(from);
  film.move(to);
  film.end(cancel);
  settle(film);
}

function peel(film) {
  stroke(film, { x: 0.91, y: 0.22 }, { x: 0.91, y: 0.79 });
  assert.equal(film.step, "align");
}
function position(film, x = 0, y = 0, angle = 0) {
  const center = { x: 0.5, y: 1.05 };
  film.begin(center, true);
  film.move({ x: center.x + (film.angle - angle) / 0.42, y: center.y });
  film.end(false);
  stroke(film, center, { x: center.x + (x - film.offset.x), y: center.y + (y - film.offset.y) });
  assert.equal(film.step, "align");
  assert.ok(Math.hypot(film.offset.x - x, film.offset.y - y, film.angle - angle) < 1e-9);
}
function align(film) {
  position(film);
  film.apply();
  settle(film);
  assert.equal(film.step, "lay");
}
function apply(film) {
  stroke(film, { x: 0.5, y: 0.06 }, { x: 0.5, y: 2.05 });
  assert.equal(film.step, "press");
  assert.ok(film.air.data.some(Boolean));
}
function appliedSheet(seed) {
  const film = new Film(seed);
  peel(film);
  align(film);
  apply(film);
  return film;
}

test("pulling the backing reveals a loose unbonded sheet, not a finished screen", () => {
  const f = new Film(14271);
  assert.equal(f.step, "peel");
  assert.equal(f.canLift, false);
  assert.equal(f.clear, false);
  assert.ok(f.air.empty);
  stroke(f, { x: 0.91, y: 0.21 }, { x: 0.91, y: 0.21 });
  assert.equal(f.backing, 0);
  f.begin({ x: 0.91, y: 0.21 });
  f.move({ x: 0.9, y: 1.06 });
  settle(f);
  assert.ok(f.backing > 0.7 && f.backing < 1.1);
  assert.equal(f.front, 0);
  f.end(true);
  settle(f);
  assert.equal(f.backing, 0);
  peel(f);
  assert.equal(f.backing, H);
  assert.equal(f.clear, false);
  assert.ok(Math.abs(f.offset.x) > 0.04 && Math.abs(f.offset.y) > 0.03 && Math.abs(f.angle) > 0.02);
  assert.equal(f.air.data.some(Boolean), false);
});

test("taps, multiple adjustments and crossing centre never snap or confirm the film", () => {
  const f = new Film(4);
  peel(f);
  const origin = { ...f.offset },
    tilt = f.angle,
    start = { x: 0.5, y: 1 };
  stroke(f, start, start);
  assert.deepEqual(f.offset, origin);
  stroke(f, start, { x: start.x - 2 * origin.x, y: start.y - 2 * origin.y });
  assert.ok(Math.hypot(f.offset.x + origin.x, f.offset.y + origin.y) < 1e-9);
  assert.equal(f.angle, tilt);
  assert.equal(f.step, "align");
  const moved = { ...f.offset };
  stroke(f, start, { x: 0.6, y: 0.9 }, true);
  f.begin(start, true);
  f.move({ x: 0.57, y: 1 });
  assert.notEqual(f.angle, tilt);
  f.apply();
  assert.equal(f.step, "align");
  f.end(true);
  assert.equal(f.angle, tilt);
  assert.deepEqual(f.offset, moved);
  position(f, 0.002, -0.001, 0.001);
  const offset = { ...f.offset },
    angle = f.angle;
  f.apply();
  apply(f);
  assert.deepEqual(f.offset, offset);
  assert.equal(f.angle, angle);
  assert.equal(alignmentPoints(f.offset, f.angle), 90);
});

test("a short glide pauses the seal, interrupted contact restores its pockets, then the stroke resumes", () => {
  const f = new Film(827736868);
  peel(f);
  align(f);
  stroke(f, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.52 });
  assert.equal(f.step, "lay");
  assert.ok(f.front > 0.42 && f.front < 0.65);
  const before = f.front,
    map = f.air.data.slice();
  assert.ok(map.some(Boolean));
  assert.ok(!map.subarray(Math.ceil(before * f.air.width) * f.air.width).some(Boolean));
  f.begin({ x: 0.7, y: 0.5 });
  f.move({ x: 0.8, y: 1.79 });
  settle(f);
  assert.ok(f.front > 1.55 && f.front < H);
  assert.notDeepEqual(f.air.data, map);
  f.end(true);
  settle(f);
  assert.equal(f.front, before);
  assert.deepEqual(f.air.data, map);
  stroke(f, { x: 0.5, y: before }, { x: 0.5, y: 1.25 });
  assert.equal(f.step, "press");
  assert.deepEqual(f.air.data, appliedSheet(827736868).air.data);
});

test("lifting a partly bonded sheet immediately releases the part that was attached", () => {
  const film = new Film(115);
  peel(film);
  align(film);
  stroke(film, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 });
  const depth = film.front;
  film.lift();
  settle(film);
  assert.ok(film.front < depth && film.front > 0);
  stroke(film, { x: 0.65, y: 1 }, { x: 0.65, y: 0.5 });
  assert.equal(film.step, "align");
  assert.equal(film.front, 0);
  assert.equal(film.air.data.some(Boolean), false);
});

test("a crooked sheet can be lifted progressively and reapplied without a second backing", () => {
  const f = new Film(5);
  peel(f);
  position(f, 0.05, 0.04, 0.03);
  const angle = f.angle;
  f.apply();
  assert.equal(f.canLift, true);
  apply(f);
  const old = f.air.data.slice();
  const offset = { ...f.offset };
  f.lift();
  settle(f);
  assert.equal(f.step, "lifting");
  const before = f.front;
  f.begin({ x: 0.85, y: 2.01 });
  f.move({ x: 0.62, y: 1.16 });
  settle(f);
  assert.ok(f.front < before && f.front > 0);
  f.end(true);
  settle(f);
  assert.equal(f.front, before);
  assert.deepEqual(f.offset, offset);
  assert.deepEqual(f.air.data, old);
  stroke(f, { x: 0.63, y: 1.7 }, { x: 0.7, y: 1.33 });
  assert.equal(f.front, 0);
  assert.equal(f.air.empty, true);
  assert.equal(f.backing, H);
  assert.equal(f.step, "align");
  assert.deepEqual(f.offset, offset);
  assert.equal(f.angle, angle);
  align(f);
  apply(f);
  assert.equal(f.clear, false);
  assert.equal(alignmentPoints(f.offset, f.angle), 90);
});

test("a fresh gesture can interrupt assisted settling, and reduced motion keeps manual control", () => {
  const f = new Film(251);
  f.begin({ x: 0.9, y: 0.2 });
  f.move({ x: 0.9, y: 0.7 });
  f.end(false);
  f.begin({ x: 0.6, y: 0.9 });
  assert.equal(f.step, "align");
  f.end(false);
  assert.equal(f.step, "align");
  f.apply();
  assert.equal(f.step, "lay");
  f.tick(1 / 60, undefined, false);
  f.begin({ x: 0.5, y: 0.2 });
  f.move({ x: 0.5, y: 1.1 });
  f.tick(1 / 60, undefined, false);
  assert.ok(f.front > 0.9 && f.front < H);
  f.end(false);
  f.tick(1 / 60, undefined, false);
  assert.equal(f.step, "press");
  assert.ok(f.air.data.some(Boolean));
});
test("a bonded sheet accepts a stroke from any corner and a tap leaves the hint in place", () => {
  const film = appliedSheet(14271);
  const original = film.air.data.slice();
  assert.ok(original.some(Boolean));
  assert.equal(film.clear, false);
  assert.equal(film.tick(1 / 60), false);
  film.begin({ x: -0.25, y: 1 });
  assert.equal(film.finger, undefined);
  for (const x of [-0.02, 1.02]) {
    for (const y of [-0.02, H + 0.02]) {
      film.begin({ x, y });
      assert.deepEqual(film.finger, { x, y });
      film.move({ x: x + 0.001, y });
      film.end(false);
    }
  }
  assert.equal(film.showHint, true);
  assert.deepEqual(film.air.data, original);
  film.begin({ x: 0.5, y: 0.04 });
  film.move({ x: 0.5, y: H - 0.04 });
  assert.equal(film.showHint, false);
  film.end(false);
  settle(film);
  assert.notDeepEqual(film.air.data, original);
  assert.equal(film.clear, false);
  assert.equal(film.showHint, false);
});

test("an interrupted swipe undoes just this stroke, even while an earlier vent is still moving", () => {
  const film = appliedSheet(827736868);
  const original = film.air.data.slice();
  function swipe() {
    film.begin({ x: 0.42, y: 1.504 });
    assert.ok(film.move({ x: 0.98, y: 1.504 }).vented > 0);
    film.tick(1 / 60);
  }
  swipe();
  film.end(true);
  assert.equal(film.showHint, true);
  assert.equal(film.finger, undefined);
  assert.ok(film.tick(1 / 60), "repaint the restored texture");
  assert.deepEqual(film.air.data, original);

  swipe();
  film.end(false);
  const first = film.air.data.slice();
  film.begin({ x: 0.7, y: 0.7 });
  film.move({ x: 1.1, y: 0.7 });
  settle(film);
  film.end(true);
  assert.equal(film.showHint, false);
  assert.deepEqual(film.air.data, first);
  settle(film);
  assert.notDeepEqual(film.air.data, first);
  assert.notDeepEqual(film.air.data, original);
});

test("one vent cue per pocket whether it reaches the rim during a stroke or on rebound", () => {
  function push(to) {
    const film = appliedSheet(827736868);
    film.begin({ x: 0.42, y: 1.504 });
    const { vented } = film.move({ x: to, y: 1.504 });
    film.end(false);
    const after = [];
    for (let i = 0; i < 60; i++) film.tick(1 / 60, (amount) => after.push(amount));
    return { vented, after };
  }
  const direct = push(0.98);
  assert.ok(direct.vented > 0);
  assert.deepEqual(direct.after, []);
  assert.deepEqual(push(0.74), { vented: 0, after: [direct.vented] });
  assert.deepEqual(push(0.66), { vented: 0, after: [] });
});

test("the last vent gets a clean frame and replay stays out of the current swipe", () => {
  for (const releaseEarly of [true, false]) {
    const film = appliedSheet(14271);
    for (const x of [0.125, 0.375, 0.625, 0.875]) {
      film.begin({ x, y: 0.04 });
      assert.ok(film.finger);
      film.move({ x, y: H - 0.04 });
      if (x !== 0.875) film.end(false);
    }
    if (releaseEarly) film.end(false);
    assert.equal(film.clear, false);
    let frames = 0;
    while (!film.air.empty && ++frames < 100) {
      assert.equal(film.tick(1 / 60), true);
    }
    assert.ok(frames < 100);
    assert.equal(film.air.data.some(Boolean), false);
    assert.equal(film.tick(1 / 60), false);
    assert.equal(film.clear, releaseEarly);
    if (!releaseEarly) {
      assert.equal(film.result, undefined);
      film.end(false);
    }
    assert.deepEqual(film.result, { alignment: 90, bubbles: 10, total: 100 });
    assert.equal(film.clear, true);
    assert.equal(film.accepts({ x: 0.5, y: 1 }), false);
    assert.equal(film.showHint, false);
  }
});

test("a misaligned corner costs points even when the film centre is accurate", () => {
  const center = { x: 0, y: 0 },
    right = { x: 0.05, y: 0 };
  const tilt = Math.PI / 60;
  assert.equal(alignmentPoints(center, 0), 90);
  assert.ok(alignmentPoints(right, 0) < 70);
  assert.ok(alignmentPoints(center, tilt) < 70);
  assert.ok(alignmentPoints(right, tilt) < alignmentPoints(right, 0));
  assert.equal(alignmentPoints(right, tilt), alignmentPoints({ x: -0.05, y: 0 }, -tilt));
  assert.equal(alignmentPoints({ x: 0.1, y: 0.096 }, Math.PI / 40), 0);
});

test("an early score can be resumed, but clearing the air preserves the original alignment score", () => {
  const f = new Film(14271);
  peel(f);
  position(f, 0.025, -0.012, 0.019);
  const alignment = alignmentPoints(f.offset, f.angle);
  assert.ok(alignment < 80);
  f.apply();
  apply(f);
  f.finish();
  assert.deepEqual(f.result, { alignment, bubbles: 0, total: alignment });
  assert.equal(f.accepts({ x: 0.5, y: 1 }), false);
  f.resume();
  stroke(f, { x: 0.375, y: 0.02 }, { x: 0.375, y: 2.08 });
  f.finish();
  assert.equal(f.result.alignment, alignment);
  assert.ok(f.result.bubbles > 0 && f.result.bubbles < 10);
  assert.equal(f.result.total, f.result.bubbles + alignment);
  f.resume();
  for (const x of [0.08, 0.25, 0.5, 0.68, 0.85, 0.98]) stroke(f, { x, y: 0.01 }, { x, y: 2.09 });
  assert.deepEqual(f.result, { alignment, bubbles: 10, total: alignment + 10 });
  assert.equal(f.clear, true);
  f.lift();
  assert.equal(f.result, undefined);
  stroke(f, { x: 0.7, y: 1.9 }, { x: 0.7, y: 0.9 });
  assert.equal(f.step, "align");
  assert.equal(alignmentPoints(f.offset, f.angle), alignment);
  align(f);
  apply(f);
  for (const x of [0.125, 0.375, 0.625, 0.875]) stroke(f, { x, y: 0.04 }, { x, y: 2.06 });
  assert.equal(f.result.total, 100);
});
