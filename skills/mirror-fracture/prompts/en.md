## Effect goal
Mirror Fracture — A mirror cracks from its center. Prism shards tumble apart to expose a violet nebula.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Divide a disk of radius 1.23 with eighteen spokes. Lock two opposite spokes to a diameter tilted 28 degrees and jitter the rest. Connect the spokes on rings near 0.14, 0.37, 0.76 and 1.23. Vary the inner nodes, split some cells diagonally and share all boundary positions. Extrude each plate by 0.02 to 0.04 units. Record its pivot and farthest corner. Sample a procedural crescent, mountains and lake ripples using reflected rays. Engrave a gold rim. Perturb the normal near true fracture edges to split cool and warm highlights. Give the corner glints the same transform as their plates and vary their brightness with the reflected direction.

At 0.18 seconds send a streak from lower left to upper right. Dim the mirror and hold its halves slightly displaced along the cut. From 0.44 seconds let the impulse travel away from the cut. Small chips leave short trails while heavier rim plates turn later and scatter to different depths. Spin violet clouds on a recessed mesh. Draw a hot gold stream across the dark core in front and a curved arc behind it, masking the distant arc with the core. Accelerate dust and shards along contracting orbits. Restore the rim first, then sweep gold light outward along the closing seams around 3.2 seconds.

Use a 3.6 second loop starting at 1.04 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Separation (split) = {{split}} [0.1, 1]
- Tumble (twist) = {{twist}} [0.1, 1.6]
- Edge light (rim) = {{rim}} [0.1, 2]
- Depth offset (depth) = {{depth}} [0, 1]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Set playback to 0.25 to see the two halves slip before the burst. Orbit to the side and change the depth offset to compare the near plates with the distant core.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
