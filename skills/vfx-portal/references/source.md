# Source mapping

Original repository: [csdjk/LcL-VisualEffectGraph](https://github.com/csdjk/LcL-VisualEffectGraph)

Verified revision: `5877f1cc643b2c778656754fa509327d0a3d7ddc`

- [Assets/Scenes/PortalEffect/PortalEffect.vfx](https://github.com/csdjk/LcL-VisualEffectGraph/blob/5877f1cc643b2c778656754fa509327d0a3d7ddc/Assets/Scenes/PortalEffect/PortalEffect.vfx)

Rebuild a magic portal with a swirling aperture, a separate luminous ring and independently fading sparks. The source graph exposes Radius, RingColor, PortalColor, PortalTwirlStrength, PortalSpeed, PortalScale and PortalDissolveAmount. This implementation uses analytic polar coordinates and procedural noise rather than importing Unity graph assets. A single retained clock drives both the aperture and sparks; changing speed to zero freezes the current state.

制作带旋涡入口、独立能量环和衰减火花的传送门。入口以极坐标扭曲噪声构成，环和粒子共用半径与时间。网页改编对应原图的半径、颜色、扭曲、速度、溶解等参数，采用程序化纹理实现。速度为零时保持当前画面，溶解为一时隐藏全部能量与火花。

The browser implementation is a Three.js adaptation written for GameDev-AI. It does not execute the Unity Visual Effect Graph runtime. Geometry and visual inputs in this package are generated procedurally; the Unity graphs and sample model assets are linked at their original source.
