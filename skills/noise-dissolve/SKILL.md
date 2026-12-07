---
name: noise-dissolve
description: "Build a repeatable noise-driven cutout with a surviving colored edge for Three.js meshes. Use for disappearing enemies, eroding pickups, 噪声溶解 or 怪物消失."
---

# Noise dissolve

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createDissolveMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Apply `effect.material` to a mesh with UVs. The factory creates the noise texture once. Use the linear R channel as data and preserve the UV assignment when replacing the geometry. Set `view` to `material`, `noise` or `base`. Reuse the same texture when rewinding. Discarded fragments must expose the background through both faces. For skinned or shadow-casting actors, port the cutout to their existing vertex deformation and custom depth/distance materials.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. Set threshold to 0 and 1, then return to 0.5. The endpoints should be solid and empty and the exact same holes should return. Changing edge width must preserve hole coverage.

```ts
const effect = createDissolveMaterial();
effect.set({
  threshold: 0.5,
  edge: 0.1,
  edgeColor: "#ff7139",
  view: "material",
});
mesh.material = effect.material;
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
