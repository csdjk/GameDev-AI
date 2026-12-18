## Effect goal
Cooling Lava — Golden lava winds through a low basalt riverbed and splits around cooling rocks downstream. Blisters burst and sparks rise through the ash.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Build a subdivided basalt riverbed about 8.5 units long and 3.6 wide. Combine two sine waves of different frequencies for the centerline. Vary the width of each bank independently. Slope the bed gently downstream and taper both sides and ends to ground level. Split the flow around cooling islands into uneven lobes near the outlet. Look obliquely across the bends in landscape and upstream from the outlet in portrait.

Use the distance gap between the two closest cellular sites to cut glowing seams in the stationary banks. Advect a separate cellular field for pieces of floating crust. In channel coordinates advance the crust, folded skin and bright core at 0.51, 0.78 and 1.29 times the flow rate. Displace the plates according to coverage and relief. Perturb the normals with fine pores, wrinkles and chipped edges. Grade the core from pale gold through orange and deep red to charcoal. Reflect a dim warm glow on the ground near the outlet.

Stagger three vents along the channel. Inflate a viscous blister slowly, collapse it quickly and push a short wave outward. Launch clots with smaller trailing beads. Use the same initial velocity and gravity to place their splashes on the sloped surface. Give the ash and sparks separate rising paths and fade them out. Create the terrain, debris, smoke and highlights procedurally.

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
Increasing crust cover narrows the seams and increasing density makes the plates smaller. At zero flow the surface stops advancing while vents and sparks remain active. The banks meet the ground, streaks flow continuously through the bends and ejected clots arc back down.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
