## Effect goal
White Balance. Inspect white balance against gray and adjust temperature and tint independently.

## Preview setup
Fit a replaceable reference image to the frame with a centered crop. Use a photograph that includes neutral gray objects and bright whites.

## Implementation
Use D65 as the neutral reference. Convert the temperature and green–magenta shift into a Bradford chromatic adaptation matrix, transform scene-linear sRGB, then tone map and encode for display.

## Current settings
Enable effect {{enabled}}, Temperature {{temperature}} [-1, 1], Green–magenta tint {{tint}} [-1, 1].
Protect whites {{whiteProtection}} [0, 1]. Use input luminance to retain a portion of the original color in bright whites.

## Acceptance checks
Set both axes to zero and compare with bypass. Sweep each axis separately to reveal its distinct cast on neutral areas. Check shadow and highlight detail in the image.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
