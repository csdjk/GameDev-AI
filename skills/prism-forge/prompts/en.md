## Effect goal
Prism Forge — Twin streams of glass wind out of a rose shield and lock into a blade from guard to tip.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Give each triangular pane both shield and blade coordinates and centroids. Move along two helical paths to a pointed blade, arrest local spin and flash the seams on arrival. Add a winged crossguard, gem and grip.

Loop every 5.6 seconds starting at 3.42 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Helix radius (whirl) = {{whirl}} [0.25, 1.45]
- Turns (twist) = {{twist}} [0.25, 2]
- Blade width (bladeWidth) = {{bladeWidth}} [0.6, 1.5]
- Tilt ° (lean) = {{lean}} [-40, 40]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Slow down to follow individual panes. Changing the helix radius should leave the assembled tip in place.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
