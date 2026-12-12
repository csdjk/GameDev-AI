import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { property } from './property.mjs';

// Run the gallery's actual TypeScript sampler with varied input delivery rates.
const vite = await createServer({
  root: 'website', configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { createWaterStroke, waterStrokeIntervalMs, waterStrokeMinimumIntervalMs } = await vite.ssrLoadModule('/ui/water-stroke.ts');
const { waterImpulses } = await vite.ssrLoadModule('/water-impulses.ts');
after(() => vite.close());

function recorder() {
  const segments = [], calls = [];
  const stroke = createWaterStroke((segment, replace) => {
    const saved = structuredClone(segment);
    for (const point of [saved.start, saved.end, saved.bend].filter(Boolean)) {
      for (const key of ['x', 'y', 'time']) assert.ok(Number.isFinite(point[key]), key + ' must remain finite');
      assert.ok(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1);
    }
    assert.ok(Number.isFinite(saved.amplitude) && saved.amplitude > 0);
    assert.ok(saved.start.time <= saved.end.time, 'wave birth times must not run backwards within a segment');
    if (replace) {
      assert.ok(segments.length > 0, 'only an existing live segment can be extended');
      segments[segments.length - 1] = saved;
    } else segments.push(saved);
    calls.push({ segment: saved, replace });
  });
  return { stroke, segments, calls };
}

function near(a, b, epsilon = 1e-6) {
  assert.ok(Math.abs(a - b) <= epsilon, `${a} differs from ${b}`);
}

property('water-drag: fast and slow event streams leave a continuous path with a bounded number of wave sources',
  rng => ({ hz: rng.pick([20, 30, 60, 120, 240, 500, 1000]), duration: rng.int(250, 2500),
    start: { x: rng.int(5, 25) / 100, y: rng.int(10, 25) / 100 },
    end: { x: rng.int(65, 95) / 100, y: rng.int(65, 90) / 100 } }),
  ({ hz, duration, start, end }) => {
    const { stroke, segments } = recorder();
    stroke.begin(start, 0, 1000);
    const count = Math.max(1, Math.ceil(duration * hz / 1000));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      stroke.move({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t },
        duration * t / 1000, 1000 + duration * t);
    }
    assert.ok(segments.length > 1);
    assert.ok(segments.length <= 2 + Math.ceil(duration / waterStrokeIntervalMs), 'pointer event frequency must not grow the shader source count');
    near(segments[0].start.x, start.x);
    near(segments[0].start.y, start.y);
    near(segments.at(-1).end.x, end.x);
    near(segments.at(-1).end.y, end.y);
    for (let i = 1; i < segments.length; i++) {
      near(segments[i].start.x, segments[i - 1].end.x);
      near(segments[i].start.y, segments[i - 1].end.y);
      near(segments[i].start.time, segments[i - 1].end.time);
    }
  });

property('water-drag: holding a stationary pointer never floods the ripple history',
  rng => ({ x: rng.int(0, 100) / 100, y: rng.int(0, 100) / 100, hz: rng.pick([30, 60, 240, 1000]) }),
  ({ x, y, hz }) => {
    const { stroke, calls } = recorder();
    stroke.begin({ x, y }, 2, 1000);
    const initial = calls.length;
    assert.ok(initial > 0, 'a press should create a local disturbance');
    for (let i = 1; i <= hz * 2; i++) stroke.move({ x, y }, 2 + i / hz, 1000 + i / hz * 1000);
    assert.equal(calls.length, initial);
  });

property('water-drag: leaving and re-entering the surface never creates a bridge across the gap',
  rng => ({ x: rng.int(5, 30) / 100, y: rng.int(5, 30) / 100, endX: rng.int(70, 95) / 100, endY: rng.int(70, 95) / 100 }),
  ({ x, y, endX, endY }) => {
    const { stroke, calls } = recorder();
    stroke.begin({ x, y }, 1, 1000);
    stroke.move({ x: x + .04, y: y + .03 }, 1.1, 1100);
    stroke.break();
    const before = calls.length;
    stroke.move({ x: endX, y: endY }, 1.2, 1200);
    assert.equal(calls.length, before + 1);
    const next = calls.at(-1);
    assert.equal(next.replace, false);
    near(next.segment.start.x, endX);
    near(next.segment.start.y, endY);
    near(next.segment.end.x, endX);
    near(next.segment.end.y, endY);
  });

test('water-drag: a single fast pointer jump covers the whole interval', () => {
  const { stroke, segments } = recorder();
  stroke.begin({ x: .1, y: .2 }, 0, 1000);
  stroke.move({ x: .9, y: .8 }, .01, 1010);
  const current = segments.at(-1);
  near(current.start.x, .1);
  near(current.start.y, .2);
  near(current.end.x, .9);
  near(current.end.y, .8);
});

test('water-drag: paused preview still receives finite, spatially continuous input', () => {
  const { stroke, segments } = recorder();
  stroke.begin({ x: .1, y: .3 }, 4, 1000);
  for (let i = 1; i <= 100; i++) stroke.move({ x: .1 + i * .007, y: .3 }, 4, 1000 + i * 10);
  near(segments.at(-1).end.x, .8);
  assert.ok(segments.every(segment => segment.start.time === 4 && segment.end.time === 4));
});

test('water-drag: invalid coordinates and clocks cannot poison a valid stroke', () => {
  for (const invalid of [NaN, Infinity, -Infinity]) for (const field of ['x', 'y', 'time', 'stamp']) {
    const { stroke, calls } = recorder();
    stroke.begin({ x: .2, y: .2 }, 2, 1000);
    const before = calls.length;
    const point = { x: .4, y: .5 };
    let time = 2.1, stamp = 1100;
    if (field === 'time') time = invalid;
    else if (field === 'stamp') stamp = invalid;
    else point[field] = invalid;
    assert.doesNotThrow(() => stroke.move(point, time, stamp));
    assert.equal(calls.length, before, field + ' should not write a non-finite wave');
    stroke.move({ x: .6, y: .6 }, 2.2, 1200);
    near(calls.at(-1).segment.end.x, .6);
    near(calls.at(-1).segment.end.y, .6);
  }
});

test('water-drag: resetting simulation time starts a fresh segment', () => {
  const { stroke, calls } = recorder();
  stroke.begin({ x: .1, y: .2 }, 5, 1000);
  stroke.move({ x: .4, y: .5 }, 5.2, 1200);
  stroke.move({ x: .6, y: .7 }, 0, 1300);
  const reset = calls.at(-1);
  assert.equal(reset.replace, false);
  near(reset.segment.start.time, 0);
  near(reset.segment.end.time, 0);
  near(reset.segment.start.x, .6);
  near(reset.segment.end.x, .6);
});

property('water-drag: repeated sharp turns cannot exceed the bounded source rate',
  rng => ({ hz: rng.pick([60, 120, 240, 1000]), duration: rng.int(500, 4000), phase: rng.int(0, 20) }),
  ({ hz, duration, phase }) => {
    const { stroke, segments } = recorder();
    stroke.begin({ x: .5, y: .5 }, 0, 1000);
    const count = Math.ceil(duration * hz / 1000);
    for (let i = 1; i <= count; i++) {
      const time = duration * i / count;
      stroke.move({ x: .5 + .35 * Math.sin(i + phase), y: .5 + .35 * Math.cos(i * 1.7 + phase) },
        time / 1000, 1000 + time);
    }
    assert.ok(segments.length <= 2 + Math.ceil(duration / waterStrokeMinimumIntervalMs));
  });

property('water history: buffers remain bounded and snapshot restores both points and stroke starts',
  rng => ({ capacity: rng.pick([6, 24]), writes: rng.int(50, 1000), value: rng.int(1, 50) / 100 }),
  ({ capacity, writes, value }) => {
    const impulses = waterImpulses(capacity);
    const points = impulses.uniform.value, starts = impulses.starts.value, bends = impulses.bends.value;
    const pointObjects = [...points], startObjects = [...starts], bendObjects = [...bends];
    for (let i = 0; i < capacity; i++) {
      const slot = impulses.add(value, .8, i / 10, .7);
      starts[slot].set(value / 2, .4, i / 20, 0);
      bends[slot].set(value / 3, .6, i / 15, 1);
    }
    const savedPoints = points.map(point => point.toArray()), savedStarts = starts.map(point => point.toArray()), savedBends = bends.map(point => point.toArray());
    const restore = impulses.snapshot();
    for (let i = 0; i < writes; i++) impulses.add(.3, .4, i / 10, 1);
    assert.equal(points.length, capacity);
    assert.equal(starts.length, capacity);
    assert.equal(bends.length, capacity);
    assert.ok(points.every((point, i) => point === pointObjects[i]));
    assert.ok(starts.every((point, i) => point === startObjects[i]));
    assert.ok(bends.every((point, i) => point === bendObjects[i]));
    restore();
    assert.deepEqual(points.map(point => point.toArray()), savedPoints);
    assert.deepEqual(starts.map(point => point.toArray()), savedStarts);
    assert.deepEqual(bends.map(point => point.toArray()), savedBends);
    assert.equal(impulses.add(.2, .3, 10), 0, 'restoring a snapshot must also restore the ring cursor');
  });

test('water history: unrelated ripple lessons retain the original six-slot default', () => {
  assert.equal(waterImpulses().uniform.value.length, 6);
});

test('water-drag: a fast L turn keeps the actual corner instead of drawing a diagonal shortcut', () => {
  for (const paused of [false, true]) {
    const { stroke, segments } = recorder();
    stroke.begin({ x: .2, y: .2 }, 3, 1000);
    stroke.move({ x: .5, y: .2 }, paused ? 3 : 3.01, 1010);
    stroke.move({ x: .5, y: .5 }, paused ? 3 : 3.02, 1020);
    const current = segments.at(-1);
    assert.ok(current.bend, 'a direction change inside one sampling interval must preserve the corner');
    near(current.bend.x, .5);
    near(current.bend.y, .2);
    near(current.end.x, .5);
    near(current.end.y, .5);
  }
});

test('water-drag: a fast reversal retains the far end of the stroke', () => {
  const { stroke, segments } = recorder();
  stroke.begin({ x: .2, y: .3 }, 1, 1000);
  stroke.move({ x: .7, y: .3 }, 1.01, 1010);
  stroke.move({ x: .25, y: .3 }, 1.02, 1020);
  const current = segments.at(-1);
  assert.ok(current.bend);
  near(current.bend.x, .7);
  near(current.bend.y, .3);
  near(current.end.x, .25);
});

test('water history: reset clears every live wave before rewinding playback', () => {
  const impulses = waterImpulses(24);
  for (let i = 0; i < 90; i++) impulses.add(.2, .3, i / 10, 1);
  impulses.bends.value[0].set(.4, .3, 1, 1);
  impulses.clear();
  assert.ok(impulses.uniform.value.every(point => point.w === 0));
  assert.ok(impulses.bends.value.every(point => point.w === 0));
  assert.equal(impulses.add(.2, .3, 0), 0);
});
