## Effect goal
Crimson Lightning Barrage — Violet-black clouds spread overhead as dust spirals inward. The clouds dim, a crimson bolt strikes and smaller bolts sweep the perimeter. A final blast hurls rocks from the center.

## Preview setup
Use a perspective view under a dark night sky that includes the high cloud base and the warning circle on the ground. Frame the silhouette, edge light and motion trails together. Support orbit, zoom and camera reset. Blend in linear color and apply the display transform once.

## Implementation
Shape the cloud base with an undulating surface, rolling banks of vapor and broken curtains of rain. Gather arcs beneath the clouds and dim them briefly before the strike. Anchor branches to points on the main bolt and place each secondary flash at the end of its bolt.

Use a 4.85 second loop with a representative frame at 1.7 seconds. Drive motion from absolute seconds and stable seeds. Support pause, playback rate, tap to restart and drag to orbit.

## Current settings
- Bolt width (boltWidth) = {{boltWidth}} [0.52, 1.84]
- Bolt zigzag (bend) = {{bend}} [0.42, 1.45]
- Branch count (forks) = {{forks}} [4, 24]
- Follow-up strikes (echoes) = {{echoes}} [0, 9]
- Cloud height (cloudHeight) = {{cloudHeight}} [8.5, 19.5]
- Cloud radius (cloudRadius) = {{cloudRadius}} [5.3, 22]
- Blast radius (blastRadius) = {{blastRadius}} [3.55, 7.7]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
The first hit lands at 1.52 s. Each follow-up should meet its ground flash. The final strike returns to the center at 2.826 s. Debris and embers fade by 4.85 s.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source, dependencies and launch commands. Generate geometry and textures procedurally. Expose a reusable effect function, support resize and dispose resources on exit.
