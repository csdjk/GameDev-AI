## Effect goal
Basalt Tide — The caster stamps and thrusts a palm forward. A molten fault races ahead of seven clusters of erupting basalt.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Place a 2.15-unit humanoid to the left of the fault, facing right. Supply a redistributable rig with an idle pose or build jointed primitives. Use a matte blue-gray nonmetallic suit. Plant the rear foot, raise the front knee and stamp at 0.17 s. Sink into a lunge, then thrust the right hand forward. Sparks burst underfoot and the fissure lights beyond the toes before the first eruption at 0.36 s. Bind the palm glow to the wrist and add warm bounce light on the side facing the lava. Recover from the lunge and lift the knee again before looping.

Draw sparks from the ground into the palm as the knee lifts. Erupt the first six clusters in two accelerating bursts through 1.30 s. Draw the hand back and lower the hips. Thrust again at 1.82 s as the tallest spire breaks through, the ground splits outward and fire rolls up behind it. Flow lava down cuts in a stationary crust. Pull back from the caster, kick the camera briefly at the last impact and move in as the rocks sink. Disable camera motion when the caster is hidden or reduced motion is preferred.

Space seven clusters along the fault, each with a main spire and seven smaller slabs. Offset the shoulders and broken crowns of seven-sided sections. Slide them out along a slant, overshoot and settle. Lead each impact by about 0.2 seconds with a hot fissure and lifting banks. Anchor strata, pits and warped cellular veins to the stone. Cool the tips first and keep the roots incandescent. Bounce heavy debris once, throw chips and molten droplets higher and spread ash away from the fault.

Loop every 4.5 seconds starting at 2.03 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Show caster (caster) = {{caster}}
- Spire height (spireHeight) = {{spireHeight}} [0.45, 1.3]
- Slant (slant) = {{slant}} [0, 1.7]
- Vein intensity (heat) = {{heat}} [0, 2]
- Debris lift (eject) = {{eject}} [0.25, 1.5]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Taller spires stay rooted. Dim the veins and check that the facets remain legible. Hiding the caster also hides the foot sparks and palm light without changing the timing of the wave.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
