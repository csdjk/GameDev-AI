## Effect goal
Teal foam streaks on a circular water sample follow a base current and two vortices.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Generate a linear RG direction map. Decode [0,1] into signed velocity with neutral at 0.5. Offset UV against velocity to advect visible features forward; blend two sawtooth phases half a cycle apart with triangular weights so resetting samples contribute zero.

## Current settings
Speed {{speed}} [0,2], strength {{strength}} [0,1], tiling {{tiling}} [1,5], view {{view}} (surface/vectors).

## Acceptance checks
Vector arrows agree with visible motion. At zero strength the pattern is stationary with the clock running. No jump appears at phase wrap.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
