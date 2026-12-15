## Effect goal
Image Sharpening. Adjust local edge contrast on a resolution target with line pairs and tonal steps.

## Preview setup
Mount a calibration board in front of a perspective camera. Include straight lines, tonal steps and patches of different line frequencies. Process the rendered scene and support orbit and zoom.

## Implementation
Sample the center and four axial neighbors in linear light. Subtract their mean from the center to obtain high-frequency detail, scale it and add it back with a limit on local overshoot.

## Current settings
Enable effect {{enabled}}, Intensity {{amount}} [0, 1]. Sample radius {{lensScale}} pixels [0.5, 4]. Use this distance for all four neighboring samples.

## Acceptance checks
Zero strength reproduces the input. Fine lines and tonal edges gain local contrast without changing uniform patches.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
