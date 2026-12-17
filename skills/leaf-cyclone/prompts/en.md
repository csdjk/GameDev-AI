## Effect goal
Leaf Cyclone — Jade streamers skim the floor, lifting tumbling leaves around a hollow eye.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Taper wide and narrow helical strips around a pinched funnel with a flared mouth. Break the edges with noise. Tumble veined red and gold leaves at different radii and speeds. Add sparse glints and two rotating ground streaks.

Use continuous time starting at 0.8 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Eye radius (waist) = {{waist}} [0.08, 0.55]
- Spiral turns (turns) = {{turns}} [0.6, 3]
- Spin rate (wind) = {{wind}} [0.1, 2]
- Leaf count (leaves) = {{leaves}} [0, 140]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
At zero leaves the wind stays visible. Enlarge the eye to open the waist.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
