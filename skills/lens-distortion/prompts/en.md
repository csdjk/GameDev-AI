## Effect goal
Radial Lens Distortion. Use straight calibration lines to compare barrel and pincushion distortion.

## Preview setup
Mount a calibration board in front of a perspective camera. Include straight lines, tonal steps and patches of different line frequencies. Process the rendered scene and support orbit and zoom.

## Implementation
Normalize lens coordinates using the image aspect ratio and diagonal radius. Inversely map the output UV with a quadratic radial term. Positive and negative coefficients give barrel and pincushion distortion, with framing adjusted to avoid sampling outside the image.

## Current settings
Enable effect {{enabled}}, Distortion {{amount}} [-1, 1]. Crop zoom {{lensScale}} [1, 1.6]. When distortion is nonzero, divide the sampling offset from the image center by this zoom factor.

## Acceptance checks
At zero coefficient, chart lines match bypass. Reversing the sign reverses the curvature. The optical center remains fixed in screen space when orbiting.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
