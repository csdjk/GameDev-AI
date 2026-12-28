## Effect goal
Panini Projection — Slide an orrery along the track and compare the proportions of the outer red spheres and columns with and without Panini projection.

## Preview setup
Look straight down an orbital observatory at a horizontal field of view of 120°. Place five equal red spheres on an arc and use the pillars and ceiling beams as straight references.

## Implementation
Invert the cylindrical longitude per pixel and sample the perspective frame. Correction narrows stretched spheres at the edges but changes how much the beams curve and how much of the scene fits. Invert the same mapping for pointer placement on the track.

Turn off automatic motion and drag the orrery to one end. Toggle projection, then change the distance and crop while watching the outer spheres and beams.

## Current settings
Projection enabled {{enabled}}, horizontal field of view {{fov}}°, projection distance D {{distance}}, crop to fit {{crop}}, move exhibit {{motion}}.

## Acceptance checks
At D = 0 the original perspective returns. Full crop fills the frame and vertical pillars stay straight across field-of-view changes.

## Deliverables
Provide the runnable Three.js scene, inverse-projection shader and parameter controls.
