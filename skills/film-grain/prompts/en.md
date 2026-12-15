## Effect goal
Film Grain. Inspect fine grain in the midtones, shadows and highlights. Pause for a still-frame comparison.

## Preview setup
Light a studio camera body with textured panels, metallic trim and a glass lens. Keep shadows, midtones and highlights in frame. Support orbiting and pausing.

## Implementation
Generate monochrome noise at output pixel resolution using the difference of two random values for a near-zero mean. Advance the seed at 24 Hz, fit the amplitude to luminance and freeze the seed when playback is paused.

## Current settings
Enable effect {{enabled}}, Intensity {{amount}} [0, 1]. Grain size {{lensScale}} pixels [1, 5]. Divide output pixel coordinates by grain size and round down before generating noise.

## Acceptance checks
Grain is strongest in the midtones and attenuates in deep shadows and highlights. A paused frame stays stable and zero strength restores the clean image.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
