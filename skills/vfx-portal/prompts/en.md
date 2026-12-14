## Effect goal
Watch stardust spiral inward from either face. Orbit to the side as the rim hides the vortex and the opening narrows to a sliver of light.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Render a 3D vortex through a planar opening. Orient the interior for each camera side. Intersect view rays with the entrance plane to clip the wall and dust to the opening. Depth-test particles against the wall and keep refraction off the pedestal.

## Current settings
Portal radius {{radius}} [0.65, 1.55]; Twirl {{twirl}} [0, 10]; Flow speed {{speed}} [0, 2]; Inward speed {{inflow}} [0, 2]; Interior depth {{depth}} [0, 2.5]; Air distortion {{refraction}} [0, 2]; Dissolve {{dissolve}} [0, 1]; Dust and spark density {{sparks}} [0, 1800]; Ring color {{ringColor}}; Portal color {{portalColor}}.

## Acceptance checks
Adjust interior depth at an angle from either side. The core shifts relative to the rim. Only a thin seam remains edge-on. Set air distortion to zero to restore the background. At zero inward speed, dust keeps orbiting. Zero flow speed freezes all motion. Full dissolve removes light, particles and refraction.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
