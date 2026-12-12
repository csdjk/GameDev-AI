## Effect goal
Implement Panini projection for a wide-angle Three.js camera. Place equal-size spheres and vertical columns along both sides of a concourse and move an exhibit across the view.

## Preview setup
Use a level orbit camera at a 120° horizontal field of view. Arrange five equal red spheres across the frame and add ceiling beams.

## Implementation
Read both half-angle tangents from the perspective projection matrix. Invert the cylindrical mapping per output pixel and sample the original image. Derive a uniform crop from the projected source extent.

## Current settings
Projection enabled {{enabled}}, horizontal field of view {{fov}}°, projection distance D {{distance}}, crop to fit {{crop}}, move exhibit {{motion}}.

## Acceptance checks
At D = 0, reproduce every source pixel. Full crop fills the frame. Zero crop reveals the original image bounds. Resize the viewport and check that vertical columns remain straight.

## Deliverables
Provide the runnable Three.js scene, inverse-projection shader and parameter controls.
