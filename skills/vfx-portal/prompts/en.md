## Effect goal
Shape a swirling portal, dissolve its aperture and watch sparks escape along the luminous rim.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Map radius, twirl, speed and dissolve into a polar-noise aperture with independently orbiting rim sparks. This browser adaptation reconstructs the VFX Graph behavior procedurally.

## Current settings
Portal radius {{radius}} [0.65, 1.55]; Twirl {{twirl}} [0, 10]; Flow speed {{speed}} [0, 2]; Dissolve {{dissolve}} [0, 1]; Spark density {{sparks}} [0, 1800]; Ring color {{ringColor}}; Portal color {{portalColor}}.

## Acceptance checks
Ring and aperture stay aligned as radius changes. Zero speed stops motion. Full dissolve removes the energy and sparks. Release GPU resources when leaving.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
