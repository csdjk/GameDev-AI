import assert from "node:assert/strict";
import test from "node:test";
import {
  relativeLuminance, contrastRatio, normalizeHex, easingSample, difficultyCurve,
  resourceEconomy, attackPhase, guardState, springSample, frameBudget,
} from "../../website/catalog/concept-lab-models.ts";

const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, a + " ≈ " + b);

test("sRGB contrast agrees with reference extrema and does not round an AA boundary upward", () => {
  close(relativeLuminance("#000000"), 0);
  close(relativeLuminance("#ffffff"), 1);
  close(relativeLuminance("#ff0000"), 0.2126);
  close(relativeLuminance("#00ff00"), 0.7152);
  close(relativeLuminance("#0000ff"), 0.0722);
  close(contrastRatio("#000000", "#ffffff"), 21);
  close(contrastRatio("#123abc", "#123abc"), 1);
  close(contrastRatio("#123abc", "#edcbaa"), contrastRatio("#edcbaa", "#123abc"));
  assert.ok(contrastRatio("#777777", "#ffffff") < 4.5);
  assert.ok(contrastRatio("#767676", "#ffffff") > 4.5);
  assert.ok(contrastRatio("#888888", "#ffffff") >= 3 && contrastRatio("#888888", "#ffffff") < 4.5);
  assert.equal(normalizeHex(" A0B1C2 "), "#a0b1c2");
  assert.equal(normalizeHex("#12oops"), null);
});

test("each easing traverses exactly one unit and reported speed matches the position derivative", () => {
  for (const curve of ["linear", "in-quad", "out-quad", "smoothstep"]) {
    close(easingSample(curve, 0).position, 0);
    close(easingSample(curve, 1).position, 1);
    let previous = 0;
    for (let i = 0; i <= 100; i++) {
      const value = easingSample(curve, i / 100);
      assert.ok(value.position >= previous && value.position >= 0 && value.position <= 1);
      assert.ok(value.velocity >= 0);
      previous = value.position;
    }
    for (const t of [0.12, 0.35, 0.64, 0.88]) {
      const h = 1e-5;
      const derivative = (easingSample(curve, t + h).position - easingSample(curve, t - h).position) / (2 * h);
      close(derivative, easingSample(curve, t).velocity, 1e-8);
    }
  }
  assert.ok(easingSample("in-quad", 0.25).position < 0.25);
  assert.ok(easingSample("out-quad", 0.25).position > 0.25);
});

test("difficulty changes only the intended baseline or recurring recovery levels", () => {
  const plain = difficultyCurve(0.35, 0, 5), rested = difficultyCurve(0.35, 0.5, 5);
  assert.equal(rested.length, 20);
  assert.deepEqual(rested.filter(row => row.recovery).map(row => row.level), [5, 10, 15, 20]);
  rested.forEach((row, index) => {
    close(row.baseline, plain[index].baseline);
    assert.ok(row.challenge >= 0 && row.challenge <= row.baseline);
    if (row.recovery) assert.ok(row.challenge < plain[index].challenge);
    else close(row.challenge, plain[index].challenge);
  });
  assert.ok(difficultyCurve(0.8, 0.5, 5).at(-1).baseline > rested.at(-1).baseline);
});

test("resource flow conserves inventory and limits spending when stock is exhausted", () => {
  for (const [source, sink, initial] of [[6, 8, 30], [0, 20, 0], [20, 0, 100], [0, 20, 31], [7, 7, 0]]) {
    const rows = resourceEconomy(source, sink, initial);
    rows.forEach((row, index) => {
      assert.ok(row.stock >= 0 && row.spent >= 0 && row.spent <= sink);
      close(row.stock, initial + row.totalEarned - row.totalSpent);
      if (index) {
        close(row.spent + row.unmet, sink);
        assert.ok(row.spent <= rows[index - 1].stock + source);
      }
    });
  }
  assert.equal(resourceEconomy(6, 8, 30)[18].stock, 0);
  assert.equal(resourceEconomy(6, 8, 30)[18].spent, 6);
  assert.equal(resourceEconomy(6, 8, 30)[18].unmet, 2);
});

test("attack windows have unambiguous boundaries and end in a complete state", () => {
  const args = [0.8, 0.2, 0.6], total = 1.6;
  assert.equal(attackPhase(0, ...args).phase, "windup");
  assert.equal(attackPhase((0.8 - 1e-6) / total, ...args).phase, "windup");
  assert.equal(attackPhase(0.8 / total, ...args).phase, "active");
  assert.equal(attackPhase((1 - 1e-6) / total, ...args).phase, "active");
  assert.equal(attackPhase(1 / total, ...args).phase, "recovery");
  assert.equal(attackPhase(1, ...args).phase, "complete");
  assert.equal(attackPhase(0.5, 2, 0.1, 0.1).phase, "windup");
  assert.equal(attackPhase(0.5, 0.1, 2, 0.1).phase, "active");
});

test("guard states honor inclusive range boundaries and visibility takes priority", () => {
  assert.equal(guardState(3, true), "attack");
  assert.equal(guardState(3.001, true), "chase");
  assert.equal(guardState(12, true), "chase");
  assert.equal(guardState(12.001, true), "patrol");
  for (const distance of [0, 3, 8, 12, 20]) assert.equal(guardState(distance, false), "patrol");
});

test("analytic springs satisfy initial conditions, the differential equation and energy dissipation", () => {
  for (const zeta of [0, 0.05, 0.25, 0.999999, 1, 1.000001, 2, 3]) {
    for (const frequency of [0.5, 1, 2.5]) {
      const omega = 2 * Math.PI * frequency;
      assert.deepEqual(springSample(0, zeta, frequency), { displacement: 1, velocity: 0 });
      let previousEnergy = 1;
      let previousX = 1;
      for (let i = 0; i <= 800; i++) {
        const sample = springSample(i / 200, zeta, frequency);
        assert.ok(Number.isFinite(sample.displacement) && Number.isFinite(sample.velocity));
        assert.ok(Math.abs(sample.displacement) <= 1 + 1e-10);
        const energy = sample.displacement ** 2 + (sample.velocity / omega) ** 2;
        assert.ok(energy <= previousEnergy + 1e-9, "damping cannot add energy");
        if (zeta === 0) close(energy, 1, 1e-9);
        if (zeta >= 1) {
          assert.ok(sample.displacement >= -1e-10);
          assert.ok(sample.displacement <= previousX + 1e-10);
        }
        previousEnergy = energy; previousX = sample.displacement;
      }
      for (const time of [0.12, 0.37, 0.94]) {
        const h = 1e-5, a = springSample(time - h, zeta, frequency), b = springSample(time + h, zeta, frequency), value = springSample(time, zeta, frequency);
        close((b.displacement - a.displacement) / (2 * h), value.velocity, 2e-6);
        const acceleration = (b.velocity - a.velocity) / (2 * h);
        close(acceleration + 2 * zeta * omega * value.velocity + omega * omega * value.displacement, 0, 1e-4);
      }
    }
  }
  for (const time of [0.01, 0.2, 0.8, 2]) {
    close(springSample(time, 1 - 1e-8, 1).displacement, springSample(time, 1, 1).displacement, 1e-7);
    close(springSample(time, 1 + 1e-8, 1).displacement, springSample(time, 1, 1).displacement, 1e-7);
    assert.ok(springSample(time, 2, 1).displacement > springSample(time, 1, 1).displacement);
  }
  assert.ok(springSample(0.5, 0.25, 1).displacement < 0, "underdamped comparison overshoots");
});

test("frame throughput uses overlapping work, obeys the target cap and exposes headroom", () => {
  const gpuBound = frameBudget(8, 20, 60);
  close(gpuBound.fps, 50);
  assert.equal(gpuBound.limiting, "gpu");
  assert.equal(gpuBound.withinBudget, false);
  close(frameBudget(1, 20, 60).fps, gpuBound.fps, 1e-10);
  close(frameBudget(8, 20, 30).fps, 30);
  close(frameBudget(40, 20, 60).fps, 25);
  assert.equal(frameBudget(40, 20, 60).limiting, "cpu");
  assert.equal(frameBudget(20, 20, 60).limiting, "balanced");
  for (const fps of [30, 60, 90, 120, 144]) {
    const result = frameBudget(1, 1, fps);
    close(result.fps, fps, 1e-9);
    close(result.budget, 1000 / fps, 1e-9);
    assert.ok(result.withinBudget && result.headroom > 0);
  }
});
