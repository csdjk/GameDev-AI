## Effect goal
Subpixel Morphological Anti-Aliasing (SMAA). Compare morphological antialiasing on diagonal edges, line junctions and short contours.

## Preview setup
Frame a rotating metal impeller with high-contrast diagonal edges and thin spokes. Support pausing the rotor, orbiting and zooming.

## Implementation
Detect edges in the current frame. Search along contours and use area and search lookup textures to estimate blending weights. Blend adjacent pixels along the chosen directions, treating the lookup textures as data.

## Current settings
Enable effect {{enabled}}, Rotation (°/s) {{speed}} [0, 65]. Tilt the entire rotor by {{tilt}}° about the horizontal axis, from −55° to 55°.

## Acceptance checks
Toggle the effect and inspect stair-stepping on diagonals and line junctions. Flat interior colors should remain stable.

## Deliverables
Deliver a runnable Three.js example with setup steps and the controls above. Make bypass and processed output easy to compare, resize buffers with the canvas, and release GPU resources on teardown.
