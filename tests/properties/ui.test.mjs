import assert from "node:assert/strict";
import { property } from "./property.mjs";
import { createParameterHistory } from "../../website/ui/parameter-history-core.ts";
import { runPreviewFrames } from "../../website/ui/preview-frames.ts";

// Only the browser event loop is simulated. Both controllers are the same modules used by the site.
function withGlobals(values, callback) {
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [key, value] of Object.entries(values))
      Object.defineProperty(globalThis, key, { value, configurable: true });
    callback();
  } finally {
    for (const key of Object.keys(values)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
  }
}

function historyTrace(rng) {
  return Array.from({ length: rng.int(20, 100) }, () => {
    const action = rng.pick(["edit", "edit", "batch", "undo", "redo", "reset", "clear"]);
    const changes = Array.from({ length: action === "batch" ? rng.int(1, 8) : 1 },
      () => [rng.int(0, 2), rng.int(-3, 3)]);
    return [action, changes];
  });
}

property("Parameter history restores complete user gestures and discards stale redo branches", historyTrace, trace => {
  const document = Object.assign(new EventTarget(), { activeElement: null });
  const host = Object.assign(new EventTarget(), { ownerDocument: document });
  withGlobals({ window: new EventTarget(), document }, () => {
    const history = createParameterHistory(host);
    const values = [0, 0, 0];
    const edit = values.map((_, i) => history.toolValue(i, () => values[i], n => { values[i] = n; }));
    // Independent oracle: keep snapshots of entire user-visible configurations.
    let states = [[0, 0, 0]], cursor = 0;
    for (const [action, changes] of trace) {
      const expected = [...states[cursor]];
      if (action === "undo" || action === "redo") {
        const possible = action === "undo" ? cursor > 0 : cursor < states.length - 1;
        assert.equal(history[action](), possible);
        if (possible) cursor += action === "undo" ? -1 : 1;
      } else if (action === "clear") {
        history.clear();
        states = [expected];
        cursor = 0;
      } else {
        if (action === "reset") {
          history.batch(() => history.resetTools());
          expected.fill(0);
        } else {
          const apply = () => {
            for (const [i, value] of changes) {
              edit[i](value);
              expected[i] = value;
            }
          };
          if (action === "batch") history.batch(apply);
          else apply();
        }
        if (expected.some((v, i) => v !== states[cursor][i])) {
          states.splice(cursor + 1, Infinity, expected);
          if (states.length > 101) states.shift();
          cursor = states.length - 1;
        }
      }
      assert.deepEqual(values, states[cursor], action);
      assert.equal(history.canUndo, cursor > 0);
      assert.equal(history.canRedo, cursor < states.length - 1);
      assert.equal(history.canResetTools(), values.some(v => v !== 0));
    }
    history.dispose();
  });
}, { examples: [
  [["edit", [[0, 2]]], ["batch", [[0, 3], [0, 2]]], ["undo"], ["edit", [[2, 1]]], ["redo"]],
  [...Array.from({ length: 110 }, (_, i) => ["edit", [[0, i % 2 + 1]]]), ...Array(110).fill(["undo"])],
] });

function frameTrace(rng) {
  return Array.from({ length: rng.int(20, 80) }, () =>
    [rng.pick(["tick", "tick", "hide", "show", "leave", "enter"]), rng.int(0, 10000)]);
}

property("Offscreen and background previews suspend work and resume with zero elapsed time", frameTrace, trace => {
  const document = Object.assign(new EventTarget(), { hidden: false });
  const frames = new Map(), observed = {};
  const canvas = {};
  let serial = 0, inView = true, time = 0, previous;
  class IntersectionObserver {
    constructor(listener) { observed.notify = value => listener([{ isIntersecting: value }]); }
    observe(element) { assert.equal(element, canvas); }
    disconnect() { observed.disconnected = true; }
  }
  withGlobals({
    document, IntersectionObserver,
    requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame(id) { frames.delete(id); },
  }, () => {
    const samples = [];
    const stop = runPreviewFrames(canvas, (now, elapsed) => samples.push([now, elapsed]));
    for (const [action, delta] of trace) {
      time += delta;
      const count = samples.length;
      if (action === "tick") {
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(callback => callback(time));
        if (inView && !document.hidden) {
          assert.deepEqual(samples[count], [time, previous === undefined ? 0 : (time - previous) / 1000]);
          previous = time;
        }
      } else if (action === "hide" || action === "show") {
        document.hidden = action === "hide";
        document.dispatchEvent(new Event("visibilitychange"));
      } else {
        inView = action === "enter";
        observed.notify(inView);
      }
      const visible = inView && !document.hidden;
      if (!visible) previous = undefined;
      assert.equal(frames.size, Number(visible));
      assert.equal(samples.length - count, Number(visible && action === "tick"));
    }
    stop();
    document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(frames.size, 0);
    assert.equal(observed.disconnected, true);
  });
}, { examples: [[["tick", 0], ["hide", 10], ["tick", 99999], ["leave", 1], ["show", 1], ["enter", 1], ["tick", 20]]] });
