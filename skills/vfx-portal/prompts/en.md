## Effect goal
Light and stardust spiral into the portal. Orbit to see the tunnel shift behind the rim and the air bend the scenery around it.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Project a tapered tunnel from the camera. Carry stardust across the rim along the same logarithmic spirals as the light. Distort the background along the rim and let a few sparks escape.

## Current settings
Portal radius {{radius}} [0.65, 1.55]; Twirl {{twirl}} [0, 10]; Flow speed {{speed}} [0, 2]; Inward speed {{inflow}} [0, 2]; Parallax depth {{depth}} [0, 2.5]; Air distortion {{refraction}} [0, 2]; Dissolve {{dissolve}} [0, 1]; Dust and spark density {{sparks}} [0, 1800]; Ring color {{ringColor}}; Portal color {{portalColor}}.

## Acceptance checks
Orbit to check the shift of the eye relative to the rim. Set air distortion to zero to restore the background. At zero inward speed, dust keeps orbiting. Zero flow speed freezes all motion. Full dissolve removes light, particles and refraction.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
