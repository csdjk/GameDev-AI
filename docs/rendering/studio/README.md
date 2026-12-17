# 正式展台和渲染管线验证

2026-12-15 至 2026-12-16，Three.js 0.187.0。架构图、项目约束、第一轮独立原型及依赖清单见[上级说明](../README.md)。

后续的正式详情试用、共用阴影和正式粒子周期对照见[第三阶段记录](../detail/README.md)。以下为第二阶段基线。

**正式效果馆继续使用 WebGLRenderer。** 正式页面已采用共享展台、按渲染器复用资源、原生全屏三角形和网格粒子实例化。现代管线留在[项目展台对照页](../../../website/render-lab/studio-study.ts)。运行项目后打开 `render-lab/?studio=1&route=C&case=pbr`。选项 A、B、C 分别请求 WebGLRenderer、WebGPURenderer 的 WebGL2 和 WebGPU 后端，右上角显示实际结果。保留最小原型入口 `render-lab/`。

![项目展台的 PBR 对照](pbr-desktop.png)

## 正式页面的变更

- [展台](../../../website/rendering/stage.ts)集中相机、主光、补光、轮廓光、反射尺寸、展台尺度、接触阴影及地面。指定世界高度后，换算到展台局部坐标，避免运动包围盒重新覆盖高度。镜头可以用独立构图框，近远裁面参考运动范围。彩虹黑洞继承与场景尺度相关的地面间隙，保留可放大的镜头。没有把其他案例的静态边界当作已知的完整运动范围。
- [资源](../../../website/rendering/resources.ts)跟随宿主拥有的渲染器，独立实例退出时释放。正式主相机只留一个空闲的[颜色与深度目标](../../../website/rendering/capture.ts)，色彩类型、模板不兼容时释放，尺寸和采样变化触发 Three.js 重新分配。按颜色、深度和 MSAA 估算超过 64 MiB 的目标不缓存。历史、参考图与自定义输出不跨租约复用。这个限制只适用于这一个槽。上下文丢失后不再入池。
- [通用后处理](../../../website/catalog/studio-post.ts)使用 Three.js FullScreenQuad。正常和异常退出恢复渲染目标。实测同尺寸复用由首次创建 2 张纹理降到新增 0 张，验证了模板、并发参考输出、超限释放和注入异常后再绘制。见[生命周期](lifecycle.json)。
- [网格粒子](../../../skills/mesh-particles/src/index.ts)复用发射点与法线，拖尾改为 InstancedBufferGeometry。只上传活动前缀，继续在出生时锁定姿势。Quinn 只更新该材质消费的位置和法线。构图排除代表首尾进度的单位线段。实测 4,200 粒子开启拖尾时，全帧 WebGL bufferSubData 字节数中位数从 553.24 KiB 降到 306.63 KiB，减少 44.6%。该统计包含同帧模型上传，不代表显存占用。

## 画面对照

Windows，RTX 4070 Ti，Edge 159 无头，ANGLE D3D11，DPR 1，画布 960 × 540。分数为 100 × (1 − 8 位通道平均绝对误差 / 255)。全图比较 RGBA，中心区域取中间三分之一宽度和二分之一高度的 RGB，地面区域取底部三分之一的 RGB。差分图按 RGB 绝对差放大 8 倍。默认帧只衡量对应镜头和时刻。

**正式页面对照**以本阶段修改前的生产构建为基线，沿用当时的目录编排。固定时钟和随机种子 93716，等待实际资源就绪，按 60 Hz 推进 5 步。[204 条路由](gallery.json)中 203 条可绘制，160 条逐像素一致。整图最低 99.997987%，中心最低 99.991120%。三个隐藏 Unity 旧地址仍可播放，隐藏的 prismatic-black-hole 按既有逻辑跳转到目录。人工复查了[贴花](review/diff-urp-e139261c16ccf1d42b1e3823a88fd895.png)和[屏幕空间反射](review/diff-urp-a0d45f0e9cb93114f8d293fca5b16c91.png)，分别有 39 和 3 个像素的单通道差值超过 12。位置集中在图案或反射的细边。另有[七个正式案例的第 30 步截图和差分](gallery/gallery-smoke.json)。

| 正式案例 | 检查 | 结果 |
|---|---|---|
| [粒子动画](particles/cycle.json) | 10 秒 201 帧，400 到 8,000 粒子，寿命、速度、扩散、显示和拖尾切换 | 最低整图 99.999999%，中心 99.999992%，最大单通道差 1。[截图](particles/137-after.png)与[差分](particles/137-diff.png) |
| [彩虹黑洞](rainbow/gallery.json) | 10 秒 201 帧及 0.25、2 倍下的 8 个时刻，原有 WebGL2 路径 | 最低整图 99.999981%。[稳定期](rainbow/gallery-70-after.png)、[爆发期](rainbow/gallery-175-after.png)及[差分](rainbow/gallery-175-diff.png) |

**展台实验**的 A 直接调用正式 createStudio。B 和 C 共享相机、灯光与布局，用 MeshStandardNodeMaterial、PMREMGenerator、VSM、reflector、pass、RTTNode 和 RenderPipeline 实现节点版。正式 PBR 示例 A 复用 sampleFinish 和项目球体，B/C 用 TSL 重建三档粗糙度与凹槽，验证金属度变化。其他测试对象沿用第一轮独立材质与几何。粒子和黑洞只包含核心算法。这里没有移植 Unity 全部材质、完整剧情时间轴、角色交互或所有后处理选项。

[36 组比较](nodes/scores.json)包含每个对象的 B/A、C/A，各 3 个机位与参数组合。三次重复读帧，提交前同步到浏览器动画帧，记录每次相同输入的重复误差。最初一次在切换机位时采到了上一姿态，加入帧同步和相同输入复测后，各状态重复相似度均为 100%。表内取每列最低分。

| 测试对象与差分 | 全图 | 中心 | 地面 |
|---|---:|---:|---:|
| [标准展台](nodes/stage-diff-C.png) | 99.74963 | 99.57370 | 99.35940 |
| [菲涅尔](nodes/fresnel-diff-C.png) | 99.75340 | 99.35599 | 99.37782 |
| [消融](nodes/dissolve-diff-C.png) | 99.83235 | 99.71904 | 99.62249 |
| [网格粒子](nodes/particles-diff-C.png) | 99.82027 | 99.73324 | 99.58554 |
| [彩虹黑洞](nodes/rainbow-diff-C.png) | 99.82652 | 99.74234 | 99.59202 |
| [微表面 PBR](nodes/pbr-diff-C.png) | 99.70806 | 99.33335 | 99.31311 |

人工复核发现阴影软硬、镜面高光和部分轮廓仍有差异。展台平移后半球光可能落在世界原点，节点直接归一化零向量曾造成黑色结果。现按原版两个半球等权混合。原生 BloomNode 会让黑洞中心发亮，保留原来的四级软阈值算法并交给 Three.js 组织渲染目标。镜像视角剔除背景，避免不透明背景压暗地面。第一轮独立原型的关闭 HDR 粒子中心仍只有 97.11843%，本轮项目展台固定使用 HDR，禁止由本表推出无 HDR 组合通过。

## 性能与技术决策

[正式页面基线](baseline-timings.json)、[第一次优化采样](candidate-timings.json)记录 3 个独立浏览器上下文，每次新页面后再同上下文重新访问。ready 含导航、资源就绪和脚本轮询，compileSubmit 仅为 WebGL 编译与链接调用的 CPU 提交时间。浏览器进程与驱动缓存未清空。每轮预热 60 帧、测量 600 帧，合计每例 1,800 帧。强制静态对象也重绘。CPU、帧间隔、绘制数、三角形各数组依次是 P50/P95/P99，GPU 查询另采 60 帧。heap 为 JS 堆。驱动查询在不同轮次差异大，不据此宣称 GPU 提速。

| 正式页面 | 基线 CPU 毫秒 | 首轮优化 CPU 毫秒 | Draw Calls 中位数 |
|---|---:|---:|---:|
| 标准展台 PBR | 0.6 / 0.7 / 0.8 | 0.5 / 0.8 / 1.1 | 14 |
| 菲涅尔 | 0.6 / 0.7 / 0.8 | 0.4 / 0.7 / 0.9 | 13 |
| 消融 | 0.7 / 0.8 / 1.0 | 0.4 / 0.7 / 1.0 | 14 |
| 网格粒子 | 2.3 / 2.5 / 2.6 | 1.2 / 2.3 / 3.7 | 16 |
| 彩虹黑洞 | 0.5 / 1.0 / 1.3 | 0.5 / 0.9 / 1.1 | 40 |

取每轮各分位的中位数。首次粒子和展台 P99 上升，因此用同样方法[重测基线](retest/baseline-timings.json)和[最终实现](retest/candidate-timings.json)。粒子为 1.6 / 3.4 / 5.4 到 1.3 / 2.9 / 4.8 毫秒，展台为 0.5 / 1.0 / 1.3 到 0.5 / 0.9 / 1.2 毫秒。粒子中位数与上传量下降，尾部延迟仍有波动。

[五组展台 A/B/C](nodes/performance.json)和[PBR 材质](nodes/pbr/performance.json)采用独立浏览器进程冷启动 3 次，同设备连续重新加载 5 次，预热 60 帧后 600 帧 × 3 轮。这里关闭帧率限制，按固定角度路径运动。编译时间含场景准备与 compileAsync，延迟构建的通道还会影响首帧。GPU 正样本受计时量化和多通道统计范围影响，不能当作整帧跨 API 排名。Three.js 统计的 bytes 是可观察资源，A 缺失该字段时保留 null。

- [缓存前](nodes/pre-cache.json)与最终样本中，五个基础案例合并的热首帧中位数 A 为 40.8 → 34.4，B 为 66.9 → 64.3，C 为 42.8 → 36.9 毫秒。最终 CPU P95 在每个基础案例上均为 A 最低。维持正式默认路径。PBR 另行测量，同期还有回放测试，避免跨批次排名。
- [Compute](compute.json)直接复用正式 Quinn 表面、种子、三角形面积采样和出生时间。4,200 与 8,000 粒子各预热 60 帧并测 600 帧 × 3，逐 60 帧读回一次做正确性校验。402,600 次比对中出生轮次全部一致，位置和法线最大误差低于 0.00000024。每帧还需提交约 180.07 KiB 姿态，CPU 采样常低于计时分辨率。每轮 60 次 GPU 计时只有 2–5 个非零值。保留现有 CPU 锁定出生姿势和顶点着色器漂移，避免在 WebGL 展台引入跨设备读回。
- [生命周期](lifecycle.json)每后端连续切换 30 次。初测 B/C 每五次增加 10 个几何体与 10 张纹理。追踪到背景节点和方向光持有的 VSM 目标，改为释放节点、灯和关联通道。最终每六次采样，A 稳定在 5 个几何体与 14 张纹理，B/C 均为 4 个与 17 张，约 26.34 / 26.33 MiB。
- [恢复](recovery/recovery.json)覆盖基础实验各 100 次切换、WebGPU 不可用、A/B 实际 WebGL 上下文丢失、C 的设备丢失回调注入、黑洞旧参数链接、键盘撤销、重置、刷新和恢复。验证了[桌面](desktop.png)与[窄屏](narrow.png)。尚未实测手机、真实 GPU 设备断开、多厂商驱动和移动功耗。

## 交付检查

- 生产构建、类型检查、133 项 Node 和 2 项 Python 单元测试通过。目录、Unity、社区、576 条双语说明、28 个 ZIP 提示词检查通过。预览运行时与性能诊断的浏览器回归通过。
- 9 个正式源码包下载与离线回放通过，包含网格粒子、彩虹黑洞、Unity、URP 及后处理。旧格式重放、自定义材质贴图、本地后处理参考图均通过。单独生成的 three-render-lab.zip 包含 5 个基础实验，独立安装、构建和 15 种组合加载通过。项目展台与 PBR 对照依赖正式工程模块，随项目源码交付。
- 时序实验采用 [Three.js ComputeNode](https://threejs.org/docs/pages/ComputeNode.html)、[Renderer](https://threejs.org/docs/pages/Renderer.html) 与 [ReflectorNode](https://threejs.org/docs/pages/ReflectorNode.html) 接口。实现以项目安装的 r187 为准。

## 复测与回滚

在同一设备上，先用修改前的生产预览运行 baseline，再从同一目录对候选生产预览运行 candidate。所有站点变量指向本机 URL，以 `/GameDev-AI/` 结尾。`$dev` 为 Vite 开发服务。全量图片留在 Temp/studio-matrix，超阈值像素的案例另存 review。两个版本的编排和资源需保持一致。

```powershell
python tools/verify-studio-matrix.py baseline $before
python tools/studio-benchmark.py baseline $before
python tools/verify-studio-matrix.py candidate $after
python tools/studio-benchmark.py candidate $after
python tools/studio-particles.py $before $after
python tools/render-gallery-compare.py $before $after docs/rendering/studio/rainbow
python tools/render-gallery-smoke.py $before $after docs/rendering/studio/gallery
python tools/studio-nodes.py $after
python tools/studio-compute.py $dev
python tools/studio-lifecycle.py $dev
python tools/render-recovery.py $after docs/rendering/studio/recovery
python tools/render-benchmark.py "${after}render-lab/?studio=1" --out docs/rendering/studio/nodes --cold 3 --hot 5
python tools/render-benchmark.py "${after}render-lab/?studio=1" --case pbr --out docs/rendering/studio/nodes/pbr --cold 3 --hot 5
python tools/verify-reproduction.py $after
node tools/render-package.mjs
```

项目展台试验可直接回到 A，也可撤下 studio-study 入口。正式后处理可单独关闭 acquireCapture 的复用开关。回滚粒子时一起恢复原始拖尾、属性上传与完整姿态更新。布局回滚需同时恢复 detail、studio 和相应布局描述，避免把世界高度重复变换。全部路径继续保留既有参数、URL 键与复现包。后续按 L2、L3、L4 顺序逐例验证，再决定哪些现代材质可以接入正式详情页。
