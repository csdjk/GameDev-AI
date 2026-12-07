## Effect goal
A character swings a ragged dry-brush ink arc along its attack direction; droplets erupt at the point of contact.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Layer procedural bristle masks on a tapered curved ribbon; reveal it from hilt to tip, then disperse it. Orient it along the attack heading on a Y-up plane and advance by elapsed time. Emit ink droplets only on a confirmed hit; apply gravity, spread them on the ground and pool the objects across replays.

## Current settings
Reach {{radius}} scene units, playback speed {{speed}}×, sRGB ink {{color}}, dry-brush amount {{dry}} [0,1], {{count}} droplets on impact.

## Acceptance checks
Replay a hit, a miss and a reverse-direction slash. Only confirmed hits spawn droplets. Reversing changes the stroke heading and slow motion reveals the sweep continuously.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
