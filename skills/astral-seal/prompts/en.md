## Effect goal
Astral Seal — Star polygons, ticks and arc glyphs counter-rotate on separate planes beneath a golden pillar.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Draw ticks, varied glyphs and a star polygon on three horizontal polar distance fields. Unfold them in sequence and counter-rotate the layers. Antialias fine strokes with screen derivatives. Raise a floating star above a dim pillar and orbit points along two tilted tracks.

Use a 4 second loop starting at 1.24 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Star points (points) = {{points}} [5, 10]
- Layer spacing (separation) = {{separation}} [0.06, 0.38]
- Glyph speed (spinRate) = {{spinRate}} [0.05, 1.5]
- Beam radius (column) = {{column}} [0.04, 0.36]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Point count rebuilds the star. Orbit low to inspect the gaps between all three layers.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
