## Effect goal
Rain particles over a sphere, rounded box or torus and compare distance-field collisions with free fall.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Use signed distance for penetration depth and its gradient for the surface normal, then project particles outward and reflect inward velocity. This analytic-SDF browser adaptation retains the source emitter, movable collider and floor.

## Current settings
Collider {{shape}}; Particle count {{count}} [100, 1600]; Restitution {{bounce}} [0, 1]; Gravity {{gravity}} [0.5, 8]; Collider X {{colliderX}} [-0.75, 0.75]; Collider yaw {{angle}} [-90, 90]; SDF collision {{collision}}; Show collider {{showCollider}}; Particle color {{color}}.

## Acceptance checks
With collisions on, particles do not remain inside the collider. Disabling collisions lets them pass through. Zero restitution removes inward normal velocity. Pausing the page pauses simulation.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
