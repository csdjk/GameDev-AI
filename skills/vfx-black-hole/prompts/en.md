## Effect goal
Luminous Vortex Black Hole — A molten gold disk crosses the event horizon. Its far side bends into two arcs while blue-shifted dust sweeps the rim.

## Preview setup
Use a perspective view of a charcoal studio. Frame the silhouette, edge light and motion trails together. Support orbit, zoom and camera reset. Blend in linear color and apply the display transform once.

## Implementation
Integrate each viewing ray with variable steps based on radius and angular momentum. Accumulate the foreground disk, far arc and secondary image at plane crossings. Shear periodic noise radially and shift color using the orbital tangent. Sample the current scene with a deflection that grows toward the black hole. The horizon blocks all background light.

Use a 6 second loop with a representative frame at 2.36 seconds. Drive motion from absolute seconds and stable seeds. Support pause, playback rate, tap to restart and drag to orbit.

## Current settings
- Horizon radius (gravityScale) = {{gravityScale}} [1.12, 1.95]
- Disk span (diskReach) = {{diskReach}} [3.8, 8]
- Disk tilt (inclination) = {{inclination}} [-42, 42]
- Orbital rate (spinSpeed) = {{spinSpeed}} [0.35, 4]
- Photon ring (corona) = {{corona}} [0.1, 2]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
Orbit edge-on to see a foreground band crossing the dark center and a far arc bending over it. Orbit overhead for the spiral. Vary tilt and confirm the bright and dim sides shift.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source, dependencies and launch commands. Generate geometry and textures procedurally. Expose a reusable effect function, support resize and dispose resources on exit.
