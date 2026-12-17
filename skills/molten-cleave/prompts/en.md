## Effect goal
Molten Cleave — A light sweep freezes a moving mesh. The halves slide apart along a glowing cut that cools from white to amber.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.Use a redistributable rigged mannequin with an idle loop, or animate articulated ellipsoids procedurally. Expect different silhouettes and strides.

## Implementation
Freeze skinned vertices on contact and clip two copies by opposite signs of one plane. Shade interior backfaces as molten rock with a shrinking incandescent rim. Separate along the normal, then tip and drop the upper piece. Restore the pose on replay.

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
