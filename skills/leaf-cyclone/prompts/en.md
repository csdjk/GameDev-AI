## Effect goal
Leaf Cyclone — Steer a jade vortex. A dragon rides its crest as maple and ginkgo leaves sweep past the eye.

## Preview setup
Frame the full vortex from slightly above. Leave room for leaves to skim a dark, reflective floor.

## Implementation
Send gusts up a curved axis. Orient the dragon’s head and scales along the tangent to the leading gust. Fold maple and ginkgo leaves along their veins and let heavier leaves rise later. Bend the vortex most at the drag height and let it ease back on release.

Sample noise continuously around two mist shells. Loft the muzzle, antlers and mane. Let the scales fade into the spiral at the tail. Cut seven lobes in each maple leaf and a split fan in each ginkgo. Seed the mass and launch angle. Sample only the current flight for the amber wake. Begin at 0.8 seconds and allow orbit drags on empty space.

## Current settings
- Eye radius (waist) = {{waist}} [0.08, 0.55]
- Spiral turns (turns) = {{turns}} [0.6, 3]
- Spin rate (wind) = {{wind}} [0.1, 2]
- Leaf count (leaves) = {{leaves}} [0, 140]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
The column, leaves and their trails bend together. With zero leaves, the wind ribbons and mist remain.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
