## Effect goal
Compare clay, chrome and jade looks on the same smooth torus-knot sculpture.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Generate three sphere capture textures with soft clay shading, bright chrome strips and a translucent-looking jade interior. Transform normals with the view normal matrix, renormalize per fragment, remap XY to [0,1], sample the capture, multiply by linear tint and convert to output color space.

## Current settings
Finish {{finish}} (clay/chrome/jade), tint {{tint}}, show map swatch {{showMap}}.

## Acceptance checks
Switch finishes without changing the silhouette. Highlights remain view-relative as the camera orbits. Toggling the swatch leaves the material intact.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
