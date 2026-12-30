---
name: rainbow-black-hole
description: "Render a ten-second black hole, gravitational lens and supernova with Three.js, GLSL and WGSL."
---

# Rainbow Black Hole

This example adapts the geometry, motion curves and shader formulas from [Rainbow Black Hole](https://00gamedevs.com/en/effects/rainbow-black-hole/) by 00GameDevs (@00vchannel). See the [MIT license](LICENSE).

Run `npm install` and `npm run dev` inside the extracted package. The example opens at `/examples/`. Use a secure context or localhost for WebGPU.

## Studio integration

Pass the existing Three.js scene, perspective camera, WebGL renderer and post-effect registration function to `createDemo` in [src/index.ts](src/index.ts). Keep the host's standard stage, lighting and post-processing. Fit the 38° camera to `previewBounds()` along `homeOffset`, looking at (0, -1.5, 0). Set `cameraManagedByHost` when the host already fits the viewport. Portrait views widen during collapse and recover as the blast fades. Use `studioBounds` to size the reflective floor independently of the first visible frame. Its lower edge sits 14.5 units below the core at default size and moves down when enlarged. The compact standalone example supplies a grid for orientation.

Use [entry.json](entry.json) for control values. Call `set(values)` on changes. The host advances visual time by the frame delta capped at 50 ms times the selected speed, loops at 10 seconds if requested, and calls `update(visualSeconds)` before rendering. A paused edit reuses the same time. Reset visual time to zero for replay. Dispose the demo before releasing the host renderer.

The WebGL2 path draws the effect into the scene and warps its HDR output. WebGPU uses the same procedural geometry and timeline, imports studio color and depth, then draws the layers and lens with WGSL. The studio retains its WebGL2 floor reflection and presentation. The bridge compacts HDR into 8-bit canvas copies, so small differences can appear on highlights. Keep the unmodified WebGL2 path active while pipelines compile. If WebGPU fails, the status reports the fallback. Select WebGL2 and then WebGPU to retry.

## Visual checks

Compare both backends at 0.56, 3.5, 8.56, 8.79 and 9.14 seconds. Check the brief white flash, foreground ribbon crossings, dark core, paired jets and delayed second shockwave. Orbit to check occlusion and the far arcs. Turn off lensing to inspect the unwarped frame.
