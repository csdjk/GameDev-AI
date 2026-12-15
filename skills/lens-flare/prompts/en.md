## Effect goal
Lens Flare. Move an HDR emitter and occlude it with a flag to study colored ghosts along the optical axis.

## Preview setup
Build three staggered rows of towers from instanced boxes. Fade distant roofs into an amber and violet dusk sky. Break up the cool glass facades with warm lit windows. Move an HDR emissive sphere horizontally above the skyline, with an optional foreground flag and an orbit camera.

## Implementation
Project the emitter into screen space and sample depth and HDR luminance around the source. Place colored ghosts along the axis connecting its projected position and the optical center. Fade the ghosts on occlusion and outside the camera view.

## Current settings
Enable effect {{enabled}}, Flare intensity {{amount}} [0, 1], Lamp position {{position}} [-1, 1], Foreground flag {{occluder}}.

## Acceptance checks
Slide the emitter across the frame and confirm ghosts track its direction. Center the lamp, enable the flag and verify the ghosts disappear. Bypassing the effect preserves the visible emitter.

## Deliverables
Deliver a runnable Three.js example, setup steps, the controls above and a bypass comparison. Resize targets with the canvas and release GPU resources on teardown.
