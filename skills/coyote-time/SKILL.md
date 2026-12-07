---
name: coyote-time
description: Integrate jump grace into a platformer controller and measure late jump input at a ledge. Use for coyote time, missed ledge jumps, platforming feel, 土狼时间 or 离地晚跳.
---

# Coyote Time

1. Run the standalone experiment in `examples/`. Reproduce a single ledge crossing twice with an 80 ms late press, first with 0 ms and then with 100 ms grace.
2. Extract the grounded-to-air transition and the one-shot eligibility check from `src/index.ts`. Record when support ends on the simulation clock. Invalidate eligibility on jump, on all non-walk-off transitions such as a launch, and on the next accepted input. Re-arm only on a genuine landing.
3. Compare elapsed time using the same units and clock for contact and input. Use the host collision solver for grounded checks. Continue normal gravity while grace is active. Keep input buffering for early presses as a separate policy.
4. Check a grounded press, an 80 ms late press, a press after the window, and a second press during ascent. Test at different refresh rates. Keep touch and keyboard on the same input path.
5. The example exposes `set`, `update(seconds)`, `metrics()` and `dispose`. It installs its input on the preview and its controls, and releases those listeners on teardown.

## Run the example

From the extracted skill directory, run `npm install` and `npm run dev`. Open the printed URL followed by `examples/`. Pass the renderer's canvas and its positioned parent as `canvas` and `container`. Use a perspective camera and call `update` before rendering the host scene. See [the standalone host](examples/main.js) and [the implementation](src/index.ts).
