## Effect goal
Rose Aegis — Gold-rimmed petals form a stained-glass shield. Three strikes send fractures in different directions.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Stand a convex disk 1.78 units above the floor with a radius of 1.25 times the shield radius setting. Divide it into 36 sectors with rings at normalized radii 0.16, 0.37, 0.61, 0.83 and 1. Jitter shared interior vertices, split some cells diagonally and extrude each pane back by 0.044 units. Fold polar coordinates into a twelve-petal ruby and sapphire window. Let translucent panes write depth, hide interior cuts until release and shift internal streaks and narrow highlights with the view. Lay opaque gilt tracery over the pattern and cast a distorted copy onto the floor. Uncurl twelve red petals around a faceted jewel, then fan out nine tapered glass feathers edged with gold on each side.

Aim spears from the upper left, upper right and overhead at 1.36, 2.13 and 2.96 seconds. Use shield radii from the center with positive right and up. Hit (-0.41, 0.21), (0.34, -0.32) and (0.17, 0.39). Use the same curved surface for the spear tip and glass vertices. Tilt and push the shield back under the blow. Delay local dents, light waves and rebound by distance from contact. Fold the nearer wing. Let the first hit glance off and the second press deeper. Bend trails along past positions as the spears rebound down to the left and right. Leave branching fractures with bright lips and dark cores. Grow a seam from the second hit to the first. Pin the shield with a heavy spear with four spiral vanes. Connect both scars to the new contact, pull sparks inward and dim the glass before the seams flare. Around 3.16 seconds release panes and gold trim outward from the hit, preserving their departure poses. Spin pieces about their own centers, drop them under gravity with one light bounce and let red petals drift down more slowly.

Loop every 4.8 seconds starting at 2.27 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Shield radius (shieldSize) = {{shieldSize}} [0.65, 1.18]
- Recoil (impact) = {{impact}} [0.1, 1.8]
- Crack light (cracks) = {{cracks}} [0, 2]
- Scatter (scatter) = {{scatter}} [0.3, 1.6]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Slow playback and orbit to the side. Raise recoil to compare the first two deflections. Brighten the cracks and watch where they meet during the final strike.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
