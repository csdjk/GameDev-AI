## Effect goal
Storm Aegis — Titanium plates interlock as blue arcs trace their seams. Strike the shield to send a shock wave out from the point of contact.

## Preview setup
Float a dark titanium shield above a reflective floor. Frame it slightly off-axis with room for incoming spears and scattered plates.

## Implementation
Build the shield from beveled plates. Run branching arcs along the seams. Delay recoil and rebound by each plate’s distance from the impact. On the third strike, draw the charge inward, scatter the plates and bring them back into place.

Project the pointer into shield space and trigger a separate arc, flash and spark burst. Time the spears to land at 1.28, 2.14 and 3.37 seconds. Begin breakup at 3.56 seconds. Loop over 5.8 seconds, starting at 2.27. Keep the plate edges, current and floor glow in sync.

## Current settings
- Shield radius (shieldSize) = {{shieldSize}} [0.65, 1.18]
- Recoil (impact) = {{impact}} [0.1, 1.8]
- Crack light (cracks) = {{cracks}} [0, 2]
- Scatter (scatter) = {{scatter}} [0.3, 1.6]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
After resizing the shield, the pulse still starts under the pointer. The plates scatter after three hits and return for the next cycle.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
