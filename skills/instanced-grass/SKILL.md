---
name: instanced-grass
description: Build a fair Three.js InstancedMesh versus individual mesh benchmark using deterministic grass transforms and actual draw counters. Use for foliage batching, draw calls, GPU instancing or 草地实例化.
---

# Instanced Grass

1. In `src/index.ts`, use the seeded placement routine for both modes. Reuse precisely the same geometry, shader, transforms, wind time and camera. Keep the ground and lights for both runs.
2. For instancing, fill matrix slots once using `setMatrixAt`; update the buffer after writing. For ordinary meshes, share geometry and material and assign the same matrices. Keep frustum policy equivalent in this benchmark.
3. Use the same vertex-space bend in both modes. Read world position from the instance transform when present, then perturb only tip vertices. Animate one wind uniform rather than uploading every instance each frame.
4. Compare `renderer.info.render.calls` after a rendered frame. Total calls include the ground. The reported interval is a moving average of wall-clock frame intervals; it includes scheduling, vsync and CPU work and cannot isolate GPU duration. Allow a few frames after mode changes.
5. Raise count gradually on mobile. Rebuild renderables only when count or mode changes. Dispose instance-specific buffers when replacing a batch; release shared geometry and materials once on teardown.

## Run the example

From the extracted skill directory, run `npm install` and `npm run dev`. Open the printed URL followed by `examples/`. Pass the renderer's canvas and its positioned parent as `canvas` and `container`. Use a perspective camera and call `update` before rendering the host scene. See [the standalone host](examples/main.js) and [the implementation](src/index.ts).
