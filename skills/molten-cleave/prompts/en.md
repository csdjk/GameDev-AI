## Effect goal
Molten Cleave — A light sweep freezes a moving mesh. The halves slide apart along a glowing cut that cools from white to amber.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset. Use a redistributable rigged mannequin with an idle loop, or animate articulated ellipsoids procedurally. Expect different silhouettes and strides.

## Implementation
Gather sparks at the entry point. At about 0.96 s accelerate a curved slash across the mesh, with a white-hot core and tapered trails. Freeze the skinned pose at 1.18 s, hold briefly, then split along the plane normal. Intersect triangles with the same clipping plane on both sides. Project the segments onto the plane and sweep along the blade, filling solid spans by winding number. Leave air gaps between limbs and torso. Keep open sheets uncapped. Rebuild the section when the pose, angle or height changes.

Sweep a broad orange-red crescent behind the cutting edge, curving both tips into depth. Advect noise along the slash to tear the trailing fire. Briefly darken the target on impact, preserving a lit rim. Eject chips and sparks along the cut before hot vapour rises. Char the cut edges and shed embers from the dissolving surface. Shorten the arc in portrait views and suppress camera motion and dimming for reduced motion.

Share the cap geometry between halves. Cool streaks of molten material along the cut. Pull hot strands from the intersection edges, breaking them at different times, and fling sparks along the blade. Rotate the upper piece a quarter turn and land near 2.70 s with a short bounce and a spray of embers. Dissolve it and rebuild from the cut upward in the original pose. Recoil briefly on contact and follow the landing unless reduced motion is preferred.

Loop every 4.6 seconds starting at 1.94 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Cut angle ° (cutAngle) = {{cutAngle}} [-48, 48]
- Cut height (cutLevel) = {{cutLevel}} [0.25, 0.78]
- Separation (split) = {{split}} [0.25, 1.4]
- Cooling rate (cooling) = {{cooling}} [0.3, 2]
- Glow color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Adjust angle and height together. Edges should match and orbiting while paused should reveal the interior.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
