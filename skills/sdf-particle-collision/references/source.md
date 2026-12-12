# Source mapping

Original repository: [csdjk/LcL-VisualEffectGraph](https://github.com/csdjk/LcL-VisualEffectGraph)

Verified revision: `5877f1cc643b2c778656754fa509327d0a3d7ddc`

- [Assets/Scenes/SDF/VolumeSDF.vfx](https://github.com/csdjk/LcL-VisualEffectGraph/blob/5877f1cc643b2c778656754fa509327d0a3d7ddc/Assets/Scenes/SDF/VolumeSDF.vfx)
- [Assets/Scenes/SDF/VolumeSDF.cs](https://github.com/csdjk/LcL-VisualEffectGraph/blob/5877f1cc643b2c778656754fa509327d0a3d7ddc/Assets/Scenes/SDF/VolumeSDF.cs)

Simulate a bounded particle rain with a fixed 1/120-second timestep. Signed distance determines penetration, central differences recover the surface normal, position projection removes penetration, and only inward normal velocity is reflected by restitution. Keep a separate plane floor collision. The source VolumeSDF graph uses a sampled volume; this portable preview uses analytic sphere, rounded-box and torus fields in transformed local space. The surface displayed by the renderer must match the field.

以固定 1/120 秒步长模拟有上限的粒子雨。有符号距离确定穿入深度，中心差分求表面法线，沿法线推出粒子，并根据弹性反射朝向表面的速度分量。地面单独处理。原 VolumeSDF 图使用体积数据，网页示例采用球体、圆角方块与圆环的解析距离场，并支持碰撞体移动与旋转。渲染网格必须与距离场一致。

The browser implementation is a Three.js adaptation written for GameDev-AI. It does not execute the Unity Visual Effect Graph runtime. Geometry and visual inputs in this package are generated procedurally; the Unity graphs and sample model assets are linked at their original source.
