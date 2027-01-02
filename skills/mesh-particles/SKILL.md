---
name: mesh-particles
description: Particles peel off an animated surface and curl around the pointer in cyan and amber arcs.
---

# Animated Mesh Particles

Emit particles from triangle surfaces using an area-weighted cumulative distribution and barycentric samples. Use the same deformation function for the visible source and for each particle evaluated at its birth time. Preserve those birth positions, advect the particles by age and fade short line-segment trails. This preview uses a procedural deforming torus-knot mesh; the source Unity graph samples a SkinnedMeshRenderer. A production skinned model must sample its deformed positions/normals and transform them to the particle system space.

Use the skinned pose of Quinn when available. Refresh the stored surface sample only on a new birth. Subdivide each trail along past positions, fade the tip and break the trail on respawn. The release band sweeps the character automatically: intact areas keep the NPR surface while swept areas peel into particles and recover. Press and drag across the character: an aperture opens at the pointer, revealing the wireframe and curling the particles around it, and the surface closes again on release. Hide the source mesh and toggle trails to inspect the silhouette left by the particles.

## Integrate

1. Inspect the host renderer, scene, time source, camera and resource ownership.
2. Import `createDemo` from [src/index.ts](src/index.ts). Pass `{ THREE, scene, camera, renderer, canvas, orbit, lang }`; the host retains its render loop and renderer.
3. Call `set(values)` with values from [entry.json](entry.json). Partial updates retain the remaining settings. Advance `update(elapsedSeconds, deltaSeconds)` from the host loop; pass zero delta while paused.
4. Use the returned `homeOffset` for an initial orbit view and `groundY` when attaching a studio floor. Call `dispose()` exactly once when removing the preview.
5. Particles reveal the source shape with the mesh hidden. Zero spread preserves each sampled birth position. Lifetime and speed do not change particle count. Disabling trails removes only the line segments.

## Standalone preview

Run `npm install` and `npm run dev` in the extracted directory, then open `/examples/`. The package uses Three.js 0.187.0 and contains its own geometry, shaders, controls and example page.

## 中文接入说明

网页默认在 Quinn 的蒙皮姿态上取样。记录粒子的出生批次，只有更替时才重采样。每条拖尾沿先前时刻的轨迹细分，尾端渐隐，粒子重生时断开旧轨迹。释放带自动上下扫过模型：未消散的表面保持 NPR 材质并带描边，扫过的区域擦除表面、剥离成粒子后再恢复。在角色上按住并拖动：指针处会打开线框开口露出青色线框，粒子绕指针卷成旋涡，松开后表面合拢。关闭源网格和粒子拖尾，观察粒子离开表面后留下的轮廓。

按三角形面积的累计分布与重心坐标采样网格表面。可见源网格和出生粒子采用同一变形函数，粒子以出生时的变形位置为起点，随年龄扩散并生成短拖尾。网页示例使用程序化变形的环结网格；原 Unity 图支持 SkinnedMeshRenderer。实际角色接入时需要采样蒙皮后的顶点与法线，并统一到粒子系统坐标系。

预览、参数和销毁接口见 [src/index.ts](src/index.ts)。验证要点：关闭源网格仍可从粒子辨认形状；零扩散贴合出生时的表面；寿命和速度不改变粒子数量；关闭拖尾仅移除线段。

## Reproduction and source

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md), substituting each `{{parameter}}` with its current value. [Source mapping](references/source.md) records the original repository, revision and adaptation boundaries. Preserve [LICENSE](LICENSE) when redistributing this implementation.
