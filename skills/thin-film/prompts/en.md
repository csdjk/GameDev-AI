## Effect goal
Show thin-film interference on one centered sphere. The curved surface displays a range of incident angles. Orbit to follow the color of a given thickness contour.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. Keep the thickness contours continuous as the camera orbits.

## Implementation
For an air/film/air stack, compute the transmitted angle using Snell’s law. At 650, 535 and 460 nm evaluate Fresnel s/p interface amplitudes, round-trip optical phase and resulting reflectance, then average polarizations. Modulate thickness in continuous object space for broad, seamless streaks. Illuminate the surface with neutral studio reflections to reveal its curvature and interference colors.

## Current settings
Thickness {{thickness}} nm [80,1200], IOR {{ior}} [1.05,1.8], variation {{variation}} [0,1].

## Acceptance checks
Changing thickness, IOR or angle shifts the reflected color. Zero variation gives a uniform layer with angle-dependent color across the sphere. Use an opaque material to present this three-wavelength reflection approximation.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
