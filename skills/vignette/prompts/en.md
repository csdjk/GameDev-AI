## Effect goal
Lens Vignette — Light falls off from the optical center toward the corners. Move the center to draw attention to a different subject.

## Preview setup
Fit a replaceable reference image to the frame without stretching it. Choose a backlit scene with a clear central silhouette and detailed corners.

## Implementation
Combine cosine-fourth falloff with the overlap area of two circular pupils for off-axis light. Give the aperture a soft eight-bladed outline. Multiply all three color channels by the same transmission.

Hover over the processed side, then drag the divider. With comparison off, drag the optical center. A longer pull narrows the bright area. Release to return to center.

## Current settings
Enable effect {{enabled}}, Intensity {{amount}} [0, 1]. Vignette radius multiplier {{lensScale}} [0.35, 1.5]. Scale both the inner and outer radii of the falloff.
Vignette softness {{irisSoftness}} [0, 1]. Widen the transition at the pupil edge while leaving the optical center clear.

## Acceptance checks
Zero intensity matches the source. Increasing it darkens the corners while preserving exposure at the center. Resizing keeps the falloff aligned with the frame.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
