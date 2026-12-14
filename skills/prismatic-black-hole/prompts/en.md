## Effect goal
Stardust races inward as the disk winds tight. Twin jets flare and two ripples of light carry bright shards outward.

## Preview setup
Reuse the standard preview studio backdrop and translucent grid floor. Orbit, zoom, reset the camera or pause on a frame.

## Implementation
Shade the tilted accretion disk with differentially rotating spirals and a far-side arc. Use a thin-lens screen-space pass to resample the already-rendered studio, warping nearby grid lines without replacing the backdrop. Preserve the charge, release and staggered shockwaves.

## Current settings
- Core radius {{coreRadius}} [0.28, 0.72]
- Disk width {{diskWidth}} [1, 2.8]
- Tilt (°) {{tilt}} [-90, 90]
- Ribbon bend {{bend}} [0, 1.6]
- Gravitational lens strength {{lens}} [0, 1.6]
- Hue shift (°) {{hue}} [-180, 180]
- Jet intensity {{jetIntensity}} [0, 2]
- Stars and streaks {{sparks}} [0, 360]
- Spin speed {{speed}} [-2, 2]
- Burst intensity {{burst}} [0, 1.4]
- Burst interval (s) {{interval}} [1.8, 6]
- Velocity stretch {{streak}} [0, 2]

## Acceptance checks
Pause and move lens strength from zero to one: grid lines under the core should bend, with the distant studio and dark core unchanged. Orbit and confirm that distortion follows the core. With burst strength at zero, steady flow persists; debris still flies outward with reversed spin.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with sources, dependencies and launch commands. Generate ribbons and particles procedurally, handle resize and release GPU resources on teardown.
