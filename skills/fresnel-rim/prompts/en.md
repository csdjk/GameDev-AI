## Effect goal
A dark scout drone keeps its surface color while a controllable rim follows its visible silhouette.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Model a body, visor and lens from primitives. Keep the opaque base and overlay the mesh using additive blending, depth testing and no depth writes. Normalize N and surface-to-eye V in the same space, then multiply color and intensity by pow(1-clamp(dot(N,V),0,1),power).

## Current settings
Exponent {{power}} [0,10], intensity {{intensity}} [0,3], color {{color}}.

## Acceptance checks
At zero intensity only the body remains. A higher exponent narrows the band. Orbit behind the drone and verify the rim follows its newly visible contour.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
