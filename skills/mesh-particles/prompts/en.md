## Effect goal
Animated Mesh Particles — Particles peel off an animated surface and curl around the pointer in cyan and amber arcs.

## Preview setup
Frame an animated mesh and its glowing particles against a dark floor. Use a deforming torus knot for the standalone example.

## Implementation
Sample triangles in proportion to their area. Store each point and normal in the birth pose. Sweep the release band across the surface, advect particles by age and bend nearby trajectories around the pointer.

Use the skinned pose of Quinn when available. Refresh the stored surface sample only on a new birth. Subdivide each trail along past positions, fade the tip and break the trail on respawn.

## Current settings
Particle count {{count}} [400, 8000]. Lifetime {{lifetime}} [0.3, 4]. Spread {{spread}} [0, 2]. Animation speed {{speed}} [0, 2]. Show source mesh {{showMesh}}. Particle trails {{trails}}. Particle color {{color}}.

## Acceptance checks
Dragging changes the release height. Hiding trails leaves the particles visible. Shorter lifetimes retire old particles earlier.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
