## Effect goal
Compare draw calls for individual grass meshes and one instanced batch over the same field.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Fix the random seed and share clump geometry, shader, transforms and time. Weight vertex wind by blade height and pin roots. Build a per-clump Mesh path and an InstancedMesh path. Measure whole-frame renderer.info.render.calls and rolling wall-clock frame interval.

## Current settings
Draw mode {{mode}}, clump count {{count}}, wind {{wind}}.

## Acceptance checks
With wind off, positions and silhouettes match. Increasing count raises individual draw calls while the instanced grass stays in one batch. Label frame intervals as inclusive of CPU and scheduling.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
