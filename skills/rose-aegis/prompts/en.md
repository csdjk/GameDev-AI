## Effect goal
Rose Aegis — Gold-rimmed petals form a stained-glass shield. Three strikes send fractures in different directions.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Split a disc into twelve petals with radial triangular panes. Draw gilt tracery in polar coordinates. Assemble the panes, delay each recoil by its distance to three contacts, trace jagged cracks, then spin each shard about its centroid.

Loop every 4.8 seconds starting at 2.27 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Shield radius (shieldSize) = {{shieldSize}} [0.65, 1.18]
- Recoil (impact) = {{impact}} [0.1, 1.8]
- Crack light (cracks) = {{cracks}} [0, 2]
- Scatter (scatter) = {{scatter}} [0.3, 1.6]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Reduce recoil to soften each hit. Increase scatter to throw shards farther.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
