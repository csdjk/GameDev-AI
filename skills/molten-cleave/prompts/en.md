## Effect goal
Molten Cleave — Aim on the model and release to strike. A basalt ring splits behind the target as molten threads stretch across the gap.

## Preview setup
Frame a rigged target and two rings of basalt over a dark reflective floor. Look down slightly so both the cut and landing point stay in view.

## Implementation
Gather sparks at the entry point. At about 0.96 s accelerate a curved slash across the mesh, with a white-hot core and tapered trails. Freeze the skinned pose at 1.18 s, hold briefly, then split along the plane normal. Intersect triangles with the same clipping plane on both sides. Project the segments onto the plane and sweep along the blade, filling solid spans by winding number. Leave air gaps between limbs and torso. Keep open sheets uncapped. Rebuild the section when the pose, angle or height changes.

Sweep a broad orange-red crescent behind the cutting edge, curving both tips into depth. Advect noise along the slash to tear the trailing fire. Briefly darken the target on impact, preserving a lit rim. Eject chips and sparks along the cut before hot vapour rises. Char the cut edges and shed embers from the dissolving surface. Shorten the arc in portrait views and suppress camera motion and dimming for reduced motion.

Share the cap geometry between halves. Cool streaks of molten material along the cut. Pull hot strands from the intersection edges, breaking them at different times, and fling sparks along the blade. Rotate the upper piece a quarter turn and land near 2.70 s with a short bounce and a spray of embers. Dissolve it and rebuild from the cut upward in the original pose. Recoil briefly on contact and follow the landing unless reduced motion is preferred.

Loop over 4.6 seconds from 1.94 seconds. Hold on the model to charge. Drag horizontally for angle and vertically for height. Release to strike. Split the basalt ring along the same plane and cool the floor cracks after impact. Adjust the cut while paused and orbit on empty space.

## Current settings
- Cut angle ° (cutAngle) = {{cutAngle}} [-48, 48]
- Cut height (cutLevel) = {{cutLevel}} [0.25, 0.78]
- Separation (split) = {{split}} [0.25, 1.4]
- Cooling rate (cooling) = {{cooling}} [0.3, 2]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
While paused, both caps follow a new angle and height. On release the ring breaks across the cut and the fallen piece rests on the ground.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
