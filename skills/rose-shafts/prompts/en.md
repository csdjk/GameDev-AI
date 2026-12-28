## Effect goal
Deep-Sea Light Shafts — A whale parts a shoal as it crosses sunbeams.

## Preview setup
Place the camera underwater, looking slightly up at the rippled surface. Let a whale cross the light between layers of fish, kelp and reef.

## Implementation
Integrate sunlight along the submerged part of each view ray. Modulate it with surface waves and use the same light direction for the shafts and caustics. Let the fish steer clear of the whale.

Bend the spine continuously, carrying the pectoral fins and flukes. Intersect each viewing ray with the light shafts, clip the intervals to the nearest visible surface and integrate scattering over the resulting lengths. Attenuate the light with depth. Use an eight-second cycle starting at 2.1 seconds.

## Current settings
- Beam slope (slope) = {{slope}} [0.55, 1.25]
- Beam density (density) = {{density}} [0.1, 2]
- Dust density (dust) = {{dust}} [0, 1]
- Projection (projection) = {{projection}} [0, 2]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Orbit with a left drag and inspect the shafts from the head and tail of the whale. With the animation paused, the light should hit the same part of the seabed throughout the orbit. Adjusting the beam slope should move the pattern.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
