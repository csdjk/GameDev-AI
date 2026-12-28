## Effect goal
SDF Particle Collision — Drag a collider into a stream of particles. Each impact flashes amber and each landing sends a ripple across the floor.

## Preview setup
Suspend an emitter and a movable collider over a dark circular platform. Look slightly down through the torus to distinguish clean passes from rebounds.

## Implementation
Use signed distance and its gradient to push particles out and reflect inward velocity. Drive contact brightness from the velocity change and launch ripples at the measured impact positions.

Step at 120 Hz. Map horizontal dragging to position and vertical dragging to yaw. Store contact points in local coordinates so their waves stay on the moving object. Orient each streak along the projected velocity.

## Current settings
Collider {{shape}}. Particle count {{count}} [100, 1600]. Restitution {{bounce}} [0, 1]. Gravity {{gravity}} [0.5, 8]. Collider X {{colliderX}} [-0.75, 0.75]. Collider yaw {{angle}} [-90, 90]. SDF collision {{collision}}. Show collider {{showCollider}}. Particle color {{color}}.

## Acceptance checks
All three shapes deflect particles. Disable collisions for free passage or pause to inspect contact points.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
