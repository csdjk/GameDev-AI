## Effect goal
Frost Shatter — Ice closes around a still-visible figure. Cracks flash across the shell from the chest before it breaks apart.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Draw the opaque figure first. Join seven staggered rings around its bounds to form a clear shell with deeper refraction and backlit scattering along the rim. Bake pits, angled grooves and frost grains into a tileable normal map. Sample it at two scales to perturb refraction and wet highlights. Clip the shell across triangle boundaries with 3D Voronoi cells. Give each block chipped walls and a back face. Spread fractures from the chest. Spray fast chips that slow in flight, then release heavier blocks with a delay and slower spin. Bounce the blocks briefly on landing and kick up local frost and splinters.

Use a 3.6 second loop starting at 1.55 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Frost height (freeze) = {{freeze}} [0.2, 1.4]
- Facet density (grain) = {{grain}} [2, 12]
- Crystal length (spire) = {{spire}} [0.3, 1.4]
- Burst force (scatter) = {{scatter}} [0.25, 1.5]
- Ice thickness (iceDepth) = {{iceDepth}} [0.25, 1.8]
- Transmission (clarity) = {{clarity}} [0.05, 1]
- Subsurface scattering (scattering) = {{scattering}} [0, 1.5]
- Internal parallax (parallax) = {{parallax}} [0, 2]
- Surface relief (normalDetail) = {{normalDetail}} [0, 2]
- Smoothness (polish) = {{polish}} [0.05, 1]
- Wetness (wetness) = {{wetness}} [0, 1]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Pause and zoom in. Vary surface relief to see frost grains break up the highlights. Orbit to check thickness and parallax. In slow motion, look for a fast spray of chips followed by tumbling blocks and a small burst of frost at each landing.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
