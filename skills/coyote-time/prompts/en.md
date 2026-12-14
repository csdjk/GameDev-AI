## Effect goal
A small robot crosses a platform gap. Replay a late jump to see exactly when it is still accepted after leaving the edge.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Use a fixed physics step for gravity, autorun and ground contact. Record the physics time of departure; accept one unspent jump within the grace interval and re-arm only on landing. Support Space, tap and replay with a scheduled input delay.

## Current settings
Grace interval {{graceMs}} ms, replay input delay {{delayMs}} ms. Run speed {{runSpeed}}, gravity {{gravity}}, jump speed {{jumpSpeed}}.

## Acceptance checks
Mark the edge and measured input delay. An 80 ms late jump fails with zero grace and succeeds with 100 ms grace. A single departure cannot grant two jumps.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
