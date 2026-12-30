## Effect goal
Planet-Shattering Pillar — A dark pillar suspends a world. Three tremors ignite the seal, split the crust and scatter its plates into orbit.

## Preview setup
Use a perspective view of a charcoal studio. Frame the silhouette, edge light and motion trails together. Support orbit, zoom and camera reset. Blend in linear color and apply the display transform once.

## Implementation
Split a sphere into 76 thick Voronoi plates. Separate them along their normals, then move them into two inclined orbital belts. Light the dark pillar at grazing angles. Move ribbons and dust along shared helices. Time the lightning, debris, mist and returning waves relative to each strike.

Use a 17.84 second loop with a representative frame at 6.52 seconds. Drive motion from absolute seconds and stable seeds. Support pause, playback rate, tap to restart and drag to orbit.

## Current settings
- Core radius (pillarWidth) = {{pillarWidth}} [0.45, 1.78]
- Pillar height (pillarHeight) = {{pillarHeight}} [8.3, 13.2]
- Seal radius (sealRadius) = {{sealRadius}} [3.7, 7.9]
- Planet radius (starSize) = {{starSize}} [1.37, 3.05]
- Shell separation (fracture) = {{fracture}} [0.25, 1.72]
- Arc count (bolts) = {{bolts}} [2, 16]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
Check the pulses at 1.15, 5.8 and 11.8 s. Keep the dark shaft readable during fragmentation and contract the shell and seal together on release.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source, dependencies and launch commands. Generate geometry and textures procedurally. Expose a reusable effect function, support resize and dispose resources on exit.
