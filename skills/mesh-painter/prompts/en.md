## Effect goal
Paint directly on an ivory ceramic vessel and see each stroke simultaneously on its unwrapped texture.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Generate a lathed vessel with horizontally wrapping UVs and teal border decoration. Convert pointer coordinates from the actual canvas bounds to NDC, raycast, and dab the hit UV into a shared CanvasTexture. Duplicate dabs across the horizontal seam and break the stroke on misses.

## Current settings
Pigment {{color}}, brush radius {{radius}} texels, vessel rotation {{turn}} degrees.

## Acceptance checks
Paint across the seam: the surface is continuous and the UV inset has marks on both ends. Leaving and re-entering the mesh must not connect empty space. Include paint/orbit modes, touch cancellation and clear.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
