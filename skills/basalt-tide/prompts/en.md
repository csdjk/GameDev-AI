## Effect goal
Basalt Tide — A glowing fault races ahead of a wave of basalt spires, hot grit and flying rocks.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Instance clusters of faceted spires. Delay eruption by horizontal position, draw molten veins on warped cellular boundaries, open cracks just ahead of each cluster and rotate debris through a bouncing arc.

Loop every 4.5 seconds starting at 2.03 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Spire height (spireHeight) = {{spireHeight}} [0.45, 1.3]
- Slant (slant) = {{slant}} [0, 1.7]
- Vein intensity (heat) = {{heat}} [0, 2]
- Debris lift (eject) = {{eject}} [0.25, 1.5]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Taller spires stay rooted. Dim the veins and check that the facets remain legible.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
