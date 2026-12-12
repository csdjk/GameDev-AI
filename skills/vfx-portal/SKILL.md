---
name: vfx-portal
description: "Vortex Portal: Shape a swirling portal, dissolve its aperture and watch sparks escape along the luminous rim."
---

# Vortex Portal

Rebuild a magic portal with a swirling aperture, a separate luminous ring and independently fading sparks. The source graph exposes Radius, RingColor, PortalColor, PortalTwirlStrength, PortalSpeed, PortalScale and PortalDissolveAmount. This implementation uses analytic polar coordinates and procedural noise rather than importing Unity graph assets. A single retained clock drives both the aperture and sparks; changing speed to zero freezes the current state.

## Integrate

1. Inspect the host renderer, scene, time source, camera and resource ownership.
2. Import `createDemo` from [src/index.ts](src/index.ts). Pass `{ THREE, scene, camera, renderer, lang }`; the host retains its render loop and renderer.
3. Call `set(values)` with values from [entry.json](entry.json). Partial updates retain the remaining settings. Advance `update(elapsedSeconds, deltaSeconds)` from the host loop; pass zero delta while paused.
4. Use the returned `homeOffset` for an initial orbit view and `groundY` when attaching a studio floor. Call `dispose()` exactly once when removing the preview.
5. Ring and aperture stay aligned as radius changes. Zero speed stops motion. Full dissolve removes the energy and sparks. Release GPU resources when leaving.

## Standalone preview

Run `npm install` and `npm run dev` in the extracted directory, then open `/examples/`. The package uses Three.js 0.187.0 and contains its own geometry, shaders, controls and example page.

## 中文接入说明

制作带旋涡入口、独立能量环和衰减火花的传送门。入口以极坐标扭曲噪声构成，环和粒子共用半径与时间。网页改编对应原图的半径、颜色、扭曲、速度、溶解等参数，采用程序化纹理实现。速度为零时保持当前画面，溶解为一时隐藏全部能量与火花。

预览、参数和销毁接口见 [src/index.ts](src/index.ts)。验证要点：半径变化时入口与环同步；速度为零后动画停止；溶解为一时能量与火花完全消失；切换页面释放 GPU 资源。

## Reproduction and source

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md), substituting each `{{parameter}}` with its current value. [Source mapping](references/source.md) records the original repository, revision and adaptation boundaries. Preserve [LICENSE](LICENSE) when redistributing this implementation.
