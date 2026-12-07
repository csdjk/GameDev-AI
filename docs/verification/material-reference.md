# 材质迁移对照

2026-12-07。Unity 2021.3.11f1 使用源工程快照 `ee6f5960` 的原始 Shader，Three.js 0.187.0 使用发布包的材质工厂。为隔离着色差异，本次从 Web 导出网格的顶点、三角形、法线、UV，以及实际程序生成的噪声和陶土 MatCap 的 RGBA 字节。Unity 和 Web 共用这些输入。公开试玩页有各自的美术模型与灯光。

![同网格、同纹理的 Unity 与 Three.js 对照图](material-reference.jpg)

## 首批三项的实测结果

| 测试 | Unity 原作 | Three.js 实现 | 观察 |
| --- | --- | --- | --- |
| 溶解，阈值 0 | 147,456 个可见像素 | 147,456 | 覆盖整张 384 × 384 测试面。 |
| 溶解，阈值 0.5、边宽 0.1 | 90,912 个可见像素；25,192 个边带像素 | 90,929；25,212 | 可见遮罩交并比 99.968%，边带交并比 99.818%。边宽改为 0 后，两端各自的覆盖计数保持一致。 |
| 溶解，阈值 1 | 949 个可见像素 | 0 | 原作 `clip(mask - threshold)` 在数据等于阈值时保留片元。Web 增加完全消失的终点，方便游戏移除对象。 |
| 边缘光，指数 1 → 5 | 发亮区域 94,580 → 40,968 像素 | 94,664 → 41,088 | 收紧方向一致，线性 RGB 平均绝对误差分别为 0.27 和 0.22，单位为 8 位色阶。两端均使逐像素强度同时进入 RGB 和源 alpha，再做加法叠加。 |
| MatCap，陶土、白色染色 | 球心 RGB 为 (160, 49, 24) | 球心 (159, 49, 24) | 球面平均绝对误差为 13.17 色阶。高光位置和侧面亮度有可见差异。 |
| MatCap，绿色染色 | 球心 RGB 为 (34, 49, 5) | 球心 (34, 49, 5) | 球面平均绝对误差为 5.17 色阶。 |

**溶解。** 遮罩与边带用源文件的裁剪规则交叉验证。试玩版基础颜色随法线照明，边带也加了一层亮度变化，图中保留了这些设计差别。[原作 DissolveEdgeColor](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/OtherShader/Dissolve/Shader/DissolveEdgeColor.shader>)

**边缘光。** 对比采用白色叠加层与黑色背景，指数分别取 1 和 5，便于测量单独的视角响应。正式页面把同一层叠在无人机外壳上。[原作 Fresnel1](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/OtherShader/Fresnel/Fresnel1.shader>)

**MatCap。** 原作在顶点阶段归一化四维逆转置矩阵的乘法结果，再取 XY；Web 在片元阶段归一化三维观察空间法线。为验证原因，在同一测试夹具上单独复现四维归一化与逐顶点 UV 插值，陶土白染色的平均误差由 13.17 降至 0.047 色阶。正式 Skill 使用常见的三维法线约定，因而相机距离不会经由四维归一化影响采样范围。[原作 SimpleMatcap](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/Matcap/SimpleMatcap.shader>)

## 如何解释和复测这些数值

- 几何使用宽高 2 的平面和半径 0.95 的球，球分段 96 × 64。相机距原点 3，正交半高 1.25，目标 480 × 480。导入 Unity 时翻转 Z 轴及三角形绕序。
- Unity 用 D3D11 线性 RenderTexture，Web 用 Chromium WebGL 2 和线性输出。在两端关闭抗锯齿、HDR 和色调映射，使用黑色背景。噪声、MatCap 都按 256 × 256 线性 RGBA 数据上传。
- 先在线性 8 位原始截图测量，再把图片转换到 sRGB 以便阅读。可见掩码定义为最大通道值大于 2。橙色边带定义为可见掩码内 R 大于 1.5 × G 的像素。平均 RGB 绝对误差按两幅图可见区域的并集统计。
- Unity 与 Web 各渲染八帧，包含溶解四组、边缘光两组、MatCap 两组。表中数字描述这一套固定输入，网站首页封面使用实际试玩场景。

## 第二批三项的对照范围

这三项已验证 Web 生产构建、着色器编译、参数切换和截图变化。当前证据表以第一批三项为跨引擎实测范围。

| 样例 | 来源与重建方式 |
| --- | --- |
| 流向贴图 | 原作调用 `FlowMapNode`，Web 重建 RG 方向解码、半周期双采样和三角权重融合。方向图、泡沫图案和速度标度针对网页重新制作。[原 Shader](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/OtherShader/FlowMap/FlowMap.shader>) |
| 三向投影 | 保留世界空间三个投影及归一化法线权重，Web 为各轴加入镜向处理，使用自制矿石和可平铺纹理。[原 Shader](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/TriplanarMapping/TriplanarMapping.shader>) |
| 薄膜干涉 | 此 Unity 文件启用了色带路径，并保留波长反射计算示例。Web 提供独立的美术色带以及无吸收空气–薄膜–空气层的三波长近似，计算两种偏振的平均反射。球面以不透明摄影棚样片展示。[源文件中的两条路径](<https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/Assets/Scenes/FilmInterference/2.ThinFilm/SimpleFilmInterference.shader>) |
