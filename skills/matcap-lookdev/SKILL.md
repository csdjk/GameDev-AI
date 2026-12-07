---
name: matcap-lookdev
description: "Shade a mesh using a generated material-capture texture sampled by view-space normals in Three.js. Use for clay, chrome, jade, MatCap 材质捕捉 or 快速外观预览."
---

# MatCap lookdev

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createCaptureMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Apply `effect.material` to a mesh with smooth normals. The factory generates three linear-color studio captures. Sample normalized view-space normal XY remapped to 0–1. Changing the camera or mesh updates the lookup. The optional circular swatch belongs to the preview and can be omitted when integrating only the material. Multiply by the linear tint before output conversion. This capture approximates a fixed lighting appearance.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. Switch among all three captures without changing geometry. Orbit and verify highlights remain expressed in view space. Toggle the swatch without changing the sculpture material.

```ts
const effect = createCaptureMaterial();
effect.set({ finish: "clay", tint: "#ffffff", showMap: true });
mesh.material = effect.material;
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
