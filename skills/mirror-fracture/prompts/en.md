## Effect goal
Mirror Fracture — A mirror cracks from its center. Prism shards tumble apart to expose a violet nebula.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Place more sites near the center of a round mirror. Clip it by perpendicular bisectors into uneven Voronoi shards and light only the polygon boundaries. Tumble pieces outward from the center with view-dependent reflection bands, reveal a spiral nebula, then reassemble.

Use a 3.6 second loop starting at 1.04 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Separation (split) = {{split}} [0.1, 1]
- Tumble (twist) = {{twist}} [0.1, 1.6]
- Edge light (rim) = {{rim}} [0.1, 2]
- Depth offset (depth) = {{depth}} [0, 1]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Lower separation to bring pieces together. Orbit sideways to see depth and tumbling.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
