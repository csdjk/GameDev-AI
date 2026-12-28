## Effect goal
Build interactive fog of war. Click the ground to move a scout, let walls block line of sight, retain dim explored terrain, and hide hostile entities whenever they leave current visibility.

## Preview setup
Fit the entire tactical board to a plain dark stage with a fixed overhead view. Build a 176 × 128 valley with wooded meadows, red rock ridges, ruined gates and three timber bridges. Mark the scout in mint and hostiles in orange. Allow orbit and zoom during inspection. Restore the overhead view on return to play and support touch input.

## Implementation
Maintain separate current-visibility and persistent-exploration grid buffers. Clear current visibility each update, reveal cells within radius and unobstructed supercover sight lines, then accumulate memory. Block touching wall corners. Use current logical visibility to enable entities. Hide unexplored terrain under black fog. Feather inward from the vision circle and projected wall shadows. Inside the scout's view, sweep a mint beam over contour lines, roads and range rings. Mark a clicked or dragged destination with a pulse. Show a moving dotted route only on discovered ground. Water transmits sight but can only be crossed on a bridge. Pines, ridges and walls block movement and sight. Trace a four-neighbour path and straighten segments only across clear ground.

## Current settings
Vision radius {{radius}}; edge softness {{softness}}; explored memory {{memory}}; wall occlusion {{occlusion}}; auto patrol {{patrol}}; speed {{speed}}; view {{view}}.

## Acceptance checks
Remembered terrain stays dim after the scout leaves while enemies disappear. Disabling memory hides old terrain. All free cells and bridges must be reachable. Disabling sight occlusion never permits walking through walls or open water. Check out-of-bounds coordinates, radius boundaries, corner blockers, explicit reset, orbit input isolation and resource cleanup.

## Deliverables
Provide a runnable TypeScript, Three.js and Vite example with pure-logic checks and complete dependencies. Identify it as a browser adaptation of the LcL-URP-Render fog-of-war design, preserve source revision, and do not claim that Unity URP or ComputeShader executes in the browser.
