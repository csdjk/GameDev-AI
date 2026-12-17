## Effect goal
Vesper Duel — Basalt meets a rose shield. The panes form a sword, a crescent strikes and a rose window fills with light.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.Use a redistributable rigged mannequin with an idle loop, or animate articulated ellipsoids procedurally. Expect different silhouettes and strides.

## Implementation
Pose a caster raising a twelve-petal glass shield on the left, an attacker summoning spires on the right and projected window light behind. Advance molten spires right to left for four seconds with three shield strikes. Spiral those same panes into a sword, swing and release a trailing crescent. Hold on impact, plane-clip the mannequin with molten backfaces, then brighten the window shafts and dust.

Loop every 15 seconds starting at 3.24 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Spire height (spireHeight) = {{spireHeight}} [0.45, 1.3]
- Shield recoil (impact) = {{impact}} [0.1, 1.8]
- Helix radius (whirl) = {{whirl}} [0.25, 1.45]
- Crescent trail (trail) = {{trail}} [0.15, 1.6]
- Cut angle ° (cutAngle) = {{cutAngle}} [-48, 48]
- Beam density (density) = {{density}} [0.1, 2]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Slow down to inspect the order of impact, guard and counter. Seeking repeatedly to the strike must restore the same frame.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
