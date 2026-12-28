## Effect goal
Color Curves. Adjust curve points and compare the affected grayscale and color detail.

## Preview setup
Fit a replaceable reference image to the frame with a centered crop. Choose a photograph with detail in shadows, midtones and highlights.

## Implementation
Map the scene-linear inputs 0, 0.25, 0.5, 0.75 and 1 through a smooth interpolating curve with fixed black and white endpoints. Apply it to master RGB or one selected channel. Retain excess HDR above one.

## Current settings
Enable effect {{enabled}}, Channel {{channel}} [Master RGB, Red, Green, Blue], Shadow output {{shadows}} [0, 1], Midtone output {{midtones}} [0, 1], Highlight output {{highlights}} [0, 1].
Curve mix {{curveBlend}} [0, 1]. Use this weight to blend the curve output into the original.

## Acceptance checks
Set the three outputs to 0.25, 0.5 and 0.75 for identity. Lower shadows and raise highlights to build an S curve. Select red and check that only that channel changes before display processing.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
