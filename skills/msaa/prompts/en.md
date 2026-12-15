## Effect goal
Multisample Anti-Aliasing (MSAA). Compare geometric edge coverage at 2×, 4× and 8× and inspect the sample count supported by the device.

## Preview setup
Frame a rotating metal impeller with high-contrast diagonal edges and thin spokes. Support pausing the rotor, orbiting and zooming.

## Implementation
Allocate multisample color and depth attachments supported by the device. Record coverage per sample and resolve the buffer before post-processing. Select the highest supported count no greater than the request.

## Current settings
Enable effect {{enabled}}, Requested samples {{samples}} [2×, 4×, 8×], Rotation (°/s) {{speed}} [0, 65]. Tilt the entire rotor by {{tilt}}° about the horizontal axis, from −55° to 55°.

## Acceptance checks
Compare stationary diagonal silhouettes with MSAA on and off. Display the actual supported count and bypass multisampling when disabled.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
