---
name: instanced-grass
description: Build a fair Three.js InstancedMesh versus individual mesh benchmark using deterministic grass transforms and actual draw counters. Use for foliage batching, draw calls, GPU instancing or 草地实例化.
---

# Instanced Grass

1. In `src/index.ts`, use the same seeded foreground placements in both modes. Keep the tiled landscape and its distance tiers unchanged. Reuse precisely the same geometry, shader, transforms, wind time and camera. Keep the ground and lights for both runs.
2. For instancing, fill matrix slots once using `setMatrixAt`; update the buffer after writing. For ordinary meshes, share geometry and material and assign the same matrices. Keep frustum policy equivalent in this benchmark.
3. Use the same vertex-space bend in both modes. Read world position from the instance transform when present, then perturb only tip vertices. Use the shared [wind field](src/wind.ts) for gusts and tip flutter. Update the clock, not each blade.
4. Compare `renderer.info.render.calls` after a rendered frame. Total calls include the background meadow, sky, hills, trees and flowers. The reported interval is a moving average of wall-clock frame intervals; it includes scheduling, vsync and CPU work and cannot isolate GPU duration. Allow a few frames after mode changes.
5. Raise count gradually on mobile. Rebuild renderables only when count or mode changes. Dispose instance-specific buffers when replacing a batch; release shared geometry and materials once on teardown.

## Explore the field

Use WASD or the arrow keys, with Shift to run. On touch screens drag the stick and push it to the rim to run. The traveler toggle restores a grass-only view. [Movement](src/roam.ts) updates the follow target and the grass contact trail before the meadow update. [The character picker](src/companions.ts) starts with SKM_Quinn_Simple (Quinn.glb). It can also play the included [RobotExpressive](src/traveler.ts) clips. Preserve both asset notices; local third-party costumes are not bundled. Keep the traveler in the same state in both benchmark modes; its draws count toward the scene total.

Move the mouse over the field to orbit without holding a button. Right drag also works. Optional mouse lock lets you turn past the screen edge; Esc releases it. Scroll to zoom. Use **Space** or Jump for a standing or running jump. The [jump motor](src/jump.ts) owns altitude; the robot plays its in-place Jump, and Quinn uses the thigh and calf directions adapted from KayKit Jump_Idle. Ground contact fades during flight. Landing bends the grass without cutting or igniting it.

Use the left mouse button to attack. Hold left click, **J** or the slash button for Quinn’s three-part flame arc. **K** or Ignite lights a patch ahead with any traveler. Set Blade flame to zero to leave only stubble and clippings. [The world grid](src/burn-field.ts) advances at 15 Hz, while [the rig overlay](src/flame-arc.ts) and [pooled effects](src/embers.ts) follow the preview clock. For a custom in-game fire source, call `meadow.scars.stamp(worldX, worldZ, radius, true, false)` on contact. Pass `false, true` instead to cut without ignition. The roaming update advances and uploads the shared field; do not tick it a second time.

The three [motion tracks](src/quinn-motion.ts) adapt Slice Diagonal, Slice Horizontal and Chop from [KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) by Kay Lousberg ([CC0](https://kaylousberg.itch.io/kaykit-adventurers)). Only the joint directions, torso offsets and hand orientation are baked offline; no additional character or runtime download is needed. Keep the hand socket fixed when adapting the rig. Fire uses world-aligned sampling planes with smoothly blended directional weights; do not re-center volume noise or charcoal grain on the camera.

## Run the example

From the extracted skill directory, run `npm install` and `npm run dev`. Open the printed URL followed by `examples/`. Pass the renderer's canvas and its positioned parent as `canvas` and `container`. Use a perspective camera with the returned `eye` and `target`, update the orbit before calling `update` and render the host scene. For an outdoor scene without the benchmark, use [createMeadow](src/meadow.ts) with a perspective camera, canvas, season and daylight multipliers; add its root, call `update(seconds, wind)` before rendering and `dispose()` on teardown. See [the standalone host](examples/main.js) and [the implementation](src/index.ts).
