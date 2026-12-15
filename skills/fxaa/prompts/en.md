## Effect goal
Fast Approximate Anti-Aliasing (FXAA). Inspect smoothing along high-contrast fan blades and crossing wires at native resolution.

## Preview setup
Frame a rotating metal impeller with high-contrast diagonal edges and thin spokes. Support pausing the rotor, orbiting and zooming.

## Implementation
Detect discontinuities in the current frame’s luminance. Choose blending samples along the local edge direction. Process each frame independently without a history buffer.

## Current settings
Enable effect {{enabled}}, Rotation (°/s) {{speed}} [0, 65]. Tilt the entire rotor by {{tilt}}° about the horizontal axis, from −55° to 55°.

## Acceptance checks
Switch FXAA off at the same camera pose to reveal edge steps. Compare the crossed wires, flat surfaces and fine details.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
