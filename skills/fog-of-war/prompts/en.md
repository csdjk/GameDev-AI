## Effect goal
Build interactive fog of war. Click the ground to move a scout, let walls block line of sight, retain dim explored terrain, and hide hostile entities whenever they leave current visibility.

## Preview setup
Use a compact procedural tactical board in a dark studio. Add walls, a mint scout and orange hostile markers. Support interaction/orbit modes, zoom, camera reset and touch input.

## Implementation
Maintain separate current-visibility and persistent-exploration grid buffers. Clear current visibility each update, reveal cells within radius and unobstructed supercover sight lines, then accumulate memory. Block touching wall corners. Use current logical visibility to enable entities; smoothing must only affect presentation. Route clicked destinations around solid walls with independent pathfinding.

## Current settings
Vision radius {{radius}}; edge softness {{softness}}; explored memory {{memory}}; wall occlusion {{occlusion}}; auto patrol {{patrol}}; speed {{speed}}; view {{view}}.

## Acceptance checks
Remembered terrain stays dim after the scout leaves while enemies disappear. Disabling memory hides old terrain. Disabling sight occlusion never permits movement through walls. Check out-of-bounds coordinates, radius boundaries, corner blockers, explicit reset, orbit input isolation and resource cleanup.

## Deliverables
Provide a runnable TypeScript, Three.js and Vite example with pure-logic checks and complete dependencies. Identify it as a browser adaptation of the LcL-URP-Render fog-of-war design, preserve source revision, and do not claim that Unity URP or ComputeShader executes in the browser.
