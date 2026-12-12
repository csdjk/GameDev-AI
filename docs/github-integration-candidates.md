# GameDev-AI 自有 GitHub 项目集成候选

调研日期为 2026-12-09。GitHub 账号通过连接确认是 `csdjk`，本地项目 origin 为 `https://github.com/csdjk/GameDev-AI.git`。本次列出 91 个 owner 仓库，其中 78 个被 GitHub 标记为非 fork，包含 47 个公开仓库、31 个私有仓库。其余 13 个仓库的 fork 标记和 parent 已单独核对。

围绕游戏工具、材质、特效、图形学和工作流，读取了 38 个非 fork 候选及相关发布仓库的目录、文档或代表代码。候选的运行兼容性尚待实际宿主或浏览器验证。下文给出的接入形态和工作量是基于源码结构的评估。

## 当前内容的排重结论

| 来源或能力 | 处理 |
| --- | --- |
| LearnUnityShader、LearnURP | 已接入，按用户要求跳过。 |
| LcL-Tools-Unity | 当前 `unity-index.json` 已含 12 个该仓库来源程序，涉及 10 个 Shader 和 2 个 Compute。已有 ShaderGUI、Billboard、纹理绘制、颜色空间、SDF/Outline 等内容。候选只取新增的编辑器与生成工作流。 |
| 常规材质与图形算法 | 当前已有 RayMarching、Lightning、SDF/JFA、Cellular、基础 Rasterize、Bézier 曲面、阴影、草地、布料与骨骼等。新来源需要有具体能力增量。 |
| LearnHoudini 与 LcLLib-for-Houdini | 两边有 9 个相同 SHA 的 HDA。采用 LcLLib 为主来源，LearnHoudini 中相同资产合并。 |
| BezierCurvePathCreater 与 bezierPathCreater.github.io | 前者是源项目，后者是网页发布。合为同一项。 |
| Blender 与 Max 工具 | 两个仓库的 FBX 交换共同组成一项工作流。模型检查可另立条目。 |
| 两个仓库中的 Snapdragon Profiler 图表 | Unity/Python 仓库都有相关脚本。合为一个工具，优先使用 Plotly 版的网页图表结构。 |
| CocosShader2D.github.io | 作为公开演示站。已经找到私有 LcL-CocosCreatorPlugins 中对应的 Cocos 3.x 工程，展示与源码属于同一组内容。 |
| LcLStarRail.github.io、LcLGenshinImpact、LcL-Web 的演示资源 | 发布产物与组合入口按对应源项目归并。 |

当前工程的排重依据来自 `website/public/unity-index.json`、`website/urp/source-index.json`、`skills/*/entry.json`、`website/content/terms.json` 和 `community/cases`。自家仓库的来源引用覆盖 GameDev-AI、LearnUnityShader、LearnURP 和部分 LcL-Tools-Unity。当前有 24 个原生 entry，加独立水墨演示，以及 2 个本仓社区工具案例。

## 优先候选

工时口径采用单项首版的粗估，包含整理、接入、说明、封面和基础验证。低约 0.5–2 人日，中约 2–5 人日，高约 5–15 人日以上。一个仓库包含多个独立功能时，完整整理需要累计工作量。原生工具的介绍页和实际功能的浏览器移植分别估算。

| 候选 | 已有能力及对本站的增量 | 适合的首版形态 | 工作量 | 来源 |
| --- | --- | --- | --- | --- |
| **UI Motion Collection** | 36 款黑白加载、54 款无尽加载，以及仪表加载、玻璃控件、高光按钮。已有 loading-motion Skill 和挂载/销毁接口。补充游戏 UI 动效与可复制组件。 | 选有代表性的动效做独立预览卡，接入调色、速度和尺寸控制，附网页代码与 Skill。 | 中。现成网页嵌入较低，统一参数和逐项拆卡约 2–5 人日。 | [README](https://github.com/csdjk/ui-motion-collection/blob/main/README.md) · [动效目录](https://github.com/csdjk/ui-motion-collection/blob/main/skills/loading-motion/references/catalog.md) |
| **贝塞尔路径编辑器** | 二阶/三阶曲线、拖动控制点、近似匀速运动与路径 JSON 导出。本站已有曲面演示，这里新增可生产路径数据的工具。 | 拖点编辑、速度预览、导出 JSON，供相机轨迹、弹道和敌人巡逻使用。 | 中。原工程 Cocos 2.2.2，可提取采样和编辑数据逻辑，统一坐标约定。 | [源仓库说明](https://github.com/csdjk/BezierCurvePathCreater/blob/master/README.md) · [数据实现](https://github.com/csdjk/BezierCurvePathCreater/blob/master/assets/scripts/BezierData.js) |
| **贴图通道与亮度工作台** | Python 仓库有通道查看、阈值高亮、区域处理和保存。Substance 包有 RGBA_Merge。新增上传用户贴图、处理并下载的能力。 | 上传 PNG，通道拆分/合并、亮度超标区域显示，结果下载。首版明确支持格式和颜色空间。 | 中。通道搬运脚本当前依赖 UE 资产选择，需要提取图像操作。 | [贴图检查](https://github.com/csdjk/LcL-Tools-Python/blob/main/TextureBrightnessTool/modules/TextureChecker.py) · [通道搬运](https://github.com/csdjk/LcL-Tools-Python/blob/main/MoveTextureChannel/main.py) |
| **彩色噪声素材生成器** | 有 Voronoi、Cellular、Pixel、Mixed 四种模式，尺寸、种子、配色和 PNG 输出。增量是可导出素材的生产流程。 | 实时参数、随机种子、无须安装的 PNG 下载，关联已有噪声术语。 | 中。将 NumPy/SciPy/Pillow 的实现迁至 JS、Worker 或 GPU。 | [生成器](https://github.com/csdjk/LcL-Tools-Python/blob/main/Noise/colorful_noise_texture_generator.py) |
| **LcL ImageViewer** | RGBA、像素读数、DDS Mip、HDR 与动画逐帧。已核对 v0.8.0 Windows 安装包和便携版。 | 游戏贴图查看工具页，展示真实格式与操作，提供版本下载入口。网页贴图检查可作为单独的后续能力。 | 工具页低。完整浏览器解码移植高，涉及 Rust 解码器及多格式。 | [功能说明](https://github.com/csdjk/LcL_ImageViewer/blob/main/README.md) · [已核对发布](https://github.com/csdjk/LcL_ImageViewer/releases/tag/v0.8.0) |
| **Shader 变体收集与剔除** | Unity 工具中已有收集窗口、配置、构建期剔除和日志，补充项目优化工具。 | Unity 插件条目，提供最小示例、使用步骤及剔除前后对照。 | 低至中。操作由 Unity 宿主完成。 | [工具说明](https://github.com/csdjk/LcL-Tools-Unity/blob/main/README.md) · [构建接口实现](https://github.com/csdjk/LcL-Tools-Unity/blob/main/Editor/ShaderCollection/ShaderVariantStripper/ShaderStripper.cs) |
| **Spine 序列帧烘焙** | 多动画/皮肤采样、联合包围盒、图集边距、Alpha 模式、AnimationClip、视频导出。 | 原生工具页与图集播放器，演示 Spine → 图集 → 游戏播放的流程。 | 中。烘焙依赖 Unity/Spine Runtime，视频导出使用 FFmpeg。 | [参数类型](https://github.com/csdjk/LcL-Tools-Unity/blob/main/Editor/SpineSheetBaker/SpineSheetBakerTypes.cs) · [烘焙 API](https://github.com/csdjk/LcL-Tools-Unity/blob/main/Editor/SpineSheetBaker/SpineSheetBakerApi.cs) |
| **传送门、模型粒子化与拖尾** | VFX Graph 已有 PortalEffect、MeshToParticle。传送门有半径、环颜色、漩涡与溶解参数，模型粒子化绑定蒙皮网格。当前目录有明确表现增量。 | 先做传送门独立演示，再做模型粒子化/拖尾；原 Unity 图可提供原生案例入口。 | 单项中至高。网页需改写 GPU 粒子、蒙皮采样和图运行逻辑。 | [传送门图](https://github.com/csdjk/LcL-VisualEffectGraph/blob/master/Assets/Scenes/PortalEffect/PortalEffect.vfx) · [模型粒子图](https://github.com/csdjk/LcL-VisualEffectGraph/blob/master/Assets/Scenes/MeshToParticle/MeshToParticle.vfx) |
| **软件光栅化实验室** | 软渲染器覆盖裁剪、插值、剔除、深度、混合、MSAA 和帧调试。可扩展当前单个 Rasterize 演示。 | 逐阶段查看三角形裁剪、重心坐标、透视校正、深度缓冲和采样覆盖，接入术语图鉴。 | 中至高，视首版阶段数而定。C# 算法需要移植为 TS/Canvas。 | [能力清单](https://github.com/csdjk/LcL-Soft-Render/blob/main/README.md) · [光栅化代码](https://github.com/csdjk/LcL-Soft-Render/blob/main/Assets/Scripts/CPURasterizer/CPURasterizer.cs) |
| **RenderDoc 纹理导出与统计** | 导出选中 Action 的纹理、Cube 六面、3D 纹理切片，统计面数与纹理信息。 | RenderDoc 扩展条目，提供安装和录制演示；与贴图查看工具关联。 | 低。实际截帧读取由本地 RenderDoc 执行。 | [README](https://github.com/csdjk/LcL-RenderdocTextureExporter/blob/main/README.md) · [导出实现](https://github.com/csdjk/LcL-RenderdocTextureExporter/blob/main/texture_exporter.py) |
| **Snapdragon Profiler CSV 分析** | 读取 CSV 指标、标识高值、按频率将 Clocks 转成毫秒。Plotly 版已经生成 HTML 图表。 | 浏览器上传 CSV，查看 DrawCall 指标与峰值，保留原始单位和频率输入。 | 中。改造文件入口、解析与图表容器。 | [Plotly 版](https://github.com/csdjk/LcL-Tools-Python/blob/main/SnapdragonProfilerTools/SnapdragonProfilerTools_Plotly.py) |
| **Substance 材质生成节点** | 一个 SBS 包中有 12 个图，含 RGBA_Merge、PixelNoiseCreator、ScaleCreator 系列、CrackCreator、SilkCreator1。鳞片、裂痕和织物有制作工具价值。 | 独立节点说明、样例输出和下载，后续选择鳞片/裂痕做网页参数化生成。 | 原生节点整理中，网页重写高。整包有本机绝对路径资源，需抽取独立节点并补齐样例依赖。 | [实际 SBS](https://github.com/csdjk/LcL-SubstanceDesigner/blob/main/LcL-Tools.sbs) |
| **Blender 模型检查与 Max 交换** | 网格相交、扭曲面检查，FBX 双向交换，顶点色/索引显示。 | 两项工具入口，分别介绍模型检查和 DCC 交换流程。 | 低至中。宿主内运行，网站提供案例、安装与结果说明。 | [模型检查](https://github.com/csdjk/LcL-BlenderPlugins/blob/main/LcL_Tools/model_inspector/operators.py) · [Max 配套](https://github.com/csdjk/LcL-MaxPlugins/blob/main/LcL_Tools/README.md) |
| **Houdini 程序化资产库** | HDA 文档与资产包含 FFT 海浪法线序列、噪声、不重叠撒点、岩石、地形等。增量在制作与导出。 | HDA 工具卡，网页播放导出的模型/贴图/视频，关联生成参数与引擎用途。 | 中。HDA 内部二进制逻辑和兼容性需要 Houdini 验证。 | [库说明](https://github.com/csdjk/LcLLib-for-Houdini/blob/main/README.md) · [HDA 文件](https://github.com/csdjk/LcLLib-for-Houdini/tree/main/otls) |

UI 动效库中的来源说明与随附字体许可应随组件保留。[现有 Credits](https://github.com/csdjk/ui-motion-collection/blob/main/CREDITS.md)

## 私有仓库中有明确价值的候选

| 候选 | 已核对内容 | 适合的接入方向与边界 |
| --- | --- | --- |
| **LcL_Video2Sprites / SpriteLift AI** | README 与依赖确认 OpenCV/rembg/ONNX Runtime/Flask。视频抽帧、去背景、边缘清理、统一画布，导出 PNG 序列、图集、WebP、ZIP 和 manifest。 | 很符合 AI 与游戏资产生产的结合。先整理本地工具入口和输入/输出演示。在线计算版需要独立处理服务与任务管理，当前静态站可承载介绍和结果播放器。仓库目前为私有，公开获取方式待定。 |
| **LcL-CocosCreatorPlugins** | 对应 Cocos 3.8.0 的 2D Shader、后处理和室内映射等源工程，README 带商城商品说明。 | 优先使用现成公开演示子页与商城获取入口，给已有同类效果增加 Cocos 使用方案。付费源码的公开分发范围待定。 |
| **LcL-URP-Render** | FogOfWar 模块有 viewer、stalker、CPU/GPU Map，另有草地、体积光等项目组件。 | 战争迷雾可提炼为角色移动、障碍遮挡、探索记忆的互动案例。需要分离项目依赖并用自有最小场景验证。属于中高工作量。 |
| **LcL-Built-In-Render** | 草地绘制、实例化、Lightmap、全局雾、平面反射等组件。 | 现有渲染演示重复较多。草地绘制与烘焙流程可作为后续工作流候选，先完成项目耦合检查。 |

[视频工具说明](https://github.com/csdjk/LcL_Video2Sprites/blob/main/README.zh-CN.md) · [视频依赖](https://github.com/csdjk/LcL_Video2Sprites/blob/main/requirements.txt) · [Cocos 工程说明](https://github.com/csdjk/LcL-CocosCreatorPlugins/blob/main/CocosShader2D/README.md) · [后处理演示](https://csdjk.github.io/CocosShader2D.github.io/postProcess/) · [战争迷雾管理器](https://github.com/csdjk/LcL-URP-Render/blob/main/APP/Assets/Scripts/Render/FogOfWar/FogOfWarManager.cs)

## 可作为第二批或现有条目补充

| 来源 | 有价值的部分 | 本轮判断 |
| --- | --- | --- |
| ThreeJS-Shader | 尖刃光环、动态图案、2D 分层海浪 | 19 个 GLSL 练习中，基础噪声与光线步进已有覆盖。优先选择具体画面增量，复用本站帧时间和参数面板。旧运行器每帧固定增加时间，需要适配。 |
| CascadeShadowMap8 | 8 级联阴影与分区可视化 | 包内 URP 14.0.11 修改将最大级联提升为 8。可以扩展阴影专题，讲分区、接缝和纹素密度。网页实现中高工作量。 |
| LcL-miHoYo-StarRail-Render | 材质分区 LUT、脸部阴影控制、随距离/FOV 修正描边 | 选择已有 Toon/Face SDF 之外的专项技术。原说明标注模型贴图来自 miHoYo、用于学习，社区通用演示使用自己的测试模型。 |
| LearnUnity | FSM、对象池、事件、技能选区、背包 | 适合拓展玩法系统和编程实验。已阅读实际 FSM、对象池与扇形选区；行为树的 NodeSelect 整段被注释，需要先整理实现状态。 |
| A-Star-Search | 四邻域网格寻路、曼哈顿启发式 | 有教学价值，代码需要修复。findMinWeight 把对象列表按二维数组遍历，且含未定义 index；无路径返回 null 后仍访问 parent。先修复和验证算法，再做开放/关闭集可视化。 |
| LcL-Tools-Unity 的 Profiler/DebugTools | 真机性能读数、开关/按钮/场景跳转 | 可做游戏性能与调试工具页。Profiler 示例同时设置目标帧率，整理组件时应把配置行为显式化。 |
| LcL-Tools-Unity 的 Cubemap/LUT | EXR 六面合并、LUT 图生成 | 可放进贴图工作台。32 档 LUT 的旧整数步长使末级为 248，移植时需修正端点。 |
| LcL-Unreal-Plugin-Python | UE5.4 粒子/网格/贴图检查 | 先整理 UE 工具条目，说明输入和实际资源改写行为，移除项目路径耦合。 |
| lcl.photoshop.plugin | 当前/全部图层及可见合并结果导出 PNG/JPG/TGA | 原生切图工具可用，需补安装说明和演示。依赖 CEP/ExtendScript。 |
| LcL-ApkResourceAssistant | APK/Split APK、引擎识别、资源与包体分析 | 适合移动开发工具页。已读源码说明，当前缺少 GitHub latest Release，首版以源码入口与操作说明承接。 |
| CocosCreatorShader | 四个 2.4.2 的 effect，轮廓抖动等 | 作为对应效果的 Cocos 版本。升级至当前 Cocos 3.x 需要语法与接口适配。 |
| LearnUnityShaderGraph | 2018.4.2 的九个图 | 对照已有效果补节点搭建版本。优先级较低。 |
| LcL-RenderPipeline | 自定义 SRP、光照/GI/BRDF、级联阴影混合 | 可作为完整学习工程或渲染管线专题。常规 Shader 合并到已有条目。 |
| LearnUnrealShader | UE5.3.2 冰、动作线、室内映射等材质 | 原生 UE 版本有价值。实际内容主要为 .uasset，需要编辑器展开节点后决定网页移植。 |
| OpenGL_demo | 基础纹理、变换、摄像机、光照 | 与当前基础图鉴重叠较多，适合源码参考补充。 |

[ThreeJS 示例](https://github.com/csdjk/ThreeJS-Shader/tree/master/Shader) · [级联阴影实现](https://github.com/csdjk/CascadeShadowMap8/blob/main/Packages/com.unity.render-pipelines.universal%4014.0.11/Runtime/Passes/MainLightShadowCasterPass.cs) · [角色渲染说明](https://github.com/csdjk/LcL-miHoYo-StarRail-Render/blob/main/README.md) · [LearnUnity](https://github.com/csdjk/LearnUnity/tree/master/Assets/Scenes) · [A* 实现](https://github.com/csdjk/A-Star-Search/blob/master/assets/scripts/AstarSearch.js)

[Profiler](https://github.com/csdjk/LcL-Tools-Unity/blob/main/Utils/LcLProfiler.cs) · [LUT 生成](https://github.com/csdjk/LcL-Tools-Unity/blob/main/Python/LutCreator.py) · [UE 检查脚本](https://github.com/csdjk/LcL-Unreal-Plugin-Python/tree/main/Content/Python/Other/check_assets) · [Photoshop 导出](https://github.com/csdjk/lcl.photoshop.plugin/blob/main/com.lcl.exporter/jsx/main.jsx) · [APK 工具](https://github.com/csdjk/LcL-ApkResourceAssistant/blob/main/README.md)

[旧 Cocos Shader](https://github.com/csdjk/CocosCreatorShader/blob/master/README.md) · [Shader Graph](https://github.com/csdjk/LearnUnityShaderGraph/tree/master/Assets/ShaderGraph) · [自定义 SRP](https://github.com/csdjk/LcL-RenderPipeline/tree/main/Assets/LcLRP/Runtime) · [UE 材质](https://github.com/csdjk/LearnUnrealShader/blob/main/README.md) · [OpenGL 示例](https://github.com/csdjk/OpenGL_demo/tree/master/src)

## 与当前项目的对接方式

### 网页演示与工具

原生入口已有 `skills/<slug>/entry.json` 和 `skills/<slug>/src/index.ts`。参数可用 range/color/toggle/select，宿主提供 Three.js scene、camera、renderer、container，实例支持 set/update/dispose。参数化 Shader 可复用现有宿主。纯 HTML/CSS 和 Canvas 工具可以复用元数据与生命周期，预览容器需要增加适合它们的展示模式，当前 detail 流程会创建 WebGL 渲染器。上传与导出型工具需要自己的操作面板及清晰的输入/输出。

已核对的功能增量包括用户贴图上传与结果下载、贝塞尔路径 JSON 导出、序列帧素材生产和可复制 UI 动效库。当前 SDF 的 generateSample 使用固定 exampleMask，现有贝塞尔案例为曲面控制点与细分，新增制作工具具备明确用途。

中英文提示词放入 `prompts/en.md` 与 `prompts/zh.md`。具有 SKILL.md 的条目可用现有构建逻辑产生独立 ZIP。每个候选的提示词应描述可复现的输入、操作和输出。

### 宿主插件与工作流

`community/cases/<slug>/case.json` 已支持 tool、plugin、workflow，以及 source、demo、usage、engines 和 tags。ImageViewer、RenderDoc、Shader 变体、Spine、Blender/Max、Houdini 可以沿此入口形成工具卡。公开页面放实际使用步骤与演示，来源链接指向对应仓库、模块或发布版本。

效果馆的 Collection 当前只有 skills/unity/urp，社区案例出现在独立的 community 页面。首批可复用现成页面；若要求所有工具进入效果馆同一个筛选器，需要扩展内容集合与卡片行为。

### 来源记录与去重

当前 `website/catalog/data.ts` 的 `sourceRepo` 固定为 LearnUnityShader，`detail.ts` 将 entry 的 sourcePaths 拼接到这个固定仓库。接入新的原生来源时，应支持每项独立的仓库、revision 和路径，否则会生成错误的参考链接。社区案例现有 source 字段已经能使用完整链接。

后续按“实际功能、输入/输出、引擎版本、来源”记录关联。一个算法有多个引擎版本时，可以在同一条目提供版本入口。新的制作工作流则有独立条目的价值，例如把已有 SDF 演示扩展成能上传遮罩并下载结果的工具。

依据为当前工作区中的 [数据结构](../website/catalog/data.ts)、[详情入口](../website/catalog/detail.ts)、[社区页面](../website/community/main.ts)、[社区校验](../tools/check-community.mjs) 和 [构建脚本](../vite.config.js)。

## 建议的首批交付顺序

| 顺序 | 可验收结果 |
| --- | --- |
| 1 | 给原生条目补独立来源记录，同时准备工具卡的来源、演示和使用字段。 |
| 2 | 接入一组代表性 UI 动效与贝塞尔路径编辑器。用户能直接交互、复制示例或导出路径。 |
| 3 | 建立贴图工作台的首版，完成通道操作与 PNG 导出，再补亮度检查、噪声生成。 |
| 4 | 上架 ImageViewer、RenderDoc、Shader 变体与 Spine 烘焙等工具介绍和可获取入口。 |
| 5 | 新增可调传送门，再推进蒙皮模型粒子化。分别验证帧率、粒子上限和重置状态。 |
| 6 | 扩充软渲染逐阶段实验，与图鉴中的裁剪、深度、插值、抗锯齿词条关联。 |

选择依据是当前内容的新增价值、来源完整程度、现有网站框架的复用程度和首版可交付性。原生宿主工具、私有仓库内容的公开获取方式、二进制 HDA/uasset 的兼容性均需要在具体集成时落实。

## 核对深度

本轮已核对仓库所有权列表和 fork 元数据，主要候选包含 README、目录树与代表源文件。发布包和网页构建目录按实际内容判断，未把 .wasm/.data 当作可直接编辑的 Shader 源码。LcL-SubstanceDesigner 的图名从实际 XML 中提取，Houdini 的重复项通过 blob SHA 比对。

当前候选尚未逐一运行，所以“可接入”表示已有足够的源码或资源依据及明确适配路线。平台兼容、画面一致、性能与最终分发包还需随具体条目验证。

## 全部 owner 仓库的初筛记录

未进入重点清单的条目保留在这里。表中“后续筛选”表示本轮只核对元数据与定位，后续需要另读具体模块。GitHub 的非 fork 标记描述仓库关系，模块作者信息仍以各仓库自身说明为准。

| 仓库 | 可见性 | 本轮处理 | 来源 |
| --- | --- | --- | --- |
| A-Star-Search | 公开 | 修复算法旧代码后做可视化 | [仓库](https://github.com/csdjk/A-Star-Search) |
| adamalston | 公开 | Fork，原来源 adamalston/adamalston | [仓库](https://github.com/csdjk/adamalston) |
| AnJianJingLing | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/AnJianJingLing) |
| Awesome-Algorithm-Practice | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/Awesome-Algorithm-Practice) |
| BezierCurvePathCreater | 公开 | 优先，路径制作工具 | [仓库](https://github.com/csdjk/BezierCurvePathCreater) |
| bezierPathCreater.github.io | 公开 | 与贝塞尔源项目归并 | [仓库](https://github.com/csdjk/bezierPathCreater.github.io) |
| Blog | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/Blog) |
| Blog.github.io | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/Blog.github.io) |
| CascadeShadowMap8 | 公开 | 第二批，级联阴影专题 | [仓库](https://github.com/csdjk/CascadeShadowMap8) |
| claude-code | 公开 | Fork，原来源 ultraworkers/claw-code | [仓库](https://github.com/csdjk/claude-code) |
| CocosCreatorShader | 公开 | 旧 Cocos 版本，补充同类条目 | [仓库](https://github.com/csdjk/CocosCreatorShader) |
| CocosShader2D.github.io | 公开 | Cocos 3.x 公开构建，与源码项目归并 | [仓库](https://github.com/csdjk/CocosShader2D.github.io) |
| codex-switcher | 公开 | Fork，原来源 Lampese/codex-switcher | [仓库](https://github.com/csdjk/codex-switcher) |
| csdjk | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/csdjk) |
| csdjk.github.io | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/csdjk.github.io) |
| D3D11-Wrapper | 公开 | Fork，原来源 VestLee/D3D11-Wrapper | [仓库](https://github.com/csdjk/D3D11-Wrapper) |
| Download-macOS | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/Download-macOS) |
| GameDev-AI | 公开 | 当前目标项目 | [仓库](https://github.com/csdjk/GameDev-AI) |
| huile8 | 公开 | Fork，原来源 mqycn/huile8 | [仓库](https://github.com/csdjk/huile8) |
| InkArrows | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/InkArrows) |
| LcL-ApkResourceAssistant | 公开 | 第二批，移动游戏资源工具 | [仓库](https://github.com/csdjk/LcL-ApkResourceAssistant) |
| LcL-BlenderPlugins | 公开 | 优先，模型检查与交换 | [仓库](https://github.com/csdjk/LcL-BlenderPlugins) |
| LcL-Built-In-Render | 私有 | 私有，后续项目工作流候选 | [仓库](https://github.com/csdjk/LcL-Built-In-Render) |
| LcL-CocosCreatorPlugins | 私有 | 私有商品源工程，先接公开演示/获取入口 | [仓库](https://github.com/csdjk/LcL-CocosCreatorPlugins) |
| LcL-Data | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-Data) |
| LcL-EatAnything | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-EatAnything) |
| LcL-Games | 私有 | 已看目录，整项目依赖较多，后续按独立模块筛 | [仓库](https://github.com/csdjk/LcL-Games) |
| LcL-MaxPlugins | 公开 | 与 Blender 交换工作流配套 | [仓库](https://github.com/csdjk/LcL-MaxPlugins) |
| LcL-miHoYo-StarRail-Render | 公开 | 第二批，角色材质分区等技术 | [仓库](https://github.com/csdjk/LcL-miHoYo-StarRail-Render) |
| lcl-obsidian-html-local-img-plugin | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/lcl-obsidian-html-local-img-plugin) |
| LcL-RagdollArchers | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-RagdollArchers) |
| LcL-RenderdocTextureExporter | 公开 | 优先，原生抓帧工具 | [仓库](https://github.com/csdjk/LcL-RenderdocTextureExporter) |
| LcL-RenderPipeline | 公开 | 渲染管线专题/原工程 | [仓库](https://github.com/csdjk/LcL-RenderPipeline) |
| LcL-RotateBlocks | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-RotateBlocks) |
| LcL-ScrewOutBoltsAndNuts | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-ScrewOutBoltsAndNuts) |
| LcL-SideStamp | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-SideStamp) |
| LcL-SocialAutoUpload | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-SocialAutoUpload) |
| LcL-Soft-Render | 公开 | 优先，逐阶段光栅化实验 | [仓库](https://github.com/csdjk/LcL-Soft-Render) |
| LcL-SubstanceDesigner | 公开 | 优先，材质制作节点 | [仓库](https://github.com/csdjk/LcL-SubstanceDesigner) |
| LcL-Tools-Python | 公开 | 优先，贴图与性能分析工具 | [仓库](https://github.com/csdjk/LcL-Tools-Python) |
| LcL-Tools-Unity | 公开 | 部分已接入，新增编辑器/烘焙/诊断候选 | [仓库](https://github.com/csdjk/LcL-Tools-Unity) |
| LcL-UnityPlugins | 私有 | 当前默认分支只有说明和忽略配置，具体实现待定位 | [仓库](https://github.com/csdjk/LcL-UnityPlugins) |
| LcL-Unreal-Plugin-Python | 公开 | 第二批，UE 资产工具 | [仓库](https://github.com/csdjk/LcL-Unreal-Plugin-Python) |
| LcL-URP-Render | 私有 | 私有，战争迷雾等组件候选 | [仓库](https://github.com/csdjk/LcL-URP-Render) |
| LcL-VisualEffectGraph | 公开 | 优先，传送门/模型粒子化 | [仓库](https://github.com/csdjk/LcL-VisualEffectGraph) |
| LcL-Web | 公开 | 组合展示与网页动效，独立源码增量待筛 | [仓库](https://github.com/csdjk/LcL-Web) |
| LcL-WrongWay | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL-WrongWay) |
| lcl.photoshop.plugin | 公开 | 第二批，PS 切图工具 | [仓库](https://github.com/csdjk/lcl.photoshop.plugin) |
| LcLGenshinImpact | 公开 | 网页发布产物，源工程待定位 | [仓库](https://github.com/csdjk/LcLGenshinImpact) |
| LcLLib-for-Houdini | 公开 | 优先，程序化资产制作 | [仓库](https://github.com/csdjk/LcLLib-for-Houdini) |
| LcLStarRail.github.io | 公开 | 角色渲染发布产物，归并 | [仓库](https://github.com/csdjk/LcLStarRail.github.io) |
| LcL_BeadCanvas | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_BeadCanvas) |
| LcL_ExternalLink | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_ExternalLink) |
| LcL_GameManager | 私有 | 已看目录，运营管理系统需独立服务 | [仓库](https://github.com/csdjk/LcL_GameManager) |
| LcL_ImageViewer | 公开 | 优先，原生贴图查看工具 | [仓库](https://github.com/csdjk/LcL_ImageViewer) |
| LcL_Meowdoku | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_Meowdoku) |
| LcL_MoWang | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_MoWang) |
| LcL_OneMoreBrick | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_OneMoreBrick) |
| LcL_PetGoGoGo | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_PetGoGoGo) |
| LcL_QuickerSkillsProject | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_QuickerSkillsProject) |
| LcL_ShanHaiHui | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_ShanHaiHui) |
| LcL_Unity2021.3 | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/LcL_Unity2021.3) |
| LcL_Video2Sprites | 私有 | 私有，AI 视频转游戏素材候选 | [仓库](https://github.com/csdjk/LcL_Video2Sprites) |
| LearnHoudini | 公开 | 已有 9 个 HDA 与 LcLLib 精确重复 | [仓库](https://github.com/csdjk/LearnHoudini) |
| LearnUnity | 公开 | 第二批，玩法系统/编程实验 | [仓库](https://github.com/csdjk/LearnUnity) |
| LearnUnityShader | 公开 | 按用户要求跳过，已接入 | [仓库](https://github.com/csdjk/LearnUnityShader) |
| LearnUnityShaderGraph | 公开 | 旧节点图，补充同类条目 | [仓库](https://github.com/csdjk/LearnUnityShaderGraph) |
| LearnUnrealShader | 公开 | UE 材质版本，需宿主展开二进制资源 | [仓库](https://github.com/csdjk/LearnUnrealShader) |
| LearnURP | 公开 | 按用户要求跳过，已接入 | [仓库](https://github.com/csdjk/LearnURP) |
| MagicRDC | 公开 | Fork，原来源 VestLee/MagicRDC | [仓库](https://github.com/csdjk/MagicRDC) |
| Markdown4Zhihu | 公开 | Fork，原来源 miracleyoo/Markdown4Zhihu | [仓库](https://github.com/csdjk/Markdown4Zhihu) |
| miHoYoTestTA | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/miHoYoTestTA) |
| NetEaseUnityProject | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/NetEaseUnityProject) |
| NetEaseUnrealProject | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/NetEaseUnrealProject) |
| Obsidian-Note | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/Obsidian-Note) |
| obsidian-releases | 公开 | Fork，原来源 obsidianmd/obsidian-releases | [仓库](https://github.com/csdjk/obsidian-releases) |
| OpenGL_demo | 公开 | 基础内容重复较多，参考补充 | [仓库](https://github.com/csdjk/OpenGL_demo) |
| Real-Time-Rendering-4th-CN | 公开 | Fork，原来源 Morakito/Real-Time-Rendering-4th-CN | [仓库](https://github.com/csdjk/Real-Time-Rendering-4th-CN) |
| SRPBatcherBenchmark | 公开 | Fork，原来源 Unity-Technologies/SRPBatcherBenchmark | [仓库](https://github.com/csdjk/SRPBatcherBenchmark) |
| TencentTestTA | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/TencentTestTA) |
| ThreeJS-Shader | 公开 | 按具体画面去重后选择 | [仓库](https://github.com/csdjk/ThreeJS-Shader) |
| ToolsShare | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/ToolsShare) |
| ui-motion-collection | 公开 | 优先，网页 UI 动效与 Skill | [仓库](https://github.com/csdjk/ui-motion-collection) |
| ui-ux-pro-max-skill-demo | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/ui-ux-pro-max-skill-demo) |
| unity-editor-icons | 公开 | Fork，原来源 halak/unity-editor-icons | [仓库](https://github.com/csdjk/unity-editor-icons) |
| VscodeSetting | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/VscodeSetting) |
| wechat-ai-article-workflow | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/wechat-ai-article-workflow) |
| WinShun | 公开 | Fork，原来源 LingCore/WinShun | [仓库](https://github.com/csdjk/WinShun) |
| wxa-runner | 公开 | Fork，原来源 open-wxa/wxa-runner | [仓库](https://github.com/csdjk/wxa-runner) |
| x-picks-feedback | 私有 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/x-picks-feedback) |
| x-picks-preview | 公开 | 后续筛选，本轮未进入游戏工具重点清单 | [仓库](https://github.com/csdjk/x-picks-preview) |
