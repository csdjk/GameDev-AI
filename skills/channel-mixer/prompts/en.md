## Effect goal
Channel Mixer. Inspect how channel contributions change hue with the neutral patches as a reference.

## Preview setup
Frame a 24-patch chart, a neutral ramp and glossy spheres. Keep lighting, camera exposure and tone mapping fixed, and provide a bypass switch.

## Implementation
Multiply scene-linear RGB by a row-major 3×3 matrix, with one output channel per row and R, G and B inputs in its columns. Allow signed coefficients and carry values above one into tone mapping.

## Current settings
Enable effect {{enabled}}, R into R {{rr}} [-2, 2], G into R {{rg}} [-2, 2], B into R {{rb}} [-2, 2], R into G {{gr}} [-2, 2], G into G {{gg}} [-2, 2], B into G {{gb}} [-2, 2], R into B {{br}} [-2, 2], G into B {{bg}} [-2, 2], B into B {{bb}} [-2, 2].

## Acceptance checks
Compare the identity matrix with bypass. Swap the red and blue rows. Red and blue patches should exchange while the neutral ramp stays neutral.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
