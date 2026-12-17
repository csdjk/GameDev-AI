# 效果馆渲染架构与迁移记录

2026-12-15 至 2026-12-16 · 基线 `41e2e849` · Three.js 0.187.0

[第三阶段正式详情接入、逐例实测与回滚](detail/README.md) · [第二阶段正式展台、全馆差分、Compute 和运行数据](studio/README.md) · [正式展台 A/B/C 对照入口](../../website/render-lab/studio-study.ts)

**本轮保留效果馆的 WebGLRenderer 默认路径。** 公共运行时、布局描述、性能面板和上下文恢复已接入。桌面端微表面 PBR、网格粒子、六边形网格、卡通漫反射和 Bayer 抖动的正式详情可通过 `pipeline=B` 或 `pipeline=C` 试用 Three.js 节点展台。实际路径以性能面板为准。其余案例、未指定路径和未覆盖的展台设置沿用 A。全馆最新核对见[标准化报告](standard/README.md)与[逐例清单](standard/cases.md)。下文第一阶段的实验结果与第三阶段的正式详情数据分开记录。

[逐例依赖与代码位置](dependencies.json) · [性能与差分汇总](results/README.md) · [在馆抽查](results/gallery-smoke.json) · [切换与恢复](results/recovery.json) · [独立包生成器](../../tools/render-package.mjs)

运行 `npm run dev`，在控制台给出的项目根地址后加 `render-lab/?route=C&case=rainbow`。支持 `route=A|B|C|auto` 和 `case=stage|fresnel|dissolve|particles|rainbow`。下拉框选择请求路径，标题右侧显示实际路径。桌面 TSL 自动选择仅用于实验页，触屏及窄屏选 A。强制 C 在初始化后还要检查实际后端，失败显示回退并新建 A。测量脚本使用严格选择接口，遇到后端不符就停止该次测试。

![独立对照入口](results/lab-desktop.png)

## 当前架构

```mermaid
flowchart TD
  Gallery[效果馆与分享链接] --> Detail[目录详情 detail]
  Gallery --> Unity[Unity viewer]
  Gallery --> Ink[水墨 scene]
  Detail --> Skills[skills createDemo]
  Detail --> URP[urp effects 按 kernel 分发]
  Unity --> Programs[着色器包、行为、材质和 GrabPass]
  Detail & Unity & Ink --> Runtime[preview-runtime 独占租约与帧循环]
  Runtime --> GL[WebGLRenderer]
  Detail --> Policy[按案例和展台配置选择]
  Policy --> Runtime
  Runtime --> Node[桌面试用 WebGPURenderer]
  Node --> NodeStage[节点展台与 RenderPipeline]
  NodeStage --> Pilot[微表面 PBR 和网格粒子]
  Detail & Unity --> Studio[studio 相机、环境、灯光、阴影与反射]
  Studio --> Post[studio-post 线性颜色、深度、特效回调与输出]
  Ink --> InkPost[水墨专有场景与后处理]
  Skills --> OldGPU[黑洞可选原生 WebGPU 桥]
  OldGPU --> Post
  Gallery --> Export[参数快照与独立交付]
  Export --> Prompt[无源工程依赖的复制提示词]
  Export --> Zip[源码与按需资源 ZIP]
```

- [运行时](../../website/ui/preview-runtime.ts)按上下文参数匹配同文档的空闲画布。只保留一个空闲槽，15 秒后释放。渲染器级缓存由持有者销毁，已丢失的上下文禁止回池。帧循环、尺寸观察、诊断工具随租约结束。
- [目录详情](../../website/catalog/detail.ts)管理参数、历史、播放、构图、交互和模型。普通技能与 [URP](../../website/urp/effects.ts) 共用效果接口。[Unity](../../website/unity/viewer.ts) 另有多通道、模板、投影及行为逻辑。[水墨](../../website/scene.ts) 保留特有的制作流程。
- [公共展台](../../website/catalog/studio.ts)仍有按案例定制的分支。石墨棋盘地面依赖 `onBeforeCompile`，反射依赖平面镜像与选择性隐藏。[公共后处理](../../website/catalog/studio-post.ts)调用水墨目录中的白平衡、LUT、Bloom、镜头与抗锯齿模块，移动这些文件会影响独立包。
- [在馆黑洞](../../skills/rainbow-black-hole/src/index.ts) 的旧 `backend=webgpu` 保留 WebGL2 展台与原生 WebGPU 图层桥接。性能面板标为 GL2 + WebGPU，统计仅覆盖可观测的 WebGL 提交。原桥仍有跨 API 传输成本。实验 C 由 Three.js 统一管理 WebGPU。
- [交付](../../website/ui/reproduction.ts)分开生成提示词和下载清单。复现包还涉及 [共享源码](../../tools/reproduction-source.mjs)、单例资源与 [Vite 独立包](../../vite.config.js)。自动后端能力与本机状态不进入原有分享协议。

### 依赖审计

运行 `node tools/render-audit.mjs` 可更新清单。初始读取 395 个源码文件，第三阶段扫描 405 个，实验页单独验证。预览索引含 204 个键，含 4 个隐藏键。Unity 共 57 个场景、76 个程序，URP 共 49 条，技能 22 条。独立示例另有 14 个渲染器创建入口。不要把预览键数当作首页可见卡数。

| 依赖 | 初始源码位置数 | 当前逐例可能涉及数 | 迁移风险 |
|---|---:|---:|---|
| ShaderMaterial | 120 | 59 | 自定义属性、混合、颜色转换 |
| RawShaderMaterial | 2 | 132 | Unity 工厂承载大量编译结果和多 Pass |
| onBeforeCompile 赋值 | 20 | 7 | 标准材质切片、深度与阴影变体 |
| WebGLRenderTarget | 45 | 22 | 格式、MSAA、历史缓冲、读写冲突 |
| WebGLCubeRenderTarget | 1 | 0 | 共享环境采样 |
| DepthTexture | 9 | 6 | 深度范围、用途、翻转与解析 |
| 直接 WebGL 上下文接触 | 14 | 6 | 包括能力查询、计时与原生帧缓冲操作 |
| 原生 WebGPU 入口 | 4 | 1 | 旧黑洞的适配器、画布及资源桥 |
| WebGLRenderer / WebGPURenderer | 15 / 0 | 公共工厂 | 接入后各为 15 / 1，现代构造点由实验页与两个正式详情共享 |
| 深度、反射、后处理 | 含共享代码 | 24 / 43 / 36 | 深度语义、反射接收面与时序历史 |

清单的 `sites` 来自 TypeScript AST，含文件及行号。`shared` 单列公共宿主，`standalone` 单列技能入口与示例。`rows` 将技能相对导入、URP 分支、Unity 程序与 pass 元数据关联到预览键。依赖可能重叠。模块内未启用的分支、着色器优化、运行时生成的材质及资源条件会改变实际执行路径。例如 URP 调色也使用声明深度输入的公共后处理模板，只有部分变体消费它。反射和 Unity 后处理还借助路径与语义标签筛查。Particle 场景和 OutlineTools 计算程序有未匹配的着色器记录，保留在 `missingShaderRecords`。清单用于定位和分级，逐例执行次数要看帧捕获。

| 级别 | 数量 | 处理次序与风险 |
|---|---:|---|
| L1 | 0 | 只使用标准材质。复核发现 PBR 还会调用 sampleFinish 注入凹槽与分段粗糙度，现归入 L2 |
| L2 | 26 | 材质及注入逻辑逐例替换。先验证顶点位移、透明排序、裁切和自定义属性 |
| L3 | 40 | 深度、离屏、镜面、时域和公共后处理。逐个固定读写关系，再验证历史失效 |
| L4 | 138 | Unity 全部路由及直接使用底层 API 的案例。保持可运行的基线，先拆分适配器、抓帧和原生状态依赖 |

## 目标架构与开发规范

```mermaid
flowchart LR
  UI[参数、预设、撤销与分享] --> Host[公共预览宿主]
  Host --> Policy[已验收案例与设备能力]
  Policy --> A[A 现有 WebGLRenderer]
  Policy --> BC[WebGPURenderer 与共享 TSL]
  BC --> B[B WebGL2]
  BC --> C[C WebGPU]
  Host --> Layout[完整运动边界与构图]
  Layout --> Stage[标准展台或授权的教学环境]
  Host --> Effect[效果实例]
  Stage & Effect --> Frame[同设备线性 HDR 与深度]
  Frame --> Composite[可选镜像、效果合成与单次显示变换]
  Composite --> View[画布与实际后端统计]
  Host --> Lifetime[暂停、恢复、缓存和销毁]
```

[接口](../../website/rendering/effect.ts)保留现有同步和异步工厂、模型、时间轴、交互及参数约定。新的 [布局](../../website/rendering/layout.ts) 和 [设备管理](../../website/rendering/backend.ts) 已分离。两项桌面试用沿用同一场景布局和参数接口。全套后处理、特殊教学场景和其他材质仍需逐例验收。

1. 普通案例实现 `createDemo(ctx)`，返回 `set(values)`、`update(seconds, delta)` 与 `dispose()`。只在自己的根节点下创建几何、材质、仿真和交互。共享灯光、相机、环境、镜面、输出与帧时钟由宿主管理。独立示例由示例入口当宿主。
2. `layout.motion` 使用世界空间包围盒，覆盖周期、最大参数、着色器位移、拖尾和朝向变化。接地 `grounded` 用最小 Y，悬浮 `floating` 可声明净空，省略时采用与展台尺寸相关的默认间隙，贴地 `surface` 按接收平面声明最小 Y 并预留深度偏差。宿主另加与展台尺度相关的防闪偏移。声明 `framing` 可保留不同于运动包围盒的教学构图。更新参数时替换描述对象，避免在每帧分配或原地改写包围盒。老案例继续识别 `groundY/studioBounds/previewBounds`。
3. 纯图像输入用 `fullscreen`，有独立教学环境才用 `independent`。在创建展台前沿用原有场景标志声明参考图、特殊相机或环境，避免先初始化 HDR 再隐藏。布局只控制公共根节点和空间构图，不会替代特殊场景的初始化。已有水面、草地、SSR/SSPR 庭院和水墨保留现有路径。
4. 同一个资源只能在所属渲染器内使用。临时目标、材质、纹理、输入监听和异步回调都有清理责任。尺寸改变同步更新相机、物理像素缓冲、历史和反射。参数与预设变化优先更新 uniform，不能重建渲染器。绑定目标后用 `finally` 还原，禁止同时读写同一纹理。
5. 原后处理接口接收颜色、深度、物理宽高和可选捕获 VP，返回颜色或诊断纹理。现代实验使用同后端半浮点颜色和深度附件，按需镜像，最后一次显示变换。SSR/SSPR 的反射高度附件与相机深度分开，参考 [reflection-filter](../../website/urp/reflection-filter.ts)。诊断深度图只展示非线性深度差，不能代替世界位置重建验证。
6. 预设、撤销、重置、镜头、旧链接和离线包仍走现有系统。每个试点必须比较在馆原场景及独立工程。禁止仅凭最小示例达标将整个类别切换后端。

## 技术选择与实验

核对了安装包的 `src/renderers/webgpu/WebGPURenderer.js`、`common/Renderer.js`、`common/Info.js`、`common/RenderPipeline.js`、两个后端的时间查询池以及 `src/nodes/accessors/TextureNode.js`。Three.js 会自动尝试兼容后端，B 要显式使用 `forceWebGL`，C 要在 `init()` 后核实真实后端。参见 [Three.js 迁移说明](https://threejs.org/manual/pages/webgpurenderer.html) 和 [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html)。[RenderPipeline](https://threejs.org/docs/pages/RenderPipeline.html) 管理最终输出变换，已有显式合成不能再次编码。详见 [Renderer](https://threejs.org/docs/pages/Renderer.html) 与 [Info](https://threejs.org/docs/pages/Info.html)。

| 原型 | 三路使用的相同输入 | 尚未验证的正式能力 |
|---|---|---|
| 标准展台 | 项目石墨棋盘的滤波公式、半分辨率平面镜像、标准材质球 | 完整 HDR 天空、材质注入、阴影、反射模糊和质量调节 |
| 菲涅尔 | 复用独立示例模型。A 执行原 GLSL，B/C 共享视空间边缘指数节点 | 在馆 Unity 透明球、多通道与 Gamma 约定 |
| 噪声消融 | 同一圆角方块和程序噪声，比较丢弃、双面受光与边缘 | 在馆 Quinn、材质槽、动画及阴影裁切 |
| 网格粒子 | 环面结、固定种子 93716、实例化面片、CPU 漂移和加法混合 | Quinn 面积采样、动态出生、拖尾和完整参数 |
| 彩虹黑洞 | 事件视界、彩色吸积盘、光环、透镜和 10 秒周期 | 原版所有分层、射流、爆发、镜头时间轴及旧混合桥 |

**验证结论**

- 五组原型在 HDR 路径的全图最低 99.99251%，中心区最低 99.98962%。[消融的局部差分](results/dissolve-960-default-diff-C.png)集中在阈值边缘和倒影，960 × 540 默认帧有 25 个像素的任一通道差超过 12。菲涅尔的透镜、轮廓与反射位置一致。地面纹理和[深度](results/stage-960-depth-C.png)方向一致。
- 关闭 HDR 并直出时，[粒子差分](results/particles-960-direct-diff-C.png)沿各粒子的半透明边缘分布，中心区最低 97.11843%。同样关闭镜面并保留 HDR 即可通过。为透明叠加保留线性中间目标。不能用整图背景占比掩盖局部失败。
- 两种输出方案使用相同颜色与深度输入。正常画面在两种分辨率下逐像素相同，深度显示最低 99.99251%。现代路径用 RenderPipeline 能减少一次最终绘制，CPU P95 并无一致降幅，可优先用于下一轮现代合成。保留显式路径作为读写对照。镜像增加一次反射场景提交，菲涅尔 B 从 15 增至 23 次绘制，关闭反射可直接跳过该场景提交。
- 展台 A/B/C 冷页面中位数分别为 322.4 / 343.7 / 410 ms，热编译为 23.1 / 38.85 / 6.5 ms。WebGPU 热编译较短，未表现出普遍的帧时间优势。正式案例继续用 A。详细数据和各消融项见[测试表](results/README.md)。
- [连续切换与恢复](results/recovery.json)每条路径循环 100 次，保持单画布和同一渲染器。每 10 次在黑洞实例取样，几何和纹理计数未持续增长。WebGL 丢失后暂停调度，恢复时重置历史和计时查询，失效租约不再复用。详情页若 8 秒仍未恢复则走原有备用预览。实验 B 丢失后重建 A。C 仅注入设备丢失回调，未触发物理显卡重置。

### 在馆回归

在同一台机器用 Git 基线模块覆盖服务和升级后服务比较，保持原项目展台。黑洞逐 0.05 秒采 201 帧，再测 0.25 和 2 倍的四个时刻。[209 帧记录](results/gallery.json)最低 99.99998% 以上。[稳定期](results/gallery-70-after.png)和[爆发期](results/gallery-175-after.png)的主体、地面和原有构图均保持。参数极值对齐旧版本，未把刻意放大的效果强制缩回默认构图。

[另七项结果](results/gallery-smoke.json)使用项目封面时钟固定推进 30 帧。[展台](results/gallery-stage-after.png)、[菲涅尔](results/gallery-fresnel-after.png)、[消融](results/gallery-dissolve-after.png)、[网格粒子](results/gallery-particles-after.png)和[全屏调色](results/gallery-post-after.png)分别与旧版本一致。[SSR](results/gallery-ssr-after.png)与 [SSPR](results/gallery-sspr-after.png)均超过 99.9998%，SSR 的[微小差异](results/gallery-ssr-diff.png)集中在倒影边缘。原有网格粒子下边缘仍有粒子离开取景区。以上均为原有 A 路径回归。

[性能面板](results/gallery-panel.png)、[上下文恢复](results/gallery-restored.png)和[窄屏](results/lab-mobile.png)有实际截图。验证了旧黑洞链接、调参、键盘撤销、重置、刷新、同页上下文复用、原诊断模式，以及屏蔽 WebGPU 后强制 C 退 A 和桌面自动选择 B。移动验证仅为 320 × 568、375 × 667、390 × 844 触控和减少动态效果模拟。未接入物理手机。全馆所有组合、长时功耗和跨厂商结果仍待验证。

## 测量口径和复跑

Windows，Edge 159 无头，RTX 4070 Ti，WebGL 使用 ANGLE D3D11。浏览器视口 1440 × 900，DPR 1，离屏画布 960 × 540 及 1920 × 1080，关闭 MSAA。画面采样使用固定镜头、时间和随机种子，覆盖默认、左右角度、参数两端、深度、无镜面和直出。全图相似度为 `100 × (1 − MAE(RGBA8)/255)`，中心区域另算 RGB。A/A 重复帧校验，差分图显示 RGB 绝对差放大 8 倍。原型黑洞单独测 201 个时间点。

性能固定 960 × 540，关闭帧率上限。每组合 5 次新浏览器配置的冷页面、10 次同设备热重建、3 轮各预热 60 帧后记录 600 帧，角度以固定正弦路径变化。冷页面从导航到首次提交，包含模块加载和自动化调度，未清除驱动缓存。热首帧从实例加载到首次提交，编译为 `compileAsync` 等待时长，可能包含节点构建和并行编译，不能覆盖后续首次绘制的全部工作。CPU 计更新和提交，帧间隔取 rAF 墙钟。亚毫秒读数有浏览器量化，0 表示低于采样精度。

GPU 在独立重建后另采 36 帧，丢弃前 6 帧并仅统计有效正值。A 用 disjoint timer 覆盖整次提交，B/C 用 Three.js 渲染时间查询池的最近帧读数，可能仅包含最后通道。C 有明显量化，正值仅 10–18 个。**三者不能据此比较完整帧 GPU 加速比。** 字节估计使用现代 `info.memory.total`，A 只给几何和纹理数。冷启动、CPU 和 GPU 各表保留独立口径。

从仓库根目录执行以下命令，服务分别在独立终端运行，按实际端口调整 URL。Python 脚本依赖 Playwright、Pillow、NumPy 和本机 Edge。

```powershell
node tools/render-audit.mjs
npm run test:properties:unit
npm run build
npm run dev -- --port 5208
node tools/render-baseline.mjs
node tools/render-package.mjs
```

将 `Temp/three-render-lab.zip` 解压到空目录，执行 `npm install`、`npm run dev` 即可独立运行全部三条路径。要复测生产包，在解压目录执行 `npm run build` 和 `python -m http.server 5319 --bind 127.0.0.1 --directory website/render-lab/dist`。下列脚本在仓库根目录执行。基线工具从本地 Git 读取指定提交的变更模块，复用当前素材及其他文件，不能作为任意版本的完整历史快照。

```powershell
python tools/render-gallery-compare.py http://127.0.0.1:5317/GameDev-AI/ http://127.0.0.1:5208/GameDev-AI/
python tools/render-gallery-smoke.py http://127.0.0.1:5317/GameDev-AI/ http://127.0.0.1:5208/GameDev-AI/
python tools/render-visual.py http://127.0.0.1:5319/
python tools/render-benchmark.py http://127.0.0.1:5319/
python tools/render-recovery.py http://127.0.0.1:5208/GameDev-AI/
node tools/render-report.mjs
python tools/verify-reproduction.py http://127.0.0.1:5208/GameDev-AI/
```

第一阶段构建、132 项 Node 与 2 项 Python 单元检查、目录与素材、Unity、社区、576 条双语说明和 28 个 ZIP 提示词检查通过。现有运行时与性能面板浏览器回归通过。复现包初次开发服务测试在自定义贴图下载超时。生产预览复测覆盖 7 个样例、旧格式重放、自定义材质贴图与后处理参考图，全部通过。原型包已在独立目录安装、构建和运行。正式单例包仍交付既有实现，现代原型单独打包。

## 分阶段迁移和回滚

| 阶段 | 验收与停止条件 | 回滚范围 |
|---|---|---|
| 0 本轮 | 保留原入口，记录每条依赖、基线和复现包 | 移除实验 HTML 构建入口即可下线实验，不影响原链接 |
| 1 本轮起步 | 黑洞按全周期边界布局，纯图像 URP 独立于展台。其他案例逐个补齐布局与相机极值测试 | 单例撤回 layout 即回到既有边界字段，保留原控制键 |
| 2 本轮原型 | 同后端完成反射、HDR、深度及显示。直出粒子局部未达标，不可启用该组合 | 实验路径切 A，释放现代目标和设备 |
| 3 桌面试用 | 微表面 PBR 和网格粒子已接入详情。扩大默认范围前要补齐全部展台设置和独立源码路径的 98% 对照、人工复核、交互与性能检查 | 移除该例现代许可，保留参数、默认值和旧链接，下一次租约使用 A |
| 4 待验收 | L3 逐例验证历史重投影、反射空洞、深度及多采样。L4 保留教学输入和原生行为，单独评估 Unity 适配及旧 GPU 桥 | 按案例恢复原材质、通道和资源持有者，禁止混用不同设备的纹理 |
| 5 待真机 | 手机至少覆盖实际目标设备的触控、温升、内存和重复恢复，确认后再扩大兼容范围 | 移动默认继续使用 A |
