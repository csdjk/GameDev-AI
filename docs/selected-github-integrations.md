# 四个 GitHub 来源接入记录

日期：2026-12-09

> 历史记录：本文的 6 个条目、数量与验证结果记录首次接入时的状态。本轮内容精简已淘汰 software-rasterizer，并删除其独立实现、媒体和测试入口。当前保留其余 5 个接入条目：旋涡传送门、动态网格粒子化、SDF 粒子碰撞、Shader 变体裁剪和战争迷雾。

## 已接入的条目

首次接入时增加 6 个独立交互条目，独立条目数由 25 增至 31；术语由 78 增至 83。沿用效果馆搜索、标签、热度、参数、复制提示词、Skill 下载、来源说明和封面流程。

| 来源 | 新条目 | 实际行为 |
| --- | --- | --- |
| LcL-VisualEffectGraph | `vfx-portal` / 旋涡传送门 | 极坐标旋涡、能量环、火花；半径、速度、扭曲、溶解、颜色参数 |
| LcL-VisualEffectGraph | `mesh-particles` / 动态网格粒子化 | 动态表面发射、粒子出生位置、扩散、寿命、拖尾；按面积采样表面 |
| LcL-VisualEffectGraph | `sdf-particle-collision` / SDF 粒子碰撞 | 球体、圆角方块、圆环；距离梯度法线、穿透修正、弹性与地面碰撞 |
| LcL-Soft-Render | `software-rasterizer` / 软件光栅化实验 | CPU 裁剪、三角形覆盖、透视插值、深度测试；5 种观察模式、3 个场景 |
| LcL-Tools-Unity | `shader-variant-stripping` / Shader 变体裁剪 | 48 个示例组合的规则决策；Shader / Pass / 关键词排除及关键词豁免；JSON 报告 |
| LcL-URP-Render | `fog-of-war` / 战争迷雾 | 点击/轻触移动、绕墙寻路、视线遮挡、当前可见/探索记忆分离、隐藏敌人 |

本地生产预览：<http://127.0.0.1:4900/GameDev-AI/>。详情路径为 `<base>/<slug>/?lang=zh`。

## 来源版本

全部通过 GitHub 实际读取原始文件，来源固定到提交版本。

- [LcL-VisualEffectGraph](https://github.com/csdjk/LcL-VisualEffectGraph/tree/5877f1cc643b2c778656754fa509327d0a3d7ddc)
  - `Assets/Scenes/PortalEffect/PortalEffect.vfx`
  - `Assets/Scenes/MeshToParticle/MeshToParticle.vfx`
  - `Assets/Scenes/SDF/VolumeSDF.vfx`
  - `Assets/Scenes/SDF/VolumeSDF.cs`
- [LcL-Soft-Render](https://github.com/csdjk/LcL-Soft-Render/tree/5b35e543fc60c8b9f9c15d3a155f70e0d956d541)
  - `Assets/Scripts/CPURasterizer/CPURasterizer.cs`
  - `Assets/Editor/LcLFrameDebugWindow.cs`
- [LcL-Tools-Unity](https://github.com/csdjk/LcL-Tools-Unity/tree/69839705e2c725d2aef19afe3cb5faf42ef05474)
  - `Editor/ShaderCollection/ShaderVariantStripper/ShaderStripper.cs`
  - `Editor/ShaderCollection/ShaderVariantStripper/ShaderStripperAssets.cs`
- [LcL-URP-Render](https://github.com/csdjk/LcL-URP-Render/tree/a325b296f98b330c8daf5f0082b0af0e575039e0)
  - `APP/Assets/Scripts/Render/FogOfWar/FogOfWarManager.cs`
  - `APP/Assets/Scripts/Render/FogOfWar/CPU/FogOfWarMapCPU.cs`
  - `APP/Assets/Scripts/Render/FogOfWar/FogOfWarStalker.cs`

## 网页适配边界

- VFX 是 Three.js 网页适配，不在浏览器中执行 Unity VFX Graph。
- 网格粒子使用程序形变的环结样体，原图的 SkinnedMeshRenderer 绑定保留在来源说明中。
- SDF 使用解析距离场；原始工程使用体积 SDF 数据。
- 软件渲染器的颜色与深度由 CPU 逐像素生成，Three.js 显示最终纹理并提供相机。此版包含核心阶段；原 Unity 的任意 Shader 接口、MSAA 和 Frame Debugger 编辑器窗口保留在原工程。
- Shader 裁剪网页是规则实验。48 个示例组合不是用户工程扫描结果，也不代表实际包体或编译时间收益。下载的 JSON 是可检查的决策报告，真实构建裁剪使用原始 Unity 插件。资源说明记录了原工具的依赖、配置流程和需要处理的可空列表。
- 战争迷雾保留当前可见、已探索与敌人显隐关系。原 URP 工程是私有仓库，源码访问需要权限；网页实现不依赖该私有仓库或其中的项目资产。

## 共享接入

- `website/catalog/data.ts`：每条内容可独立配置 sourceRepo、sourceRevision、sourceNote、interaction；旧条目继续使用原有来源回退。
- `website/catalog/detail.ts`：来源链接指向各自原工程；通用交互文案支持迷雾等新玩法；现有绘制/跳跃交互保持兼容。
- `website/catalog/effect-tags.ts`：新增条目的粒子、距离场、性能、地形等标签。
- `website/content/native-explanations.json`：六个条目的中英文定义、用途、原理、操作方法。
- `website/content/terms.json` 与 `term-explanations.json`：新增光栅化、深度缓冲、透视校正插值、战争迷雾、Shader 变体，关联到具体实验。
- `website/public/effect-covers/skills/`：六组实际页面生成的 WebP / MP4。
- `website/public/media/`：六张兼容现有目录检查的 JPG 海报。
- 每个新目录提供 entry、源码、双语提示词、SKILL、LICENSE、独立示例与 package。下载包只包含允许发布的目录，数值测试放在 scripts 中。

## 性能与生命周期

- VFX 传送门和网格粒子的解析动画由 GPU 执行，避免每帧分配粒子对象。
- SDF 使用固定 1/120 秒模拟步长和有界粒子数量。
- 软件光栅化重用缓冲区，动画计算限制为每秒 30 次，镜头或参数变化即时更新。
- 迷雾更新限制为每秒 20 次，当前可见逻辑与视觉柔化分离。
- Shader 规则实验静态展示，参数变化时更新；释放 InstancedMesh 自有缓冲、材质、几何体、文字纹理、事件和 Blob URL。
- 复用现有 Three.js、延迟模块加载与卡片媒体加载机制。

## 验证

已经执行：

- `npm run build`：TypeScript 与生产构建通过。
- `node tools/check-catalog.mjs`：31 个独立条目、83 个术语及媒体/提示词关系通过。
- `node tools/check-effect-briefs.mjs`：1794 份中英文效果说明通过。
- `npm run test:properties:unit`：19 项 Node 属性测试及 2 项 Python 管线测试通过。
- Shader 规则：4608 个穷举决策，检查集合划分、精确关键词和豁免优先级。
- 迷雾：7485 个断言 / 240 张确定性随机地图，检查遮挡、越界、视线对称、探索记忆及寻路。
- 软件光栅化：600 个确定性随机裁剪/深度案例，以及共边、绕序、遮挡顺序、透视和退化输入回归。
- SDF：15000 个随机碰撞状态、3779 次穿透修正和 6 组各 900 步模拟。
- 实际 Chromium：六个详情和搜索卡片、五个新术语、参数与来源、JSON 下载、移动布局通过。
- VFX 专项：动画有像素变化，暂停差异为零，主要参数影响画面，无 Shader 编译错误。
- 软件光栅化专项：五个视图、分辨率重分配、近平面、透视和深度切换、暂停、镜头及移动端通过。
- 迷雾专项：桌面点击、390px 触摸、绕墙、暂停、环绕模式、重置和隐藏实体通过。
- 六组封面与短片从 public 资源配置的实际生产页面捕获通过，避免混入本地资产配置。
- 六份最终 ZIP 实际解包，包内文件、相对引用与依赖完整，六份独立构建全部通过；声明了 npm test 的三个包也从解包目录运行通过。
- 生产预览中的六个路由、六份 ZIP、六张 WebP 和六段 MP4 均返回有效内容。
- `node tools/check-effect-briefs.mjs --archives` 通过：1794 份说明与 32 份可直接复制的 ZIP 提示词一致。

可复用入口：

```powershell
node skills/shader-variant-stripping/scripts/check-model.mjs
node skills/fog-of-war/scripts/test-visibility.mjs
node skills/sdf-particle-collision/scripts/test-physics.mjs
python tests/integrations/selected_browser.py http://127.0.0.1:4900/GameDev-AI/
```

详细运行输出与截图位于项目 `Temp/selected-integrations/`。
