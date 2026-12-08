# GameDev-AI

[中文](README.zh-CN.md) · [Gallery](https://csdjk.github.io/GameDev-AI/) · [Community cases](https://csdjk.github.io/GameDev-AI/community/?lang=en) · [Contribute a case](https://csdjk.github.io/GameDev-AI/contribute/?lang=en)

A community-maintained game development library of interactive shaders and VFX, development tools, engine plugins and production workflows.

## Explore the atlas

Search the visual atlas by a term or a description such as “enemy disappears”. Open a demo, adjust its parameters and copy a complete prompt with those values, or download its independent Skill package.

| Live demo | GitHub |
| --- | --- |
| [Noise dissolve](https://csdjk.github.io/GameDev-AI/noise-dissolve/) | [Source & skill](skills/noise-dissolve) |
| [Fresnel rim lighting](https://csdjk.github.io/GameDev-AI/fresnel-rim/) | [Source & skill](skills/fresnel-rim) |
| [MatCap look development](https://csdjk.github.io/GameDev-AI/matcap-lookdev/) | [Source & skill](skills/matcap-lookdev) |
| [Flow mapping](https://csdjk.github.io/GameDev-AI/flow-map/) | [Source & skill](skills/flow-map) |
| [Triplanar mapping](https://csdjk.github.io/GameDev-AI/triplanar-mapping/) | [Source & skill](skills/triplanar-mapping) |
| [Thin-film interference](https://csdjk.github.io/GameDev-AI/thin-film/) | [Source & skill](skills/thin-film) |
| [Coyote time](https://csdjk.github.io/GameDev-AI/coyote-time/) | [Source & skill](skills/coyote-time) |
| [Instanced grass](https://csdjk.github.io/GameDev-AI/instanced-grass/) | [Source & skill](skills/instanced-grass) |
| [Mesh painting](https://csdjk.github.io/GameDev-AI/mesh-painter/) | [Source & skill](skills/mesh-painter) |

[Interactive glossary](https://csdjk.github.io/GameDev-AI/terms/) · [Unity/WebGL comparison](docs/verification/material-reference.md) · [Release clips and X drafts](docs/x-posts.md) · [Unity migration inventory](docs/unity-migration-inventory.csv)

## [Ink Slash](https://csdjk.github.io/GameDev-AI/ink-slash/)

![A curved ink stroke and scattered droplets](skills/ink-slash/assets/ink.jpg)

Tap to aim. Try three brush presets, slow down the swing or tune individual parameters. The effect uses TypeScript, Three.js and GLSL.

Copy [the entire skill directory](skills/ink-slash) to `~/.agents/skills/ink-slash` for a compatible agent, or put it in your project's skills directory. Keep the MIT license with redistributed copies. Start a new session and try this prompt.

> Use $ink-slash to add a brush arc to my Three.js character. Scatter ink when the strike connects.

[Integration guide](skills/ink-slash/references/integration.md) · [Standalone example](skills/ink-slash/examples)

Run the gallery locally with Node 24, `npm ci` and `npm run dev`. Open the printed URL. Build with `npm run build`. To run the example independently, copy the skill to an empty directory, install three@0.187.0 and Vite there, run `npx vite` and open `/examples/`.

[MIT](LICENSE)

[Explore all 162 original Unity studies](https://csdjk.github.io/GameDev-AI/unity/?lang=en) · [Source assets, local edition and reproduction](docs/unity-studies.md)

Models, textures and adapted shaders retain their individual credits and terms. [Asset credits](tools/unity-assets/CREDITS.md) · [Shader notices](website/public/unity-shader-notices.md)
