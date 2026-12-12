---
name: shader-variant-stripping
description: "Explain Unity shader variant stripping with exact keyword, pass and shader rules, including shader-specific keyword exemptions. Use for Shader 变体裁剪、包体与构建优化."
---

# Shader variant stripping

This package is a browser decision laboratory adapted from [LcL-Tools-Unity](https://github.com/csdjk/LcL-Tools-Unity/tree/69839705e2c725d2aef19afe3cb5faf42ef05474/Editor/ShaderCollection/ShaderVariantStripper). It enumerates 48 synthetic variants: two shaders × three passes × eight keyword combinations. Counts describe this sample, not a scanned Unity project or measured build-time savings.

## Integrate

Use `src/model.ts` for the pure decision model and `createDemo` from `src/index.ts` with the Three.js host. Call `set` after parameter changes and `dispose` when leaving the page. Drive `update` from the host; this sample is static until inputs change. Call `setInputEnabled` to yield pointer interaction to camera orbiting.

The rule order follows the original tool:

1. An inactive policy retains all variants.
2. An excluded shader or pass removes every matching variant.
3. A shader exception bypasses keyword rules only.
4. Either excluded keyword removes the variant.

Point at a tile to see its pass, keywords and exact outcome. Export a JSON decision report for review. The JSON is **not** a directly importable ShaderStripperAssets asset.

## Use the real Unity tool

See [Unity integration](references/unity-tool.md). The original `IPreprocessShaders` implementation executes during Unity builds. The website cannot run Unity's shader compiler. Test the intended build target and graphics APIs with the project's scenes and runtime keyword combinations before enabling project rules.

## Run independently

Run `npm install` and `npm run dev`, then open `/examples/`. `npm run build` builds the standalone example. The package uses Three.js 0.187.0.

[中文提示词](prompts/zh.md) · [English prompt](prompts/en.md)
