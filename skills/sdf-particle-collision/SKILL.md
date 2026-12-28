---
name: sdf-particle-collision
description: Drag a collider into a stream of particles. Each impact flashes amber and each landing sends a ripple across the floor.
---

# SDF Particle Collision

Simulate a bounded particle rain with a fixed 1/120-second timestep. Signed distance determines penetration, central differences recover the surface normal, position projection removes penetration, and only inward normal velocity is reflected by restitution. Keep a separate plane floor collision. The source VolumeSDF graph uses a sampled volume; this portable preview uses analytic sphere, rounded-box and torus fields in transformed local space. The surface displayed by the renderer must match the field.

Step at 120 Hz. Map horizontal dragging to position and vertical dragging to yaw. Store contact points in local coordinates so their waves stay on the moving object. Orient each streak along the projected velocity. Drag the torus sideways and drag vertically to change its yaw. Switch to the rounded box and turn collision off to see particles pass through it.

## Integrate

1. Inspect the host renderer, scene, time source, camera and resource ownership.
2. Import `createDemo` from [src/index.ts](src/index.ts). Pass `{ THREE, scene, camera, renderer, canvas, orbit, lang }`; the host retains its render loop and renderer.
3. Call `set(values)` with values from [entry.json](entry.json). Partial updates retain the remaining settings. Advance `update(elapsedSeconds, deltaSeconds)` from the host loop; pass zero delta while paused.
4. Use the returned `homeOffset` for an initial orbit view and `groundY` when attaching a studio floor. Call `dispose()` exactly once when removing the preview.
5. With collisions on, particles do not remain inside the collider. Disabling collisions lets them pass through. Zero restitution removes inward normal velocity. Pausing the page pauses simulation.

## Standalone preview

Run `npm install` and `npm run dev` in the extracted directory, then open `/examples/`. The package uses Three.js 0.187.0 and contains its own geometry, shaders, controls and example page.

## Verify collision properties

Use Node.js 22.18 or newer, then run `npm test` from the extracted package directory. The bundled [scripts/test-physics.mjs](scripts/test-physics.mjs) exercises randomized collision projection, non-increasing collision energy, extreme gravity and restitution, deterministic stepping and pause behavior. The same check can be run directly with `node scripts/test-physics.mjs`.

在解压目录使用 Node.js 22.18 或更新版本运行 `npm test`，即可验证穿透修正、碰撞能量、极端参数、确定性与暂停行为。测试脚本随下载包提供。

## 中文接入说明

使用每秒 120 步的固定时间步长。拖动时沿水平方向平移，垂直方向调整偏航角。将物体上的撞点存到局部空间，让波纹随物体运动。用粒子速度在屏幕上的投影决定光迹方向。左右拖动圆环，向上或向下拖动改变朝向。切换为圆角方块，关闭碰撞，对照光点穿过方块的路径。

以固定 1/120 秒步长模拟有上限的粒子雨。有符号距离确定穿入深度，中心差分求表面法线，沿法线推出粒子，并根据弹性反射朝向表面的速度分量。地面单独处理。原 VolumeSDF 图使用体积数据，网页示例采用球体、圆角方块与圆环的解析距离场，并支持碰撞体移动与旋转。渲染网格必须与距离场一致。

预览、参数和销毁接口见 [src/index.ts](src/index.ts)。验证要点：碰撞开启时粒子不滞留于碰撞体内部；关闭后穿过模型；弹性为零不会向内继续运动；页面暂停时模拟停止。

## Reproduction and source

Use the [English prompt](prompts/en.md) or [中文提示词](prompts/zh.md), substituting each `{{parameter}}` with its current value. [Source mapping](references/source.md) records the original repository, revision and adaptation boundaries. Preserve [LICENSE](LICENSE) when redistributing this implementation.
