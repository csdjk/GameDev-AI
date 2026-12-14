## Effect goal
Compare draw calls for individual grass meshes and one instanced batch over the same field.

## Preview setup
Frame rolling grassland with a low perspective camera, hazy mountain ridges and sunlit treetops. Let gusts propagate through the grass with fixed roots and delayed, recovering tips. Support orbit, zoom and refocus. Use SKM_Quinn_Simple and optional RobotExpressive when available. Otherwise use redistributable characters with idle, walk and run animations. Drive the character with WASD, arrows and Shift or a touch stick. Follow the terrain, bend grass along the trail and let it recover. Keep character state identical in both modes.

## Implementation
Fix the random seed. Compare one Mesh per foreground clump with one InstancedMesh batch sharing identical geometry, shader, poses, visibility and time. Keep the same surrounding meadow and distance tiers in both modes. Measure whole-frame renderer.info.render.calls and rolling wall-clock interval.

## Current settings
Draw mode {{mode}}, clump count {{count}}, wind {{wind}}.

## Acceptance checks
With wind off, positions and silhouettes match. Increasing count raises individual draw calls while the instanced grass stays in one batch. Label frame intervals as inclusive of CPU and scheduling.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
