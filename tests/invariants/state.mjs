import assert from "node:assert/strict";
import { createParameterHistory } from "../../website/ui/parameter-history-core.ts";
import { runPreviewFrames } from "../../website/ui/preview-frames.ts";
import {
  clearPreviewSettings,
  previewLink,
} from "../../website/unity/preview-link.ts";
import {
  bindInspectorTabs,
  showInspectorTab,
} from "../../website/ui/inspector-tabs.ts";

// Isolated Node process. Only the browser primitives / value setters are replaced.
function environment(values) {
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, value });
}

function checkHistory(trace) {
  const document = Object.assign(new EventTarget(), { activeElement: null });
  environment({ document, window: new EventTarget() });
  const history = createParameterHistory(
    Object.assign(new EventTarget(), { ownerDocument: document }),
  );
  const fields = [0, 0];
  const writes = fields.map((_, i) =>
    history.toolValue(
      i,
      () => fields[i],
      (v) => {
        fields[i] = v;
      },
    ),
  );
  let snapshots = [[0, 0]],
    cursor = 0;
  for (const op of trace) {
    const [x, y] = snapshots[cursor];
    let next;
    if (op === "undo") {
      assert.equal(history.undo(), cursor > 0);
      cursor = Math.max(0, cursor - 1);
    } else if (op === "redo") {
      assert.equal(history.redo(), cursor + 1 < snapshots.length);
      cursor = Math.min(snapshots.length - 1, cursor + 1);
    } else if (op === "clear") {
      history.clear();
      snapshots = [[x, y]];
      cursor = 0;
    } else {
      if (op === "x") {
        writes[0](1 - x);
        next = [1 - x, y];
      }
      if (op === "y") {
        writes[1](1 - y);
        next = [x, 1 - y];
      }
      if (op === "xy") {
        history.batch(() => {
          writes[0](1 - x);
          writes[1](1 - y);
        });
        next = [1 - x, 1 - y];
      }
      if (op === "nothing") {
        history.batch(() => {
          writes[1](1 - y);
          writes[1](y);
        });
        next = [x, y];
      }
      if (next[0] !== x || next[1] !== y) {
        snapshots.splice(++cursor, Infinity, next);
        if (snapshots.length > 101) {
          snapshots.shift();
          cursor--;
        }
      }
    }
    assert.deepEqual(fields, snapshots[cursor]);
    assert.equal(history.canUndo, cursor > 0);
    assert.equal(history.canRedo, cursor + 1 < snapshots.length);
  }
  history.dispose();
}

const alphabet = ["x", "y", "xy", "nothing", "undo", "redo", "clear"];
let histories = 0;
function historyWords(prefix) {
  if (prefix.length === 5) {
    checkHistory(prefix);
    histories++;
    return;
  }
  for (const action of alphabet) historyWords([...prefix, action]);
}
historyWords([]);
checkHistory([
  ...Array(101).fill("x"),
  ...Array(101).fill("undo"),
  ...Array(101).fill("redo"),
]);
console.log(
  "H1-H3: " +
    histories +
    " length-5 operation words; all prefixes checked, plus a 101-edit history cap trace.",
);

// Explore all reachable states in the finite quotient specified in docs/invariants/state.md.
// Replay each representative through the original callbacks before inspecting its successor.
function frameTrace(ops) {
  const document = Object.assign(new EventTarget(), { hidden: false });
  let observe,
    serial = 0,
    now = 1000,
    shown = true,
    live = true,
    previous;
  const queue = new Map(),
    actual = [];
  class IO {
    constructor(callback) {
      observe = callback;
    }
    observe() {}
    disconnect() {
      observe = undefined;
    }
  }
  environment({
    document,
    IntersectionObserver: IO,
    requestAnimationFrame(fn) {
      queue.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame(id) {
      queue.delete(id);
    },
  });
  const stop = runPreviewFrames({}, (n, dt) => actual.push([n, dt]));
  for (const op of ops) {
    now += 17;
    const canRender = live && shown && !document.hidden;
    const count = actual.length;
    if (op === "frame") {
      for (const [id, fn] of [...queue]) {
        queue.delete(id);
        fn(now);
      }
      if (canRender) {
        assert.deepEqual(actual[count], [
          now,
          previous === undefined ? 0 : (now - previous) / 1000,
        ]);
        previous = now;
      }
    } else if (op === "stop") {
      stop();
      live = false;
    } else if (op === "show-tab" || op === "hide-tab") {
      document.hidden = op === "hide-tab";
      document.dispatchEvent(new Event("visibilitychange"));
    } else if (live) {
      shown = op === "enter";
      observe([{ isIntersecting: shown }]);
    }
    if (!live || !shown || document.hidden) previous = undefined;
    assert.equal(queue.size, Number(live && shown && !document.hidden));
    assert.equal(actual.length - count, Number(op === "frame" && canRender));
  }
  const key = live
    ? JSON.stringify([shown, document.hidden, previous !== undefined])
    : "stopped";
  stop();
  return key;
}
const events = ["enter", "leave", "show-tab", "hide-tab", "frame", "stop"];
const representatives = new Map([[frameTrace([]), []]]);
let edges = 0;
for (const word of representatives.values()) {
  for (const event of events) {
    const next = [...word, event],
      key = frameTrace(next);
    if (!representatives.has(key)) representatives.set(key, next);
    edges++;
  }
}
console.log(
  "F1-F3: " +
    representatives.size +
    " reachable scheduler classes, " +
    edges +
    " transition checks.",
);

environment({ document: { getElementById: () => null } });
const samples = [-2, -1, 0, 0.25, 0.5, 1, 2, 3, 4, null, "1"];
let shares = 0;
for (const a of samples)
  for (const b of samples)
    for (const integer of [false, true]) {
      const bounds = [0, 3];
      const field = {
        value: 1,
        min: bounds[0],
        max: bounds[1],
        integer,
        label: "_Test",
        set(n) {
          this.value = n;
        },
      };
      const view = {
        parameters: new Map([["Material", [field]]]),
        restoreCamera() {},
        cameraState: () => "pose",
        pausedTime: () => null,
        manualEdit() {},
      };
      const input = new URLSearchParams({ q: "survives" });
      for (const v of [a, b])
        input.append("edit", JSON.stringify(["Material", "_Test", v]));
      const state = previewLink(view, input),
        url = new URL("https://example.test/?tag=a&tag=b");
      const expected = [a, b].filter(Number.isFinite).at(-1);
      const clamped =
        expected === undefined ? 1 : Math.max(0, Math.min(expected, 3));
      assert.equal(field.value, integer ? Math.round(clamped) : clamped);
      state.write(url);
      const serialized = url.href;
      previewLink(view, url.searchParams).write(url);
      assert.equal(url.href, serialized);
      clearPreviewSettings(url.searchParams);
      assert.deepEqual(
        [...url.searchParams],
        [
          ["tag", "a"],
          ["tag", "b"],
        ],
      );
      shares++;
    }
console.log(
  "S1-S3: " +
    shares +
    " order/type cases, canonical serialization and query cleanup.",
);

let configurations = 0;
const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
for (let size = 1; size <= 5; size++)
  for (let mask = 1; mask < 2 ** size; mask++) {
    const panels = Array.from({ length: size }, () => ({ hidden: false }));
    environment({ document: { getElementById: (id) => panels[Number(id)] } });
    const tabs = panels.map((_, i) => ({
      hidden: !(mask & (1 << i)),
      disabled: false,
      tabIndex: 0,
      getAttribute: () => String(i),
      setAttribute(name, v) {
        this[name] = v;
      },
      focus() {},
    }));
    const visible = tabs.filter((tab) => !tab.hidden);
    for (const [i, active] of visible.entries()) {
      showInspectorTab(tabs, active);
      assert.deepEqual(
        tabs.filter((t) => t.tabIndex === 0),
        [active],
      );
      assert.deepEqual(
        tabs.filter((t) => t["aria-selected"] === "true"),
        [active],
      );
      assert.deepEqual(
        tabs.filter((_, i) => !panels[i].hidden),
        [active],
      );
      for (const [j, key] of keys.entries()) {
        const target =
          visible[
            [
              (i - 1 + visible.length) % visible.length,
              (i + 1) % visible.length,
              0,
              visible.length - 1,
            ][j]
          ];
        let selected;
        bindInspectorTabs(tabs, (tab) => {
          selected = tab;
        });
        active.onkeydown({ key, preventDefault() {} });
        assert.equal(selected, target);
        configurations++;
      }
    }
  }
console.log(
  "I1-I2: " +
    configurations +
    " active-tab, visibility-mask and navigation-key combinations.",
);

// A recorded batch is a grouping operation, not an atomic transaction.
{
  const document = Object.assign(new EventTarget(), { activeElement: null });
  environment({ document, window: new EventTarget() });
  const h = createParameterHistory(
    Object.assign(new EventTarget(), { ownerDocument: document }),
  );
  let value = 0;
  const set = h.toolValue(
    "x",
    () => value,
    (v) => {
      value = v;
    },
  );
  const interrupted = new Error("interrupted caller");
  assert.throws(
    () =>
      h.batch(() => {
        set(1);
        throw interrupted;
      }),
    (e) => e === interrupted,
  );
  console.log(
    "H4 exception-atomicity sample after interrupted batch: value=" +
      value +
      ", undo=" +
      h.canUndo,
  );
  h.dispose();
}
