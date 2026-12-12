## Effect goal
White Balance. Inspect white balance against gray and adjust temperature and tint independently.

## Preview setup
Frame a 24-patch chart, a neutral ramp and glossy spheres. Keep lighting, camera exposure and tone mapping fixed, and provide a bypass switch.

## Implementation
Use D65 as the neutral reference. Convert the temperature and green–magenta shift into a Bradford chromatic adaptation matrix, transform scene-linear sRGB, then tone map and encode for display.

## Current settings
Enable effect {{enabled}}, Temperature {{temperature}} [-1, 1], Green–magenta tint {{tint}} [-1, 1].

## Acceptance checks
Set both axes to zero and compare with bypass. Sweep each axis separately to reveal its distinct cast on the gray patches. Check shadow and highlight detail on the spheres.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
