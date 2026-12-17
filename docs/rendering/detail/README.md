# 正式详情接入 Three.js 节点展台

2026-12-16 · Windows / Edge 159.0.4402.55 / RTX 4070 Ti / Three.js 0.187.0

后续增加的六边形网格、卡通漫反射和 Bayer 抖动，以及全馆逐例验收，见[标准化报告](../standard/README.md)。下表保留首批两例的原始实验条件。

**默认继续用 A。** 用户直接进入效果馆、打开旧链接、复制提示词、下载源码时沿用原有体验。微表面 PBR 和网格粒子增加桌面试用路径，复用原卡片、模型、参数面板、时间轴与相机。两例的三条路径均已在正式详情运行，下面的性能结果还不足以支持自动切换。

| 打开方式 | 请求的渲染器 | 查看实际结果 |
|---|---|---|
| [PBR](http://localhost:5189/GameDev-AI/effects/?case=370fb8acb23259f4caa5be1688c09c93&collection=urp&lang=zh) · [网格粒子](http://localhost:5189/GameDev-AI/mesh-particles/?lang=zh) | A · WebGLRenderer | 默认和兼容路径 |
| [PBR](http://localhost:5189/GameDev-AI/effects/?case=370fb8acb23259f4caa5be1688c09c93&collection=urp&lang=zh&pipeline=B) · [网格粒子](http://localhost:5189/GameDev-AI/mesh-particles/?lang=zh&pipeline=B) | B · WebGPURenderer + WebGL2 | 性能面板显示 WebGL2 · TSL |
| [PBR](http://localhost:5189/GameDev-AI/effects/?case=370fb8acb23259f4caa5be1688c09c93&collection=urp&lang=zh&pipeline=C) · [网格粒子](http://localhost:5189/GameDev-AI/mesh-particles/?lang=zh&pipeline=C) | C · WebGPURenderer + WebGPU | 性能面板显示 WebGPU · TSL |

链接使用本机开发服务的端口。其他端口只需替换地址前缀。WebGPU 在 localhost 或 HTTPS 下试用。画布的 `data-renderer-route` 记录实际后端，拒绝请求时 `data-renderer-fallback` 记录所请求的路径。B、C 的 Three.js 引擎标签都可能带 webgpu，不能只看这一项。

## 职责与选择

```mermaid
flowchart LR
  Detail[正式详情 · 参数与恢复] --> Gate[detail-route]
  Gate -->|默认或配置不匹配| A[WebGLRenderer 与原展台]
  Gate -->|两个桌面试用入口| Device[preview-runtime · 后端核实]
  Device -->|不可用或丢失| A
  Device --> B[WebGL2]
  Device --> C[WebGPU]
  B & C --> Stage[node-stage · 同一设备]
  Stage --> Render[镜面与主视图共用阴影]
  Render --> Output[线性 HDR 和深度 · AO · 泛光 · 显示变换]
  Detail --> Subject[模型及预设 · 粒子出生与拖尾]
  Subject --> A
  Subject --> Stage
```

- [详情选择](../../../website/rendering/detail-route.ts)按预览键、明确请求和已覆盖的展台配置放行。粗指针、缺少 WebGPU 的 C、缺少浮点颜色附件的 B，以及含自定义环境、完整灯组、时域抗锯齿或未覆盖后处理的链接沿用 A。桌面触屏混合设备按浏览器报告的主指针处理。现代面板只挂接已实现的控制。B/C 使用同一份节点代码。
- [运行时](../../../website/ui/preview-runtime.ts)持有渲染器、帧调度和销毁动作。[后端工厂](../../../website/rendering/backend.ts)检查初始化后的真实后端。A 保留兼容上下文空闲槽，现代设备随租约结束释放。预设未改变空间范围时保留渲染目标、相机与灯光。尺寸、布局变化时释放并重建相关节点。已挂载的现代设备丢失时，详情保存当前参数、镜头和动画快照，移除试用请求后重新打开 A。页面重载不保留内存撤销栈。
- [节点展台](../../../website/rendering/node-stage.ts)使用 Three.js 的 [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html)、节点材质、反射、PMREM、VSM、场景 pass 和 [RenderPipeline](https://threejs.org/docs/pages/RenderPipeline.html)。布局和光源沿用 [stage.ts](../../../website/rendering/stage.ts)。保留项目的地面、接触阴影、软阈值泛光和明暗分区计算。全程在同一后端合成。
- [PBR 工厂](../../../website/urp/pbr-preview.ts)共享材质预设、几何、模型和参数，仅切换材质创建逻辑。[网格粒子](../../../skills/mesh-particles/src/index.ts)共用 Quinn 姿势采样、出生时间、模型和交互。[节点图层](../../../website/rendering/node-particles.ts)使用实例化面片与线段。独立技能默认仍可直接运行原 GLSL。
- 菲涅尔和消融的正式卡片由 [Unity 兼容层](../../../website/unity/shaders-frame.ts)承载。对实际使用的 uniform 才计算相机逆矩阵等数据，保留透明排序、Gamma 和多通道教学逻辑。彩虹黑洞保留完整时间轴，共用时间与变换数据，透镜强度归零后跳过无效合成。旧的混合 WebGPU 路径仍需合成主体，继续保留。实验室三者的节点核心不代表完整案例已迁移。

## 画面对照

基线为第二阶段完成后冻结的正式构建，候选为本轮正式构建。实验室另在同一候选构建内比较 A/B/C。固定 960 × 540、DPR 1、同机位和采样时刻，全馆及交互路径使用种子 93716，粒子和黑洞用各自可重放的捕获接口。整图分数为 `100 × (1 − MAE(RGBA8)/255)`，中央三分之一宽、二分之一高及底部三分之一另算 RGB。差分图把 RGB 绝对差放大 8 倍。下表为各列最低分，未测区域用横线标出。

| 样本与证据 | 整图 | 中央 | 地面 |
|---|---:|---:|---:|
| [默认 A，203 个画布](gallery.json) | 99.998989% | 99.994809% | — |
| [正式 PBR，B 对 A，5 组](shared-shadow/routes/scores.json) | 99.941189% | 99.830598% | 99.948682% |
| [正式 PBR，C 对 A，5 组](shared-shadow/routes/scores.json) | 99.941119% | 99.831135% | 99.944975% |
| 网格粒子每条 201 帧，[A](particles/A/cycle.json) · [B](particles/B/cycle.json) · [C](particles/C/cycle.json) 对旧 A | 99.871223% | 99.675209% | — |
| [彩虹黑洞 A，201 帧加 8 个尺寸极值](rainbow/gallery.json) | 99.999984% | — | — |
| [反射、水面、草地、毛发和两项 Unity 效果，96 个观测点](motion/motion.json) | 99.905359% | 99.742706% | 99.755469% |
| [项目展台实验，6 例 × 3 角度 × 2 条对照](lab/scores.json) | 99.78259% | 99.35640% | 99.58554% |

[依赖审计](../dependencies.json)覆盖 405 个源码模块、204 个预览键。隐藏的 `skills:prismatic-black-hole` 验证原有重定向，203 个可绘制案例中 168 个最大通道误差为零，178 个整图分数舍入到六位小数后为 100%。全馆检查每例一个固定画面，完整时间序列仅覆盖表中注明的案例。第一阶段[关闭 HDR 的简化粒子](../results/particles-960-direct-diff-C.png)中央只有 97.11843%，这条组合未启用。

### 局部复核

- [金色样球](shared-shadow/routes/gold-C.png)与[放大差分](shared-shadow/routes/gold-C-diff.png)在轮廓上沿、亮条及镜面边缘有细小差异。[Quinn](shared-shadow/routes/quinn-C.png)保留原地面与倒影。另测蓝色、象牙色、立方体、斜视、粗糙度两端和调色。共享阴影前的[原始分数](routes/scores.json)单独保存。
- [粒子](particles/C/48-after.png)与[差分](particles/C/48-diff.png)的局部差异集中在发光边缘及人物轮廓。保留原捕获镜头的近景裁切。覆盖 400、4,200 和 8,000 粒子、拖尾开关、网格显隐、扩散、生命周期、速度与暂停。[黑洞稳定期](rainbow/gallery-70-after.png)和[爆发期](rainbow/gallery-175-after.png)沿用原构图和地面间距。
- [SSR 默认帧](review/diff-urp-d266159a58a21cd47bc749136d9ecc91.png)只有 3 个像素差值超过 12。[SSPR 低画质原始覆盖图](motion/sspr-diff.png)在接收面边缘有离散差异，局部最差 99.742706%。这个数值不能解读为逐像素一致。另检查恢复合成视图、点击水面、草地前进与右拖转向。

## 工作量与帧时间

计时使用同机 Edge 无头模式、WebGL 的 ANGLE D3D11、960 × 540、DPR 1。各组合在同一浏览器进程内创建三个独立上下文，各首次进入一次再热加载一次。冷页面包含模块载入和自动化调度，未清驱动缓存。每轮先预热 60 帧，再每次推进 1/60 秒并强制重绘 600 帧。静态案例的测量代表连续重绘成本。CPU 统计更新和提交，帧间隔另记。下表为三轮各自分位数的中位数，单位为 ms。

| 正式详情 | 冷 / 热 | 编译提交冷 / 热 | CPU P50 / P95 / P99 | GPU P50 / P95 / P99 | 绘制 / 三角形 |
|---|---:|---:|---:|---:|---:|
| PBR A | 261 / 192 | 0.2 / 0.1 | 0.5 / 0.9 / 1.1 | 2.762 / 3.895 / 4.074 | 14 / 14,990 |
| PBR B | 426 / 296 | 0.4 / 0.2 | 0.6 / 1.4 / 1.8 | 0.153 / 0.392 / 0.614 | 14 / 16,972 |
| PBR C | 755 / 665 | 0.4 / 0.2 | 0.7 / 1.1 / 1.6 | — | 14 / 16,972 |
| 粒子 A | 318 / 238 | 0.3 / 0.1 | 1.3 / 2.9 / 3.7 | 2.813 / 3.934 / 4.444 | 16 / 13,012 |
| 粒子 B | 470 / 359 | 0.2 / 0.4 | 1.4 / 3.1 / 4.8 | 0.160 / 0.374 / 0.494 | 16 / 31,794 |
| 粒子 C | 800 / 740 | 0.5 / 0.4 | 1.4 / 2.3 / 2.8 | — | 16 / 31,794 |

[基线 A](baseline-timings.json)和[候选 A](candidate-timings.json)含十例原始数据，[最终 B](shared-shadow/candidate-B-timings.json)和[最终 C](shared-shadow/candidate-C-timings.json)各含两例。记录浏览器、JS 堆、绘制、三角形、每次启动及各轮分位数。编译提交只计 GL 编译和链接调用或 WebGPU 管线创建调用的同步部分，异步完成时间和首次绘制不能由此推算。WebGL 另测 60 帧计时查询。正式 C 缺少相同口径的整帧 GPU 计时，保留空值。即便同一构建，草地旧 A 的 GPU P50 也从 0.364 到 3.127 ms 波动，新 A 从 0.362 到 3.326 ms。跨轮的 GPU 数字不足以证明后端加速，未锁定频率与系统负载。

- **阴影**。[改动前 B](candidate-B-timings.json)和[改动前 C](candidate-C-timings.json)的 PBR 均为 17 次绘制、21,966 个三角形。主光每帧只标记一次更新后降到 14 次和 16,972 个三角形。粒子维持 16 次，实例面片使三角形多于 GL 点精灵。C 粒子的 CPU P95 在本次采样较低，启动则更慢。PBR 两条现代路径均未赢得 CPU P95。
- **反射与水面**。[SSPR](../../../website/urp/sspr.ts)在有限绘制范围内通过顶点序号生成采样网格。切换低和超高画质分别省去 1.48 MiB、5.93 MiB 的位置数据上传。[反射过滤](../../../website/urp/reflection-filter.ts)在原始覆盖诊断中略过解析与两次模糊，每帧减 3 次绘制，正常合成不变。水面冲击只在高斯有效范围内求值。默认 SSPR 的 CPU P95 从 1.6 到 1.5 ms，SSR 从 1.0 到 1.2 ms，湿地维持 0.6 ms。
- **草地与毛发**。草地用实例属性更新范围上传变化的矩阵，保留密度、风浪与远景。毛发只更新所需的表面数据。[运动脚本](../../../tools/detail-motion.py)每例 12 次观测，每次推进 8 帧，首段计入加载。WebGL 全页 `bufferSubData` 累计量分别从 2.78 MiB 到 982.98 KiB、28.14 到 16.88 MiB，下降 65.5% 和 40.0%。这是传输量。草地的 CPU P95 从 0.9 到 1.1 ms，毛发维持 0.8 ms。
- **资源与 Compute**。[生命周期](lifecycle/lifecycle.json)验证了 A 同尺寸颜色与深度附件从新建 2 张到新增 0 张、模板切换、独立参考输出、超限拒绝与异常后恢复。项目展台实验页每个后端轮换 30 次，B/C 每隔 6 次记录到 4 个几何、17 张纹理，Three.js 统计约 26.34 MiB。该数字不含驱动、页面或所有缓存。[Quinn 出生采样实验](compute.json)分别以 4,200 和 8,000 粒子运行 3 × 600 帧。402,600 次对照，出生序号完全相同，位置和法线最大误差均小于 2.4 × 10⁻⁷。每帧姿势输入约 180.07 KiB，GPU 正计时每轮仅 1 至 8 个。CPU 更新 P95 约 0.1 ms，Compute 提交约 0.2 ms，保留 CPU 出生采样。

## 验收、限制和回滚

- [正式页交互](interaction/checks.json)在 1440 × 900 测试参数、撤销、重置、刷新、模型快切和调整尺寸，PBR 每个现代后端连续切换 30 次预设，各例每条路径切换 6 次模型，维持同一画布。[PBR 性能面板](interaction/pbr-C.png) · [粒子性能面板](interaction/particles-B.png)。[恢复结果](recovery/recovery.json)另测旧黑洞链接、编辑后恢复及原型每后端 100 次切换。WebGL 使用浏览器扩展触发上下文丢失，WebGPU 只注入丢失通知，没有重置物理显卡。320 × 568、375 × 667、390 × 844 为触控和减少动态效果模拟，见[窄屏](interaction/touch-320.png)。未验证真实手机、跨厂商驱动、持续功耗或长时间运行。
- 构建、134 项 Node 与 2 项 Python 单元检查、目录、Unity、社区、576 条双语说明和 28 个 ZIP 提示词通过。另测 SSR、SSPR、连续转动、漫游、预览租约和性能面板。常规 [ZIP 检查](../../../tools/verify-reproduction.py)覆盖 10 个实际下载、旧格式、本地材质贴图和参考图，检查文件、状态及部分截图。使用本机依赖在独立目录运行。
- [试用路径导出](replay/scores.json)在 Edge 1280 × 840、DPR 1 下分别从 B/C 下载两例，隔离站点请求后用 A 重放。验证参数、模型、材质、灯光换算及清单。主光和补光倍率由原展台展开成完整灯组。1204 × 673 的画布区域截图包括悬浮控件，最低整图 RGB 相似度 99.908365%，中央 99.875829%。[粒子差分](replay/particles-C-diff.png)右上角还有诊断工具显示差异。独立交付和复制提示词不锁定当前设备。
- **回滚**。个人链接删除 `pipeline` 即可。按案例从 [detail-route.ts](../../../website/rendering/detail-route.ts) 撤下许可即可停用两条试用路径，保留参数键、预设和链接解析。A 的草地、毛发、水面、反射、Unity 和黑洞优化可按模块分别回退，在同一基线上复跑对应运动和全馆检查。共享展台改动前先冻结现有构建。新增试用必须核实真实后端、固定画面与局部差分、动画和参数范围、旧链接与源码交付。任一项未通过时保留该案例原有默认值。

## 复跑

在仓库根目录运行。准备 Node、项目依赖、Python、Playwright、Pillow、NumPy 和 Edge。用两个独立生产预览服务分别托管改动前和改动后构建，另起一个当前源码的 Vite 开发服务供生命周期和 Compute 测试。下例为本轮端口，按实际服务修改。使用新的输出目录保留历史结果，性能采样期间避免同时运行其他 GPU 测试。

```powershell
$old = 'http://127.0.0.1:5329/GameDev-AI/'
$new = 'http://127.0.0.1:5331/GameDev-AI/'
$dev = 'http://127.0.0.1:5330/GameDev-AI/'
$out = 'Temp/render-check'
node tools/render-audit.mjs
npm run test:properties:unit
python tools/verify-studio-matrix.py baseline $old --root "$out/matrix" --out $out
python tools/verify-studio-matrix.py candidate $new --root "$out/matrix" --out $out
python tools/detail-motion.py $old $new "$out/motion"
python tools/detail-routes.py $new --out "$out/routes"
python tools/detail-interactions.py $new "$out/interaction"
python tools/render-gallery-compare.py $old $new "$out/rainbow"
foreach ($route in 'A','B','C') {
  python tools/studio-particles.py $old $new "$out/particles/$route" $route
}
python tools/studio-nodes.py $new --out "$out/lab"
python tools/studio-lifecycle.py $dev "$out/lifecycle"
python tools/render-recovery.py $new "$out/recovery"
python tools/verify-reproduction.py $new
python tools/detail-replay.py $new "$out/replay"
python tools/studio-compute.py $dev $out
python tools/studio-benchmark.py baseline $old --out $out
python tools/studio-benchmark.py candidate $new --out $out
foreach ($route in 'B','C') {
  python tools/studio-benchmark.py candidate $new --case studio --case particles --route $route --out $out
}
```
