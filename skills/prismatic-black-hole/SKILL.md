---
name: prismatic-black-hole
description: "Render an orbitable prismatic black hole with an inclined disk, polar jets and starbursts in Three.js."
---

# Prismatic Black Hole

Import `createDemo` from [src/index.ts](src/index.ts) and pass `{ THREE, scene, camera }`. The host owns the WebGL renderer, camera and animation loop. Aim the camera at the origin from `homeOffset` with a 38° vertical field of view. Keep the host's existing studio backdrop and grid. The effect does not install its own environment.

Apply the controls in [entry.json](entry.json) with `set(values)`. Call `update(elapsedSeconds)` once per frame. Keep elapsed time fixed for paused edits and call `dispose()` on removal.

Inspect the disk from above and from its edge. The dark core stays round while the disk compresses and the jets foreshorten. One projected plane shades the textured plasma disk and its secondary curved image analytically. A screen-space pass resamples the opaque scene with a thin point-mass lens approximation, not relativistic ray tracing. Secondary cameras skip the pass. Compare it at the same camera and time with `lens` set to 0 and 1.

The first release starts at 0.56 seconds and repeats every `interval` seconds. Set `burst` to zero for uninterrupted rotation, or inspect the expanding fronts at 0.76 seconds. The `streak` control stretches particle tails without changing their travel time.

For the standalone example, run `npm install` and `npm run dev` in the extracted folder. Open `/examples/` to adjust the effect.
