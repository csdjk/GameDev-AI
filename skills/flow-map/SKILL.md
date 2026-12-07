---
name: flow-map
description: "Animate a Three.js surface with a two-phase flow map and inspect the local vector field. Use for water currents, FlowMap, 涡流 or 方向贴图."
---

# Flow map

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createFlowMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Use mesh UVs on a surface, decode the linear RG flow map as signed velocity, then sample the surface with two sawtooth phases half a cycle apart. Crossfade using a triangular weight so the wrapping phase has zero weight. Feed elapsed seconds to `effect.update(seconds)` once per frame from the host clock. The shader uses centered RG values as the neutral direction. Keep simulation strength separate from texture tiling.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Pass elapsed time in seconds to the flow material each frame. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. Pause with a fixed clock value, then set strength to zero while advancing the clock. Surface details must remain fixed at zero strength. In vector mode the arrows should show the vortex direction.

```ts
const effect = createFlowMaterial();
effect.set({ speed: 0.55, strength: 0.48, tiling: 2, view: "surface" });
mesh.material = effect.material;
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
