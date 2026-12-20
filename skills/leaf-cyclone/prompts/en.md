## Effect goal
Leaf Cyclone — Jade streamers skim the floor, lifting tumbling leaves around a hollow eye.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Send gusts up a curved, hollow funnel about 2.9 units tall. Pinch the waist and flare the mouth with each gust. Sample noise around a circle on two open shells to form seamless mist. Fade the shells at grazing angles. Curl three broad strokes up the funnel, flick their tips outward and break the bright edges with streaks of noise. Pull dust inward along the floor and scatter fine sparks outward as the gust passes.

Fold a subdivided mesh along the midrib of each seven-lobed maple leaf. Cut serrations and draw veins in the local coordinates of each lobe. Vary the color from crimson to amber, lighting the edges as the leaf turns. Seed the size, weight and starting angle. Heavy leaves skim the ground longer. Light leaves rise sooner. Fling them out over the rim and let them fall. Sample the same path at earlier times for short, warm trails, stopping at the birth of each leaf.

Use continuous time starting at 0.8 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Eye radius (waist) = {{waist}} [0.08, 0.55]
- Spiral turns (turns) = {{turns}} [0.6, 3]
- Spin rate (wind) = {{wind}} [0.1, 2]
- Leaf count (leaves) = {{leaves}} [0, 140]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Set the count to zero. Leaves and warm trails should disappear together while wind and dust remain. Widen the eye to open the waist and add turns to tighten the spiral. Slow the spin to watch leaves skim, rise and fall. Pause and orbit above the funnel to check the hollow center.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
