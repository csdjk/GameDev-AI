# Source mapping

Original repository: [csdjk/LcL-VisualEffectGraph](https://github.com/csdjk/LcL-VisualEffectGraph)

Verified revision: `5877f1cc643b2c778656754fa509327d0a3d7ddc`

- [Assets/Scenes/MeshToParticle/MeshToParticle.vfx](https://github.com/csdjk/LcL-VisualEffectGraph/blob/5877f1cc643b2c778656754fa509327d0a3d7ddc/Assets/Scenes/MeshToParticle/MeshToParticle.vfx)

Emit particles from triangle surfaces using an area-weighted cumulative distribution and barycentric samples. Use the same deformation function for the visible source and for each particle evaluated at its birth time. Preserve those birth positions, advect the particles by age and fade short line-segment trails. This preview uses a procedural deforming torus-knot mesh; the source Unity graph samples a SkinnedMeshRenderer. A production skinned model must sample its deformed positions/normals and transform them to the particle system space.

按三角形面积的累计分布与重心坐标采样网格表面。可见源网格和出生粒子采用同一变形函数，粒子以出生时的变形位置为起点，随年龄扩散并生成短拖尾。网页示例使用程序化变形的环结网格；原 Unity 图支持 SkinnedMeshRenderer。实际角色接入时需要采样蒙皮后的顶点与法线，并统一到粒子系统坐标系。

The browser implementation is a Three.js adaptation written for GameDev-AI. It does not execute the Unity Visual Effect Graph runtime. Geometry and visual inputs in this package are generated procedurally; the Unity graphs and sample model assets are linked at their original source.
