## Effect goal
Meteor Fall — A molten meteor dives along a blazing tail. Rocks and a hot shock front rise at impact.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Break the sphere into thick jagged plates with rough dark faces and bevels around a glowing core. Spin the meteor down an accelerating arc, shedding chips and trailing forked flames. Bring the warning marks to the outer shock front. Flash briefly on contact at 0.98 seconds. Let the shell sink, then sweep gravel out in a low pressure wave. Roll overlapping lobes of turbulent fire outward at staggered intervals. Lift the inner lobes about 0.09 seconds later. Cool the edges to smoke while retaining pockets of flame. Spin the plates about their own pivots along ballistic arcs, then bounce and slide them to rest. Excavate a bowl in a subdivided mesh from the center outward. Set rim radius to 1.66 times meteor radius plus 0.2 times shock radius. Set wave radius to meteor radius plus 0.92 times shock radius. Lower the floor by rim radius times the depth ratio, overshooting by 16% before settling. Break the slope into uneven slabs along radial cracks and short concentric faults. Light the exposed edges with lava and slide returning debris downhill. Depth test the near wall against the melt pool. If the stage cannot be cut, project buried vertices along the sight line into a thin layer above the floor, preserving depth order and shading from the original coordinates.

Use a 3.2 second loop starting at 0.84 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Meteor radius (mass) = {{mass}} [0.25, 0.6]
- Tail length (tail) = {{tail}} [0.55, 2]
- Shock radius (shock) = {{shock}} [0.8, 1.9]
- Depth / radius (pitDepth) = {{pitDepth}} [0.18, 0.74]
- Debris height (ejecta) = {{ejecta}} [0.35, 1.45]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Keep the approach speed. Let the wave outrun the fire. Pause at two seconds. The near wall should obscure the pool from a low angle and reveal it from above. Increasing the depth ratio must not widen the rim.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
