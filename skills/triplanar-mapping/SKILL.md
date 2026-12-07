---
name: triplanar-mapping
description: "Blend three world-space texture projections on Three.js stone geometry and inspect UV stretch and axis weights. Use for seamless rocks, 三向投影 or UV 接缝."
---

# Triplanar mapping

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createTriplanarMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Supply a tileable linear-color texture and valid surface normals. Project world position onto ZY, XZ and XY for the X, Y and Z contributions. Normalize pow(abs(worldNormal), sharpness) by the component sum, accounting for nonuniform scale via the inverse-transpose normal transform. The current projection stays anchored to the world when the mesh translates. To lock the grain to a moving prop, perform both coordinates and normals in object space.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. Switch to axis weights and check that axis-aligned sides use a single channel. Increase sharpness to restrict blends. Scaling the texture must change frequency without moving the silhouette.

```ts
const effect = createTriplanarMaterial();
effect.set({ mode: "triplanar", sharpness: 8, scale: 1.4 });
mesh.material = effect.material;
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
