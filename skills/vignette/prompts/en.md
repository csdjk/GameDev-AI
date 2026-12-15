## Effect goal
Lens Vignette. Adjust the gradual light falloff between the central subject and the corners of the frame.

## Preview setup
Light a studio camera body with textured panels, metallic trim and a glass lens. Keep shadows, midtones and highlights in frame. Support orbiting and pausing.

## Implementation
Evaluate a soft mask from screen-space radius around the optical center. Multiply peripheral color by the attenuated transmission while preserving the center and channel ratios.

## Current settings
Enable effect {{enabled}}, Intensity {{amount}} [0, 1]. Vignette radius multiplier {{lensScale}} [0.35, 1.5]. Scale both the inner and outer radii of the falloff.

## Acceptance checks
Zero strength matches bypass. Raising it darkens the corners while the center exposure stays essentially constant. Orbit to verify the mask stays attached to the frame.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
