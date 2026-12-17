## Effect goal
Crescent Wake — A turquoise crescent breaks free of the swing and scores a bright seam in the floor.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Sweep a fan from a pivot. Use a parabolic edge and tapered inner arc for the travelling crescent. Stagger fine spectral trails along its path. Light the trench only up to the front and cast sparks on ballistic paths.

Loop every 3.6 seconds starting at 1.56 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Arc height (arcHeight) = {{arcHeight}} [0.55, 1.18]
- Curvature (curve) = {{curve}} [0.4, 1.5]
- Trail length (trail) = {{trail}} [0.15, 1.6]
- Edge width (edgeWidth) = {{edgeWidth}} [0.35, 1.8]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Increasing height separates the tips. Longer streaks must leave the front unchanged.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
