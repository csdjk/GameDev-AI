## Effect goal
Rift-Shattering Slashes — A slash shatters the view. Objects split along the cracks as reflections sweep over tumbling glass. The shards fly past the viewer and fall back into the void.

## Preview setup
Use a perspective view of a charcoal studio. Frame the silhouette, edge light and motion trails together. Support orbit, zoom and camera reset. Blend in linear color and apply the display transform once.

## Implementation
Extrude and bevel adjacent cells along the slash. Capture scene color and depth in six directions from the impact, excluding the effect. Use world-space reflection vectors and depth to correct parallax. Compute refraction from normals and thickness, then sample the current camera transmission buffer separately for each color channel.

Use a 3.4 second loop with a representative frame at 1.09 seconds. Drive motion from absolute seconds and stable seeds. Support pause, playback rate, tap to restart and drag to orbit.

## Current settings
- Blade reach (bladeReach) = {{bladeReach}} [5.1, 8.7]
- Blade width (bladeWidth) = {{bladeWidth}} [0.42, 1.7]
- Slash angle (tilt) = {{tilt}} [8, 54]
- Space distortion (warp) = {{warp}} [0, 1.75]
- Rift width (splitGap) = {{splitGap}} [0.16, 1.64]
- Shard travel (throwRange) = {{throwRange}} [1.6, 5.6]
- Crystal count (shardCount) = {{shardCount}} [16, 192]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
Place contrasting objects in front of and behind the glass. Move the front object to see its reflection shift. Move the rear object and check the different offsets through adjacent shards.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source, dependencies and launch commands. Generate geometry and textures procedurally. Expose a reusable effect function, support resize and dispose resources on exit.
