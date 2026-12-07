---
name: thin-film
description: "Model angle-dependent iridescence from a thin air-film-air layer in Three.js and compare a painted hue ramp. Use for soap bubbles, oil-like iridescence, 薄膜干涉 or 镭射材质."
---

# Thin-film interference

Use [the material factory](src/index.ts) with a Three.js renderer. The package targets Three.js 0.187.0 and uses procedural geometry and textures. Preserve the included MIT license when redistributing the implementation.

## Integrate

1. Inspect the host mesh, geometry attributes, coordinate system, renderer color pipeline and resource ownership.
2. Import `createFilmMaterial` from `src/index.ts`. Instantiate one effect per independently configured material. Pass film thickness in nanometres and a refractive index above 1. Transform the normal and eye direction to the same space. Use Snell’s law in the layer and Fresnel s/p amplitudes at its boundaries. Evaluate the symmetric thin-film reflection at 650, 535 and 460 nm and compare to an artistic ramp. The opaque presentation uses stylized studio lighting and a three-sample color approximation. For a transmissive bubble, integrate the response with the host transmission and compositing pipeline.
3. Call `effect.set(parameters)` when inputs change. Parameters are partial and retain previous settings. Restore the previous host material when detaching. Call `effect.dispose()` when the effect is released.
4. Verify the following behavior. In film mode vary thickness and orbit a nonuniform-thickness surface. Verify the hue changes with incidence and thickness. Set variation to zero for a uniform layer. IOR affects the film model; the comparison ramp is intentionally independent of it.

```ts
const effect = createFilmMaterial();
effect.set({ model: "film", thickness: 500, ior: 1.33, variation: 0.55 });
mesh.material = effect.material;
```

## Preview and reproduce

Run `npm install` and `npm run dev` from the extracted package directory, then open `/examples/`. For an embedded preview, call `createDemo({ THREE, scene, camera, renderer })` and drive its `update(seconds)` and `dispose()` methods from the host. See [the independent example](examples/main.ts).

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md) for a from-scratch reproduction. Substitute each `{{parameter}}` with the preview value or its default in [entry.json](entry.json).
