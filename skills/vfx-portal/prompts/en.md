## Effect goal
Light and stardust spiral into the portal. Orbit to see the tunnel shift behind the rim and the air bend the scenery around it.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Project a tapered tunnel from the camera position and advect light and stardust inward along logarithmic spirals. Offset scene color along the rippling rim and scatter sparks outward.

## Current settings
Portal radius {{radius}} [0.65, 1.55]; Twirl {{twirl}} [0, 10]; Flow speed {{speed}} [0, 2]; Parallax depth {{depth}} [0, 2.5]; Air distortion {{refraction}} [0, 2]; Dissolve {{dissolve}} [0, 1]; Spark density {{sparks}} [0, 1800]; Ring color {{ringColor}}; Portal color {{portalColor}}.

## Acceptance checks
Orbit to check the shift of the eye relative to the rim. Set air distortion to zero to restore the background. Zero speed freezes the flow and full dissolve removes light, sparks and refraction.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
