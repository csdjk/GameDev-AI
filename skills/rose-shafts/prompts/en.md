## Effect goal
Rose Window Rays — Moonlight filters through gilt tracery, catching motes in colored shafts and projecting petals on the floor.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Draw a twelvefold radial rose window. Project it obliquely onto the floor. Integrate the pane colors along each camera ray inside the oblique shaft and tint drifting motes by their beam coordinates.

Loop every 8 seconds starting at 2.1 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Beam slope (slope) = {{slope}} [0.55, 1.25]
- Beam density (density) = {{density}} [0.1, 2]
- Dust density (dust) = {{dust}} [0, 1]
- Projection (projection) = {{projection}} [0, 2]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Orbit and verify the beams stay anchored. Changing incidence should move the floor projection.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
