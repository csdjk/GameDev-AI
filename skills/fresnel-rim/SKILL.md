---
name: fresnel-rim
description: "Add view-dependent additive rim lighting to a Three.js target or preview drone. Use for lock-on highlighting, enemy outlines, 菲涅尔边缘光 or 瞄准高亮."
---

# Fresnel rim light

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createRimMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Attach an overlay mesh with the host geometry and the returned material as a child of the base mesh. Keep its child transform at identity. Render the opaque base first and the transparent additive overlay with depth testing enabled and depth writes off. Transform normals and eye vectors to the same space. Reuse the existing morph or skin deformation for an animated host; the bundled example uses rigid geometry.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. Orbit around the target and verify the band follows the silhouette. At zero intensity only the target remains. Raise the exponent to narrow the band.

```ts
const effect = createRimMaterial();
effect.set({ power: 2.8, intensity: 1.3, color: "#53eaff" });
const overlay = new THREE.Mesh(mesh.geometry, effect.material);
mesh.add(overlay);
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
