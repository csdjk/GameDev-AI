---
name: vfx-portal
description: "Vortex Portal: Shape a swirling portal, dissolve its aperture and watch sparks escape along the luminous rim."
---

# Vortex Portal

Rebuild a magic portal with a swirling aperture, a separate luminous ring and independently fading sparks. The source graph exposes Radius, RingColor, PortalColor, PortalTwirlStrength, PortalSpeed, PortalScale and PortalDissolveAmount. This implementation uses analytic polar coordinates and procedural noise rather than importing Unity graph assets. Integrate inward travel separately. Set `inflow` to zero to keep dust orbiting at a fixed radius, or `speed` to zero to freeze all motion.

## Integrate

1. Inspect the host renderer, scene, time source, camera and resource ownership.
2. Import `createDemo` from [src/index.ts](src/index.ts). Pass `{ THREE, scene, camera, renderer, lang }`; the host retains its render loop and renderer.
3. Call `set(values)` with values from [entry.json](entry.json). Partial updates retain the remaining settings. Advance `update(elapsedSeconds, deltaSeconds)` from the host loop; pass zero delta while paused.
4. Use the returned `homeOffset` for an initial orbit view and `groundY` when attaching a studio floor. Call `dispose()` exactly once when removing the preview.
5. Keep the portal at local Z = 0. The shader orients one lathed interior away from each camera and clips its wall and dust at the aperture. Set `depth` to zero to flatten the interior. Draw the backdrop first. Zero refraction or full dissolve skips the scene color copy.

## Standalone preview

Run `npm install` and `npm run dev` in the extracted directory, then open `/examples/`. The package uses Three.js 0.187.0 and contains its own geometry, shaders, controls and example page.

## WebGPU background

For an opaque orbital backdrop use [createPortalPass](src/portal-webgpu.ts) with a WebGPU device and a non-sRGB canvas format. Await creation once, call `draw(pass, width, height, seconds, x, y)` before ending the render pass, then submit the encoder. Supply drawing-buffer dimensions, a clock in seconds and an optional pointer in −1…1 with positive Y up. Dispose the pass before releasing the host device. For a transparent portal in a 3D scene use `createDemo` instead.

## 中文接入说明

制作带旋涡入口、独立能量环和衰减火花的传送门。入口以极坐标扭曲噪声构成，环和粒子共用半径与时间。网页改编对应原图的半径、颜色、扭曲、速度、溶解等参数，采用程序化纹理实现。内吸速度归零时星尘保持绕转，流动速度归零时画面静止，完全溶解时隐藏全部能量和粒子。

预览、参数和销毁接口见 [src/index.ts](src/index.ts)。门洞固定在局部 Z = 0 平面。着色器根据相机所在侧调整内壁朝向，按视线穿过门平面的位置裁剪内壁和星尘。`depth` 控制内部纵深，设为零时压平。先绘制背景，门沿才能折射后方景物。`refraction` 为零或完全溶解时会跳过背景拷贝。

## Reproduction and source

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md), substituting each `{{parameter}}` with its current value. [Source mapping](references/source.md) records the original repository, revision and adaptation boundaries. Preserve [LICENSE](LICENSE) when redistributing this implementation.
