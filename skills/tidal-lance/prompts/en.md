## Effect goal
Tidal Lance — Droplets collect in a suspended sphere. A jet wrapped in spiral sheets erupts into a fan of spray.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Extend a deep blue jet from a cyan-rimmed reservoir. Wrap its curved axis in translucent sheets with thin bright edges and scrolling noise. Unfurl a ragged splash crown when the jet reaches the tip. Scatter droplets with staggered lifetimes and fade expanding ripples on the floor.

Use a 3.2 second loop starting at 1.12 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Jet radius (jet) = {{jet}} [0.09, 0.36]
- Helix turns (twists) = {{twists}} [0.5, 5]
- Spray range (spray) = {{spray}} [0.2, 1.4]
- Reservoir radius (poolSize) = {{poolSize}} [0.25, 0.65]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Droplets converge before the jet fires. Increasing helix turns tightens the winding.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
