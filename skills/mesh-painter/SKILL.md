---
name: mesh-painter
description: Add Three.js raycast-to-UV texture painting with a live atlas, seam-aware circular strokes and resource cleanup. Use to paint a model, author a mask, inspect UVs, or implement 纹理绘制.
---

# Mesh Texture Painter

1. Open `examples/`. Draw across a face of the vessel and watch the flat texture preview. Turn it to expose the wrap seam. Reset clears previous strokes.
2. In `src/index.ts`, map pointer coordinates to normalized device coordinates relative to the actual renderer canvas, then intersect only the paintable mesh. Update its world matrices before testing. Skip strokes with no hit or no UV.
3. For the supplied cylindrical atlas, wrap U horizontally and convert V to canvas coordinates using 1 − v. Duplicate brush dabs across the left/right boundary. Break strokes across missed samples or discontinuous UVs on general atlases. Use interpolation only between compatible hits.
4. Use one CanvasTexture and flag it dirty after painting. Its canvas doubles as the live UV preview. This study uses sRGB pigment. For scalar masks use a linear data texture and a suitable material channel. General non-wrapping UV islands need edge dilation and island-aware seams.
5. Add pointer capture and cancellation for pen/touch input; ignore UI targets. Release capture, event listeners, generated texture, geometry and materials on disposal.

## Run the example

From the extracted skill directory, run `npm install` and `npm run dev`. Open the printed URL followed by `examples/`. Pass the renderer's canvas and its positioned parent as `canvas` and `container`. Use a perspective camera and call `update` before rendering the host scene. See [the standalone host](examples/main.js) and [the implementation](src/index.ts).
