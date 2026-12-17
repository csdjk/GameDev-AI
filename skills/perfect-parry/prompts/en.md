## Effect goal
Perfect Parry — Two sweeping arcs collide and hang for an instant. Golden sparks fan out along the rebound.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Bring blue and gold arcs into contact and hold a local clock briefly. Flash a tapered cross, then release two fans of decelerating sparks and a broken tilted ring as the arcs recoil.

Use a 1.95 second loop starting at 0.69 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Fan angle (spread) = {{spread}} [0.25, 1.55]
- Spark range (reach) = {{reach}} [0.45, 1.3]
- Hit stop (s) (pauseTime) = {{pauseTime}} [0, 0.16]
- Ring radius (ringSize) = {{ringSize}} [0.35, 1.35]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
A longer hold delays the spray. Reduce the fan angle to tighten both bursts.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
