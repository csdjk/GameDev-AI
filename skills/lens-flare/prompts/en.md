## Effect goal
Lens Flare. Move an HDR emitter and occlude it with a flag to study colored ghosts along the optical axis.

## Preview setup
Build a sunset harbor with stepped glass towers, a curved promenade and a suspension bridge using instanced geometry. Light clusters of warm windows against cool glass and send headlights in both directions along the shore. Move an HDR sun horizontally behind the tallest tower on the left. Drag the sky to move the sun and release it to resume its path. Fade distant ridges into haze, drift two layers of clouds and light their edges from the sun. Distort reflections of the sky, skyline and lights with small ripples. Support an orbit camera and a switchable foreground flag.

## Implementation
Project the emitter into screen space and sample depth and HDR luminance around the source. Add six diffraction rays and a horizontal streak to the emitter. Place spectral rings and blue-violet hexagonal ghosts along the axis connecting its projected position and the optical center. Fade the ghosts on occlusion and outside the camera view.

## Current settings
Enable effect {{enabled}}, Flare intensity {{amount}} [0, 1], Lamp position {{position}} [-1, 1], Foreground flag {{occluder}}.

## Acceptance checks
Slide the emitter across the frame and confirm ghosts track its direction. Center the lamp, enable the flag and verify the ghosts disappear. Bypassing the effect preserves the visible emitter.

## Deliverables
Deliver a runnable Three.js example, setup steps, the controls above and a bypass comparison. Resize targets with the canvas and release GPU resources on teardown.
