## Effect goal
Lightning Rift — A violet cut opens onto a field of stars. Forks of lightning trace its edges as the gap closes.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Gather stardust at the tip. Sweep a white-violet blade along a tilted arc and part the edges behind it. Peel two waves away from the blue and magenta rims. Project the local view ray onto separate layers of nebula, stars and a dark ringed planet. Mask the view as the aperture closes without stretching the planet. Discharge jagged bolts in staggered pulses along both edges. Start each fork at a sampled point on its parent. Spin faceted shards outward and draw them back with the stardust. Seal the ends first and sweep a fine return stroke through the seam, trailing sparks.

Use a 2.8 second loop starting at 0.93 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Cut angle (angleDeg) = {{angleDeg}} [-45, 45]
- Aperture (opening) = {{opening}} [0.05, 0.42]
- Arc reach (fork) = {{fork}} [0.15, 1.6]
- Stardust (stars) = {{stars}} [0.05, 1]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Rotate the cut and its arcs together. Orbit to see the planet shift against the nebula. Narrow the aperture to hide more of the planet while retaining a bright rim.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
