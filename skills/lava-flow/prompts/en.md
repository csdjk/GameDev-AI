## Effect goal
Cooling Lava — Dark crust drifts over molten rock. Gold-white seams glow through the gaps as sparks lift away.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Stretch and advect cellular coordinates over a subdivided basalt disk. Carve a winding hot channel into displaced charcoal plates. Derive normals from the surface, grade yellow cores through red cooling margins and loft small molten droplets along the channel.

Use continuous time starting at 0.55 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Crust cover (crust) = {{crust}} [0.1, 0.95]
- Cell density (scale) = {{scale}} [1, 5]
- Flow rate (flow) = {{flow}} [0, 1]
- Core heat (heat) = {{heat}} [0.3, 1.7]
- Crust relief (relief) = {{relief}} [0, 0.24]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Raise crust cover to narrow the seams. Zero flow stops texture transport.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
