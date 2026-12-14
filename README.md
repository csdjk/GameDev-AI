# GameDev-AI

[中文](README.zh-CN.md) · [Gallery](https://csdjk.github.io/GameDev-AI/) · [Community cases](https://csdjk.github.io/GameDev-AI/community/?lang=en) · [Contribute a case](https://csdjk.github.io/GameDev-AI/contribute/?lang=en)

A community-maintained game development library of interactive shaders and VFX, development tools, engine plugins and production workflows.

## Explore the atlas

Search the visual atlas by a term or a description such as “enemy disappears”. Open a demo, adjust its parameters and copy a complete prompt with those values. Some demos also offer an independent Skill package.

Drop a file onto a texture row or use its upload icon to try a local image. Undo the change or restore the original at any time. A lock indicates a live render target or a texture requiring a specialized format.

Material previews choose a suitable built-in surface by default, including a draped cloth swatch. Use the viewport model toolbar to switch surfaces, or select/drop a local GLB, GLTF, FBX or OBJ file. Select GLTF sidecar BIN files together. Imports apply the current effect to a normalized static mesh, not its original material or skeletal animation. Files are processed locally (up to 64 MiB, 300,000 vertices and 500,000 triangles); Draco-compressed GLTF is not supported.

**Copy a prompt** and give it directly to a coding agent working in an empty project. Gallery cards use published defaults. Detail pages include the current settings and camera. The text contains no local files. If an asset is missing, the agent can generate it or include a redistributable equivalent and describe visible differences.

**Download a replay kit** to run the original implementation or transfer replacement textures and custom static meshes. Check the original images and their metadata before sharing the kit. Extract it, run `npm ci` and `npm start` with Node.js 22.12+, then open the printed URL. The kit preserves interactive behavior without recording transient brush strokes or ripples.

| Live demo | GitHub |
| --- | --- |
| [Noise dissolve](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=b0c777880bfef7648945b2a35b7d7f4e) | [Source & skill](skills/noise-dissolve) |
| [Fresnel rim lighting](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=a1c244f88fd444c4c95f1b786eba11f7) | [Source & skill](skills/fresnel-rim) |
| [MatCap look development](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=1293db7987a8c2f4e8d21f42d946a5ed) | [Source & skill](skills/matcap-lookdev) |
| [Flow mapping](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=3db40c37c20ca9c4c910280c101dbb38) | [Source & skill](skills/flow-map) |
| [Triplanar mapping](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=52726ddaca95e6d4abfdb1bbdc847f95) | [Source & skill](skills/triplanar-mapping) |
| [Coyote time](https://csdjk.github.io/GameDev-AI/coyote-time/) | [Source & skill](skills/coyote-time) |
| [Instanced grass](https://csdjk.github.io/GameDev-AI/effects/?collection=urp&case=ad1a8d08174bcef4ebabbf60cfe8f8b3) | [Source & skill](skills/instanced-grass) |
| [Mesh painting](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=72710755992a814439295f6f8fe368f9) | [Source & skill](skills/mesh-painter) |

[Interactive glossary](https://csdjk.github.io/GameDev-AI/terms/) · [Unity/WebGL comparison](docs/verification/material-reference.md) · [Release clips and X drafts](docs/x-posts.md) · [Unity migration inventory](docs/unity-migration-inventory.csv)

## [Ink Slash](https://csdjk.github.io/GameDev-AI/ink-slash/)

![A curved ink stroke and scattered droplets](skills/ink-slash/assets/ink.jpg)

Tap to aim a three-hit combo. Two quick strokes lead into a backward leap, a suspended turn and a diving ink burst. Switch between Ink & Vermilion, Moonlit Ink and Astral Ink, pause and scrub the timeline, or tune the brush and bloom. The effect uses TypeScript, Three.js and GLSL.

Copy [the entire skill directory](skills/ink-slash) to `~/.agents/skills/ink-slash` for a compatible agent, or put it in your project's skills directory. Keep the MIT license with redistributed copies. Start a new session and try this prompt.

> Use $ink-slash to add a three-hit brush combo to my Three.js character. Scatter ink when the strike connects.

[Integration guide](skills/ink-slash/references/integration.md) · [Standalone example](skills/ink-slash/examples)

Run the gallery locally with Node 24, `npm ci` and `npm run dev`. Open the printed URL. Build with `npm run build`. To run the example independently, copy the skill to an empty directory, install three@0.187.0 and Vite there, run `npx vite` and open `/examples/`.

Run `npm test` for the historical regression properties. [Setup, seed replay and coverage](tests/properties/README.md)

Run `npm run audit:invariants` to reproduce the invariant proofs and counterexamples. [Scope, assumptions, findings and setup](docs/invariants/README.md)

[MIT](LICENSE)

[Explore curated Unity studies](https://csdjk.github.io/GameDev-AI/unity/?lang=en) · [Source assets, local edition and reproduction](docs/unity-studies.md)

Models, textures and adapted shaders retain their individual credits and terms. [Asset credits](tools/unity-assets/CREDITS.md) · [Shader notices](website/public/unity-shader-notices.md)
