## Effect goal
Watch stardust spiral inward from either face. Orbit to the side as the rim hides the vortex and the opening narrows to a sliver of light.

## Preview setup
Frame the complete subject in a charcoal studio with soft key/fill lights and a subtle checker floor. Support orbit, zoom and camera reset. Follow the host play/pause state and update the result immediately when parameters change.

## Implementation
Center a flat circular opening at (0, 0.05, 0) facing ±Z above a dark metal plinth with luminous ticks. Place the floor near Y = −1.62 and render a softly fading reflection with a mirrored camera. Procedural environment lighting is sufficient.

Sample 65 sections along s ∈ [0, 1] and revolve the profile with 128 LatheGeometry segments. Set q = 2.2s, radius at s = radius × exp(−q), and axial distance = 1.4 × depth × s × (0.72 + 0.28s). Extend the wall away from the viewer, rotating it 180° around Y for the rear view. Intersect each view ray with the entrance plane. Discard wall fragments and interior dust outside the opening. Write wall depth and depth-test additive dust. Fade to a narrow screen-space glint edge-on.

Distort three bright spiral arms with procedural noise, leaving dark gaps and a dark throat. Accumulate T += dt × speed and D += dt × speed × inflow separately. Advance streaks along q − D and set dust angle to initial angle + 0.56T + twirl × q × (0.4 + 0.2q). Refract the backdrop only around the outer rim, excluding the plinth.

## Current settings
Portal radius {{radius}} [0.65, 1.55]; Twirl {{twirl}} [0, 10]; Flow speed {{speed}} [0, 2]; Inward speed {{inflow}} [0, 2]; Interior depth {{depth}} [0, 2.5]; Air distortion {{refraction}} [0, 2]; Dissolve {{dissolve}} [0, 1]; Dust and spark density {{sparks}} [0, 1800]; Ring color {{ringColor}}; Portal color {{portalColor}}.

## Acceptance checks
Adjust interior depth at an angle from either side. The core shifts relative to the rim. Only a thin seam remains edge-on. Set air distortion to zero to restore the background. At zero inward speed, dust keeps orbiting. Zero flow speed freezes all motion. Full dissolve removes light, particles and refraction.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with complete source files, dependencies and launch commands. Generate sample geometry and textures procedurally. Expose a reusable effect, support resizing, and release listeners and GPU resources on teardown.
