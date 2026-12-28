## Effect goal
Lift, Gamma, Gain. Grade a reference image through shadow, midtone and highlight response.

## Preview setup
Fit a replaceable reference image to the frame with a centered crop. Compare a photograph with deep blacks and bright whites at a fixed exposure.

## Implementation
Apply per-channel lift, gamma and gain in scene-linear RGB. Set the black level with lift, shape the midtones with gamma and scale highlights with gain. Compare against the same lighting and material inputs.

## Current settings
Enable effect {{enabled}}, Lift R {{liftR}} [-0.25, 0.25], Lift G {{liftG}} [-0.25, 0.25], Lift B {{liftB}} [-0.25, 0.25], Gamma R {{gammaR}} [0.25, 4], Gamma G {{gammaG}} [0.25, 4], Gamma B {{gammaB}} [0.25, 4], Gain R {{gainR}} [0, 3], Gain G {{gainG}} [0, 3], Gain B {{gainB}} [0, 3].
Protect deep blacks {{blackProtection}} [0, 1]. Retain the original black level in the darkest pixels and ease into the adjusted midtones.

## Acceptance checks
Set lift to zero and gamma and gain to one to recover the input. Adjust blue lift, green gamma and red gain independently and compare the response along the neutral ramp.

## Deliverables
Deliver the working demo, editable controls and reproduction steps. Specify the working color space and the position of the correction before tone mapping.
