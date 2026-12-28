import assert from "node:assert/strict";
import { test } from "node:test";
import { AirFilm } from "../../website/games/air.ts";

function settle(film) {
  for (let frame = 0; frame < 120; ++frame) if (!film.tick(1 / 60)) return;
  assert.fail("A stationary membrane should settle");
}

// Measure the visible height field independently. This layout leaves room around the
// largest pocket at (0.60, 1.50) and two smaller ones to its left.
const layout = 827736868;
const amount = (film) => film.data.reduce((total, h) => total + h, 0);

function components(film) {
  const map = film.data.slice(),
    w = film.width,
    result = [];
  for (let i = 0; i < map.length; ++i) {
    if (!map[i]) continue;
    const stack = [i];
    let min = w,
      max = 0,
      volume = 0,
      peak = 0;
    while (stack.length) {
      const j = stack.pop();
      if (!map[j]) continue;
      peak = Math.max(peak, map[j]);
      volume += map[j];
      map[j] = 0;
      min = Math.min(min, j % w);
      max = Math.max(max, j % w);
      stack.push(j - w, j + w);
      if (j % w) stack.push(j - 1);
      if (j % w < w - 1) stack.push(j + 1);
    }
    result.push({ width: max - min + 1, center: (max + min + 1) / (2 * w), volume, peak });
  }
  return result.sort((a, b) => b.volume - a.volume);
}

test("a seeded sheet opens with distinct, fully formed bubbles and no startup animation", () => {
  assert.deepEqual(new AirFilm().data, new AirFilm(14271).data);
  assert.notDeepEqual(new AirFilm().data, new AirFilm(layout).data);
  for (const seed of [0, 14271, layout, 0xffffffff]) {
    const f = new AirFilm(seed);
    assert.equal(f.empty, false);
    assert.equal(f.tick(1 / 60), false);
    const pockets = components(f);
    assert.ok(pockets.length >= 13 && pockets.length <= 17);
    assert.equal(pockets.filter((p) => p.peak > 200).length, 3);
    assert.ok(pockets.at(-1).width >= 6, "the smallest bubbles must remain visible");
  }
});

test("air gathers behind the curved adhesion front and stays out of the lifted area", () => {
  const f = new AirFilm(layout, 0);
  assert.equal(amount(f), 0);
  assert.equal(f.empty, true);
  for (const [front, focus] of [
    [0.17, 0.75],
    [0.53, 0.08],
    [0.72, 0.8],
    [0.72, 0.04],
    [1.12, 0.94],
    [1.57, 0.52],
    [2.02, 0.12],
  ]) {
    f.lay(front, focus);
    assert.ok(amount(f) > 0);
    const bend = Math.min(front / 0.2, (2.1 - front) / 0.2, 1);
    for (let i = 0; i < f.data.length; ++i) {
      if (!f.data[i]) continue;
      const x = ((i % f.width) + 0.5) / f.width,
        y = (Math.floor(i / f.width) + 0.5) / f.width;
      assert.ok(y <= front - 0.19 * (x - focus) ** 2 * bend);
    }
  }
});

test("the moving ridge reshapes the cap before a centered stroke settles into the seeded layout", () => {
  const f = new AirFilm(layout, 0);
  const sample = (x, y) => f.data[Math.floor(y * f.width) * f.width + Math.floor(x * f.width)];
  f.lay(1.43, 0.5);
  const ridge = sample(0.595, 1.405);
  assert.ok(ridge > 0);
  assert.equal(sample(0.595, 1.5), 0);
  f.lay(1.55, 0.5);
  assert.ok(sample(0.595, 1.405) < ridge, "the ridge moves on rather than exposing a fixed map");
  assert.ok(sample(0.595, 1.5) > ridge);
  f.lay(2.1, 0.5);
  assert.deepEqual(f.data, new AirFilm(layout).data);
});

test("cancelling partial application restores the pressure path, including unsealed bubbles", () => {
  const f = new AirFilm(layout, 0);
  f.lay(1.47, 0.2);
  const partial = f.data.slice(),
    restore = f.checkpoint();
  f.lay(2.1, 0.8);
  const expected = f.data.slice();
  restore();
  assert.deepEqual(f.data, partial);
  f.lay(1.76, 0.8);
  f.lay(2.1, 0.8);
  assert.deepEqual(f.data, expected, "the same covered area must not depend on the number of input events");
  restore();
  f.lay(2.1, 0.2);
  assert.notDeepEqual(f.data, expected);
  assert.deepEqual(f.data.slice(0, f.width * 200), partial.slice(0, f.width * 200), "sealed bubbles stay in place");
});

test("at the limits of tilt and translation, air stays inside both rounded rectangles", () => {
  const inside = (x, y) => Math.hypot(Math.max(0, Math.abs(x) - 0.372), Math.max(0, Math.abs(y) - 0.922)) <= 0.128;
  for (const x of [-0.1, 0.1])
    for (const y of [-0.096, 0.096])
      for (const angle of [-0.07854, 0.07854]) {
        const f = new AirFilm(layout, 0);
        f.setScreen({ x, y }, angle);
        const c = Math.cos(angle),
          s = Math.sin(angle);
        function checkOverlap() {
          assert.ok(f.trappedVolume > 0);
          for (let i = 0; i < f.data.length; ++i) {
            if (!f.data[i]) continue;
            const u = ((i % f.width) + 0.5) / f.width - 0.5;
            const v = (Math.floor(i / f.width) + 0.5) / f.width - 1.05;
            assert.ok(inside(u, v) && inside(x + c * u - s * v, y + s * u + c * v));
          }
        }
        f.lay(1.6, 0.2);
        checkOverlap();
        f.lay(2.1, 0.8);
        checkOverlap();
        f.sweep(0.42, 1.504, 0.83, 1.504, 0.163);
        f.tick(1 / 120);
        checkOverlap();
        for (let u = 0.125; u < 1; u += 0.25) f.sweep(u, 0, u, 2.1, 0.163);
        settle(f);
        assert.equal(f.trappedVolume, 0, "no invisible pocket remains beyond the glass");
      }
});

test("the nearer edge of the glass or film vents the bubble and undo restores the placed sheet", () => {
  const f = new AirFilm(layout, 0),
    unplaced = f.checkpoint();
  const centered = new AirFilm(layout);
  f.setScreen({ x: 0.1, y: 0.096 }, -0.07854);
  f.lay(2.1, 0.5);
  const start = f.trappedVolume,
    restore = f.checkpoint();
  assert.ok(start < centered.trappedVolume, "an exposed pocket cannot seal");
  const released = f.sweep(0.42, 1.504, 0.66, 1.504, 0.163);
  assert.ok(released > 0, "the glass ends before the film");
  settle(f);
  restore();
  assert.equal(f.trappedVolume, start);
  assert.equal(f.sweep(0.42, 1.504, 0.66, 1.504, 0.163), released);
  unplaced();
  f.setScreen({ x: -0.1, y: 0.096 }, 0.07854);
  f.lay(2.1, 0.5);
  assert.equal(f.sweep(0.42, 1.504, 0.66, 1.504, 0.163), 0);
  settle(f);
  assert.equal(f.sweep(0.66, 1.504, 0.82, 1.504, 0.163), released, "the film ends before the glass");
  unplaced();
  f.lay(2.1, 0.5);
  assert.deepEqual(f.data, centered.data);
  assert.equal(f.trappedVolume, centered.trappedVolume);
});

test("a diagonal push can reach the curved corner before either straight edge", () => {
  function push(x, y) {
    const f = new AirFilm(16987927, 0);
    f.setScreen({ x, y }, 0);
    f.lay(2.1, 0.5);
    return f.sweep(0.733, 1.837, 0.794, 1.898, 0.155);
  }
  assert.equal(push(0.1, 0), 0);
  assert.equal(push(0, 0.096), 0);
  assert.ok(push(0.1, 0.096) > 0);
});

test("the membrane compresses, moves, then rebounds without venting away from the edge", () => {
  const f = new AirFilm(layout),
    trapped = f.trappedVolume,
    [before] = components(f);
  assert.ok(trapped > 0);
  assert.equal(f.sweep(0.42, 1.504, 0.66, 1.504, 0.163), 0);
  assert.equal(f.tick(1 / 120), true);
  assert.equal(f.trappedVolume, trapped);
  const [pressed] = components(f);
  assert.ok(pressed.center > before.center + 0.1);
  assert.ok(pressed.width < before.width);
  assert.ok(Math.abs(pressed.volume / before.volume - 1) < 0.01);
  settle(f);
  assert.equal(f.trappedVolume, trapped);
  const [relaxed] = components(f);
  assert.ok(relaxed.width > pressed.width);
  assert.ok(Math.abs(relaxed.volume / before.volume - 1) < 0.01);
});

test("a deliberate cut splits the cap into two lobes, which can unite and vent together", () => {
  const f = new AirFilm(layout),
    trapped = f.trappedVolume,
    start = amount(f),
    pockets = components(f);
  f.sweep(0.59, 1.341, 0.5903, 1.341, 0.163);
  settle(f);
  assert.equal(components(f).length, pockets.length, "subpixel jitter cannot split a pocket");
  assert.equal(f.sweep(0.42, 1.341, 0.62, 1.341, 0.163), 0);
  settle(f);
  assert.equal(components(f).length, pockets.length + 1);
  assert.ok(Math.abs(f.trappedVolume - trapped) < 1e-12, "splitting preserves trapped air");
  assert.ok(Math.abs(amount(f) / start - 1) < 0.01);
  assert.equal(f.sweep(0.56, 1.65, 0.61, 1.535, 0.175), 0);
  settle(f);
  assert.equal(components(f).length, pockets.length);
  assert.ok(Math.abs(f.trappedVolume - trapped) < 1e-12, "joining preserves trapped air");
  assert.ok(Math.abs(amount(f) / start - 1) < 0.01);
  const released = f.sweep(0.53, 1.48, 0.93, 1.48, 0.155);
  assert.ok(released > 0);
  const remaining = f.trappedVolume;
  assert.ok(Math.abs(remaining + released - trapped) < 1e-12, "the outlet counts before the next frame");
  f.tick(1 / 60);
  assert.equal(f.trappedVolume, remaining);
  const partial = amount(f);
  settle(f);
  assert.equal(f.trappedVolume, remaining);
  assert.ok(partial < start && partial > amount(f));
  assert.equal(components(f).length, pockets.length - 1);
  assert.ok(Math.abs((start - amount(f)) / pockets[0].volume - 1) < 0.01);
});

test("an oblique swipe carries the pocket without scattering tiny fragments", () => {
  const f = new AirFilm(layout),
    before = components(f);
  for (let i = 0; i < 32; ++i) {
    const d = 0.125 / 32;
    f.sweep(0.485 + i * d, 1.43 - i * d, 0.485 + (i + 1) * d, 1.43 - (i + 1) * d, 0.163);
    f.tick(1 / 60);
  }
  settle(f);
  const after = components(f);
  assert.equal(after.length, before.length);
  assert.ok(after[0].center > before[0].center + 0.1);
  assert.ok(Math.abs(after[0].volume / before[0].volume - 1) < 0.01);
});

test("a short swipe with the finger slightly past a tiny bubble can still vent it", () => {
  const f = new AirFilm(layout),
    n = components(f).length;
  assert.ok(f.sweep(0.136, 1.58, 0.06, 1.58, 0.155) > 0);
  settle(f);
  assert.equal(components(f).length, n - 1);
});

test("cancelling restores the same texture and resumes any prior venting in progress", () => {
  const f = new AirFilm(layout),
    trapped = f.trappedVolume,
    data = f.data,
    initial = data.slice(),
    undo = f.checkpoint();
  f.sweep(0.42, 1.504, 0.98, 1.504, 0.163);
  f.tick(1 / 60);
  const partial = data.slice(),
    remaining = f.trappedVolume,
    undoAgain = f.checkpoint();
  settle(f);
  const expected = data.slice();
  f.sweep(0.7, 0.7, 1.1, 0.7, 0.163);
  settle(f);
  assert.notDeepEqual(data, expected);
  assert.ok(f.trappedVolume < remaining && remaining < trapped);
  undoAgain();
  assert.equal(f.trappedVolume, remaining);
  assert.deepEqual(data, partial);
  settle(f);
  assert.deepEqual(data, expected);
  undo();
  assert.equal(f.trappedVolume, trapped);
  assert.equal(data, f.data);
  assert.deepEqual(data, initial);
  assert.equal(f.tick(1 / 60), false);
});

test("four broad swipes clear varied layouts with sparse or frequent touch samples", () => {
  for (const seed of [0, 14271, layout, 0xffffffff, 1544364, 3088721, 6200192]) {
    for (const [steps, w] of [
      [1, 0.155],
      [32, 0.175],
    ]) {
      const f = new AirFilm(seed, 0);
      f.lay(1.2, steps === 1 ? 0.5 : 0.1);
      f.lay(2.1, steps === 1 ? 0.5 : 0.9);
      for (let x = 0.125; x < 1; x += 0.25) {
        for (let i = 0; i < steps; ++i) {
          f.sweep(x, 0.07 + (i * 1.96) / steps, x, 0.07 + ((i + 1) * 1.96) / steps, w);
          f.tick(1 / 60);
        }
      }
      settle(f);
      assert.equal(amount(f), 0);
      assert.equal(f.empty, true);
      assert.equal(f.trappedVolume, 0);
      f.lay(2.1, 0.5);
      assert.equal(amount(f), 0, "an already attached sheet cannot trap fresh air");
      assert.equal(f.sweep(0, 0, 1, 2.1, w), 0);
      assert.equal(f.tick(1 / 60), false);
    }
  }
});
