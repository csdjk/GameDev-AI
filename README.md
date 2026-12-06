# GameDev-AI

[中文](README.zh-CN.md) · [Gallery](https://csdjk.github.io/GameDev-AI/)

Open-source game development skills with playable examples.

## [Ink Slash](https://csdjk.github.io/GameDev-AI/ink-slash/)

![A curved ink stroke and scattered droplets](skills/ink-slash/assets/ink.jpg)

Tap to aim. Try three brush presets, slow down the swing or tune individual parameters. The effect uses TypeScript, Three.js and GLSL.

Copy [the entire skill directory](skills/ink-slash) to `~/.agents/skills/ink-slash` for a compatible agent, or put it in your project's skills directory. Keep the MIT license with redistributed copies. Start a new session and try this prompt.

> Use $ink-slash to add a brush arc to my Three.js character. Scatter ink when the strike connects.

[Integration guide](skills/ink-slash/references/integration.md) · [Standalone example](skills/ink-slash/examples)

Run the gallery locally with Node 24, `npm ci` and `npm run dev`. Open the printed URL. Build with `npm run build`. To run the example independently, copy the skill to an empty directory, install three@0.187.0 and Vite there, run `npx vite` and open `/examples/`.

[MIT](LICENSE)
