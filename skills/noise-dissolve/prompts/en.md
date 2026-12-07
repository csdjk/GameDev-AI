## Effect goal
A pale beveled cube erodes into irregular holes with a narrow luminous edge.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Generate fixed-seed multiscale grayscale noise and read its linear red channel. Discard fragments below threshold and tint the surviving band within edge width. Draw both faces and special-case thresholds 0 and 1.

## Current settings
Threshold {{threshold}} [0,1], edge width {{edge}} [0,0.2], edge color {{edgeColor}}, view {{view}} (material/noise/base).

## Acceptance checks
At 0 the cube is intact, at 1 it is gone. Returning to a threshold restores the same holes. Widening the band preserves coverage.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
