## Effect goal
A small robot crosses a platform gap. Replay a late jump to see exactly when it is still accepted after leaving the edge.

## Preview setup
Build two floating islands with faceted rocks, turf and a pale running surface. Keep grass tufts behind the path. Mark takeoff with a pole and landing with a flag. Fade an oval contact shadow with height and hide it over the gap. Frame both islands in perspective and allow orbit, zoom and reset.

## Implementation
Use a fixed physics step for gravity, autorun and ground contact. Record the physics time of departure; accept one unspent jump within the grace interval and re-arm only on landing. Support Space, tap and replay with a scheduled input delay.

## Current settings
Grace interval {{graceMs}} ms, replay input delay {{delayMs}} ms. Run speed {{runSpeed}}, gravity {{gravity}}, jump speed {{jumpSpeed}}.

## Acceptance checks
Mark the edge and measured input delay. An 80 ms late jump fails with zero grace and succeeds with 100 ms grace. A single departure cannot grant two jumps.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
