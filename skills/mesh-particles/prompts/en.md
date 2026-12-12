## Effect goal
Emit particles from a deforming mesh surface and trace how they leave their birth positions over time.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Sample triangles by area, evaluate deformation at particle birth, then advect each particle and its trail by age. The browser uses a procedural deforming mesh; the original graph binds a SkinnedMeshRenderer.

## Current settings
Particle count {{count}} [400, 8000]; Lifetime {{lifetime}} [0.3, 4]; Spread {{spread}} [0, 2]; Animation speed {{speed}} [0, 2]; Show source mesh {{showMesh}}; Particle trails {{trails}}; Particle color {{color}}.

## Acceptance checks
Particles reveal the source shape with the mesh hidden. Zero spread preserves each sampled birth position. Lifetime and speed do not change particle count. Disabling trails removes only the line segments.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
