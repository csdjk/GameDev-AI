## Effect goal
Color Curves. Adjust curve points and compare the affected gray and color patches.

## Preview setup
Frame a 24-patch chart, a neutral ramp and glossy spheres. Keep lighting, camera exposure and tone mapping fixed, and provide a bypass switch.

## Implementation
Map the scene-linear inputs 0, 0.25, 0.5, 0.75 and 1 through a smooth interpolating curve with fixed black and white endpoints. Apply it to master RGB or one selected channel. Retain excess HDR above one.

## Current settings
Enable effect {{enabled}}, Channel {{channel}} [Master RGB, Red, Green, Blue], Shadow output {{shadows}} [0, 1], Midtone output {{midtones}} [0, 1], Highlight output {{highlights}} [0, 1].

## Acceptance checks
Set the three outputs to 0.25, 0.5 and 0.75 for identity. Lower shadows and raise highlights to build an S curve. Select red and check that only that channel changes before display processing.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
