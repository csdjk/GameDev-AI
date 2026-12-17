## Effect goal
Ember Brand — Coals swirl at the feet as fire climbs the figure. Flames curl and fork above the shoulders, lighting up seams in the char.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Use a noisy ignition front. Lock char to the initial surface and blend fissures projected along three axes. Light them with local heat. Anchor segmented flame strips to animated vertices and delay the upper bends. Advect layered noise upward to fork and detach the tips. Map the flame field from dark red through orange to near white. Dim foreground flames to preserve the silhouette. Check the ignition front at particle birth. Send out a burst of sparks, let embers rise and spread smoke as it fades. Echo ignition and the second surge with short flames and coals at the feet.

Use a 4 second loop starting at 1.32 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Burn extent (burn) = {{burn}} [0.2, 1.25]
- Char density (fissure) = {{fissure}} [3, 15]
- Flame height (flame) = {{flame}} [0.15, 0.9]
- Flame turbulence (turbulence) = {{turbulence}} [0, 2]
- Smoke density (smoke) = {{smoke}} [0, 2]
- Ember count (embers) = {{embers}} [0, 180]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Slow playback to watch the ignition front, breaking tips and rising sparks. Raise flame turbulence and check that the roots stay attached. Set smoke density and ember count to zero separately. The main flames should remain visible.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
