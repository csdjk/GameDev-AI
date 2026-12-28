## Effect goal
Radial Lens Distortion. Use straight calibration lines to compare barrel and pincushion distortion.

## Preview setup
Fit a replaceable reference image to the frame with a centered crop. Choose straight architectural features and a clear horizon to reveal the direction of bending.

## Implementation
Normalize lens coordinates using the image aspect ratio and diagonal radius. Inversely map the output UV with a quadratic radial term. Positive and negative coefficients give barrel and pincushion distortion, with framing adjusted to avoid sampling outside the image.

## Current settings
Enable effect {{enabled}}, Distortion {{amount}} [-1, 1]. Crop zoom {{lensScale}} [1, 1.6]. When distortion is nonzero, divide the sampling offset from the image center by this zoom factor.
Axis squeeze {{lensSqueeze}} [-2, 2]. Multiply the two lens axes by opposite powers of two. Zero keeps the response radially symmetric.

## Acceptance checks
At zero coefficient, straight features match the source. Reversing the sign reverses the curvature. The optical center remains fixed as the viewport changes.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
