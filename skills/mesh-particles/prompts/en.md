## Effect goal
Animated Mesh Particles — Particles peel off an animated surface and curl around the pointer in cyan and amber arcs.

## Preview setup
Frame an animated mesh and its glowing particles against a dark floor. Use a deforming torus knot for the standalone example.

## Implementation
Sample triangles in proportion to their area. Store each point and normal in the birth pose. A release band sweeps the character automatically: the intact surface keeps Quinn's shared NPR material and outline, swept areas erase the surface and peel into particles, then recover. Pressing or dragging opens a screen-space aperture at the pointer that reveals the cyan wireframe and curls nearby particles around the pointer. The standalone example keeps its wire surface and sweeping band, advecting particles by age and fading trails.

Use the skinned pose of Quinn when available. Refresh the stored surface sample only on a new birth. Subdivide each trail along past positions, fade the tip and break the trail on respawn.

## Current settings
Particle count {{count}} [400, 8000]. Lifetime {{lifetime}} [0.3, 4]. Spread {{spread}} [0, 2]. Animation speed {{speed}} [0, 2]. Show source mesh {{showMesh}}. Particle trails {{trails}}. Particle color {{color}}.

## Acceptance checks
After opening, the release band sweeps the character automatically, cycling between the NPR surface and particle dissolution. Dragging opens a wireframe aperture at the pointer and curls the particles; releasing restores the surface. Hiding trails leaves the particles visible. Shorter lifetimes retire old particles earlier.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
