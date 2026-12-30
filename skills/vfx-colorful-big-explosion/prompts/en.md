## Effect goal
Starfall Butterfly — A rainbow meteor hits the ground. An iridescent butterfly rises above a golden dial, beats its wings and dissolves into a shower of stars.

## Preview setup
Use a perspective view of a charcoal studio. Frame the silhouette, edge light and motion trails together. Support orbit, zoom and camera reset. Blend in linear color and apply the display transform once.

## Implementation
Wind seven ribbons around a diving path. At impact, eject crystals along parabolas and unfold seven curved panels per wing. Delay the tips behind the roots. Shift hue with the viewing angle and bent normals and trace the veins in gold. Sample points on the wings to shed stardust from the tips inward.

Use a 2.65 second loop with a representative frame at 1.12 seconds. Drive motion from absolute seconds and stable seeds. Support pause, playback rate, tap to restart and drag to orbit.

## Current settings
- Core size (nucleus) = {{nucleus}} [0.24, 0.92]
- Comet tail (tailSpan) = {{tailSpan}} [2, 12]
- Shower radius (radiusSky) = {{radiusSky}} [2, 5.6]
- Shower height (altitude) = {{altitude}} [2, 7.4]
- Star fragments (splinters) = {{splinters}} [24, 220]
- Shockwave radius (wave) = {{wave}} [2, 6.8]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
The meteor hits at 0.3127 s. The wings unfold as the core rises and stardust fades after the rings recede.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source, dependencies and launch commands. Generate geometry and textures procedurally. Expose a reusable effect function, support resize and dispose resources on exit.
