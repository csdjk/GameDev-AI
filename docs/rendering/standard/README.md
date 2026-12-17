# 199 个公开案例的渲染标准化

2026-12-16 · 基线为 41e2e849 加本轮开始时的工作区改动。Three.js 0.187.0，Windows，Edge 159，RTX 4070 Ti。

[逐例技术选型](cases.md) · [依赖与程序](../dependencies.json) · [画面与参数](gallery.json) · [绘制与释放](ownership.json) · [节点材质差分](patterns/scores.json) · [交互](interaction/checks.json) · [离线回放](replay/scores.json)

## 最终验收

- `npm run build` 通过。`PROPERTY_SEED=20261209` 的 `npm test` 最终整套通过，覆盖 137 项 Node 单测、2 项 Python 单测、35 个浏览器测试脚本和只读编辑器验证。浏览器套件使用本机生产预览。草海竞态的首次失败和修复前后复测记录保存在本机 `Temp/standard-browser-final.log`、`Temp/standard-meadow-delayed-{before,after}.log` 与 `Temp/standard-npm-final.log`。
- `node tools/render-standard.mjs --strict --files` 检查 199 组 A、5 组 B 和 5 组 C，合计 209 组正式路径，376,200 个计时帧，未计预热和单独的 GPU 采样。199 个 A 案例各有三轮有效的 WebGL2 GPU 查询，合计 35,820 个样本。
- 全馆 995 对基本画面和 5,712 对长时、拖动与端点画面均过 98%。199/199 通过参数历史和分享重开检查，199/199 独立包下载与本地隔离回放通过。另有 10 组 B/C 导出的 A 路径兼容回放。
- 分批留证。先冻结全馆默认路径计时，再单测索引毛发。显式聚焦和鼠标解锁修正没有更换渲染算法。聚焦后重新核对全馆五帧矩阵，最后重测受影响的毛发、公开草海、树林预设、旧金秋及相关包。全馆测试共用固定种子和设备，但各阶段没有假定操作系统与驱动缓存相同。
- 桌面试用仅限正式验证的五个案例。194 个其余公开案例保留已比对的专用或兼容实现。移动端是兼容路径和浏览器触摸模拟，未覆盖物理手机、其他厂商 GPU 或真实的设备复位。

## 覆盖与结论

| 口径 | 结果 |
|---|---|
| 公开卡片 | 199，含 Unity Built-in 130、URP 48、Skills 21。L2 26、L3 39、L4 134 |
| 注册表 | 204 键，含公开 199、隐藏 Unity 回放 3、树林预设入口 1、隐藏技能跳转 1 |
| 资源追踪 | 203 个可播放键加旧金秋的 Unity 链接。每页观察到一台 WebGLRenderer，退出各释放一次，未观察到未释放的绘制目标 |
| 兼容路径 | 旧版 Unity 继续使用源程序、材质编辑、多通道和诊断。草海只展示一张卡，树林和金秋保留原入口能力。独立示例由自己的宿主运行 |
| 路径决策 | 公开默认仍为 A。五例可在桌面指定 B 或 C。其余保留教学算法与源材质，未据此推断 TSL 更快或所有案例均已改写 |

### 公开卡片直接依赖

在注册键关联的源码、原始通道记录和可达模块中按案例去重。同一卡片可命中多列。通用展台依赖另列，着色器档案缺项和分支选择会影响静态统计，实际提交的材质类型及次数见 [运行追踪](ownership.json)。

| ShaderMaterial | RawShaderMaterial | onBeforeCompile | WebGLRenderTarget | 深度 | 反射 | 后处理 | WebGL 上下文调用 | 直接 WebGPU 调用 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 57 | 129 | 7 | 20 | 24 | 43 | 36 | 5 | 1 |

只有彩虹黑洞的兼容路径直接创建额外图形上下文。读取公共渲染器已有上下文不会创建新实例。公共后端提供的五个节点试用案例另计。兼容层保留原有的显式多通道顺序、诊断分支及材质编辑。后续若切换单例，必须同时复测教学输入与对应的专用通道。

### 从基线到当前架构

```mermaid
flowchart TD
  old[基线] --> entry[详情 / Unity viewer / 水墨]
  entry --> current[已有共享 runtime 与 studio]
  entry --> legacy[各自的生命周期与布局约定]
  legacy --> oldfx[GLSL / Unity pass / 专用场景]
  current --> three[Three.js WebGLRenderer]
  current --> trial[首批两例桌面节点试用]
```

```mermaid
flowchart TD
  card[同一张卡与旧链接] --> policy[detail-route 检查设备和展台设置]
  policy --> A[A WebGLRenderer]
  policy --> B[B WebGPURenderer forceWebGL]
  policy --> C[C WebGPURenderer WebGPU]
  A & B & C --> lease[preview-runtime 维护画布、尺寸、帧和设备生命周期]
  lease --> stage[studio 或 node-stage 管理灯光、地面、阴影、反射和输出]
  stage --> camera[布局、取景与裁剪]
  camera --> contract[EffectLifecycle 和 PreviewEffect]
  contract --> ordinary[原生技能与 URP 效果]
  contract --> adapted[Unity 编辑和动画适配]
  lease --> independent[水墨独立时间轴与草海漫游]
  params[参数历史、预设、分享和复现包] --> contract
```

- 宿主保留相机、控制器、渲染器和最终输出的所有权。B/C 通过 Three.js 的节点展台合成，A 保留现有深度、历史、反射和 HDR 组合。旧彩虹黑洞显式 WebGPU 链接仍走原生桥接，不计入 C。
- 普通效果用 `set/update/dispose`。Unity 的 `EffectLifecycle<Edit, boolean>` 接受原编辑记录，并返回是否暂停参数驱动动画。原生多通道仍由 viewer 排序，先解除几何替换，再销毁原始对象。水墨使用独立时间轴，草海保留手势、脚印、角色与相机。
- `presentationKind` 汇合显式布局与旧场景约定。按实测公开入口，接地 127、悬浮 12、贴地 10、全屏 46、独立 4。描述符的 motion 给裁剪，framing 给取景。固定 supportY 时只按可见对象布置展台，避免拖尾改变地砖、阴影和取景。旧案例的布局分类不能单独证明动画包围盒覆盖完整周期。
- 共用模型保留原来的动画采样和毛发外扩。粒子根据寿命、速度项、风项和散射上限扩张运动包围盒，取景仍沿用模型加 0.38。静态姿态复用采样。B/C 的粒子和拖尾共享实例属性，A 使用点和独立实例视图。属性更新合并为连续区间，保留拖尾隐藏过程中的待上传数据。参见 [BufferAttribute](https://threejs.org/docs/pages/BufferAttribute.html)。
- 页面已退出时返回的资源立即释放，单项清理失败会继续清理其他持有物并禁止复用失败的租约。URP 构造失败也会注销已获取资源。Three.js 内部阴影深度材质、VSM 两趟滤波和全屏三角形，以及精灵内部四边形、缓存 Quinn 的共享几何体不由单个效果释放。
- 源依赖按 AST、Unity 源程序和 URP 分支统计。运行记录来自实际 renderBufferDirect、setRenderTarget 和 dispose 事件。内部阴影、展台和后处理也会出现在实测列中。Particle 与 OutlineTools 的部分原档记录仍有缺项。恢复旧版金秋、树林的兼容路径不能增加公开卡片数。

## 试用与实测

同一详情链接附加 `&pipeline=B` 或 `&pipeline=C`。无指定值、触屏或未支持的展台组合继续使用 A。查看性能面板或画布的 `data-renderer-route` 确认实际后端。B 强制 WebGL2，C 必须在初始化后核实 WebGPU。参见 [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html)。

| 原效果 | 节点实现与复用边界 | 证据 |
|---|---|---|
| [六边形网格](http://localhost:5189/GameDev-AI/effects/?case=eb3abc17cec24d04f89f46b1732968cf&collection=urp&lang=zh&pipeline=C) | 两组交错格点、切线倒角、屏幕导数。保留原 hash 和蓝色沟槽 | [A](patterns/hex-A.png) · [C](patterns/hex-C.png) · [差分](patterns/hex-C-diff.png) |
| [卡通漫反射](http://localhost:5189/GameDev-AI/effects/?case=311d4afec92843c40b741fde59fb965d&collection=urp&lang=zh&pipeline=C) | 法线分段、内线、高光，保留原变体 2 的光照教学 | [A](patterns/bands-A.png) · [C](patterns/bands-C.png) · [差分](patterns/bands-C-diff.png) |
| [Bayer](http://localhost:5189/GameDev-AI/effects/?case=609e5b049b26f504782c421a77a64493&collection=urp&lang=zh&pipeline=C) | 八级灰阶，原 4×4 矩阵。按实际目标高度转换左下角像素相位 | [A](patterns/dither-A.png) · [C](patterns/dither-C.png) · [差分](patterns/dither-C-diff.png) |
| PBR | 物理材质、模型和预设共用，去掉替换前的三套球体网格 | [五组机位与预设](pbr/scores.json) |
| 网格粒子 | 网格面积采样、出生姿态与拖尾共享，C 用实例四边形实现可变点径 | [A](particles-A/cycle.json) · [B](particles-B/cycle.json) · [C](particles-C/cycle.json) |

三个新增案例合计 12 组默认、极值、不同角度和 Quinn 画面，每组正式 A/B/C 各一帧。整图最低 99.944567%，局部最低 99.839356%。人工复看六边形的边缘和地面反射、卡通高光边界、Bayer 三行点阵与灰阶间隔。可见差分集中在轮廓像素和展台亮度细微变化。SSR 及深度边缘保留单独检查，放大差分不是原始画面。

全馆使用 960×540、DPR 1、固定种子 93716 和虚拟 RAF。对每个案例依次检查初始五步、推进 18 步、鼠标拖动及第一个可用效果滑杆的最小值和最大值。步长与位置见 [采集程序](../../../tools/verify-studio-matrix.py)。计算 RGB 各通道绝对差均值，得分为 100 × (1 − MAE/255)。取整图、中心、下三分之一和 4×4 分块的最低值。995 组公开对照在整图、中心、底部与局部的最低值依次为 99.995278%、99.981454%、99.995730% 和 99.968397%。固定区域无法隔离每个透明像素，峰值另存。

完整 PNG 在本机 `Temp/standard-matrix/{baseline,candidate,diff}/`，名称为可选的 `motion-`、`orbit-`、`min-`、`max-` 加上把键中冒号替换成短横线后的文件名和 `.png`。差分显示放大 8 倍并截断。典型截图和原始 JSON 在本目录。额外核对 [八例运动与输入](motion/motion.json)、[黑洞 209 个时刻和尺度](rainbow/gallery.json)、[独立资源切换](lifecycle.json) 和 [恢复测试](recovery.json)。五个试用案例各两种后端的独立包均在隔离目录以 A 重播，最低局部 99.875829%。

WebGL 通过 WEBGL_lose_context 触发，WebGPU 通过注入丢失通知模拟。触摸、暗色和减少动态效果由浏览器模拟。跨厂商显卡、实际设备复位、物理手机以及每种自定义素材未在本机核验。Compute 只作为[对照实验](compute.json)，CPU 仍是默认。WebGPU 时间戳有效样本稀少，不据此推算端到端收益。

### 长时对照与局部复核

199 个公开键合计 5,712 对序列画面。其中包括 2,388 个时间采样、398 个拖动结果和 1,463 个滑杆的两端。140 个页面有启用的暂停与继续操作，另 59 个页面未提供该操作。所有滑杆都有不同的最小与最大读数。动画中的消融、翻书、瓶内液体等会主动更新数值，端点复原使用操作前的读数。撤销、重置和分享测试另行执行。没有把读数改变视为所有像素必然改变。

| 最低的两个局部对照 | 得分 | 人工复核 |
|---|---:|---|
| [泳池原图](review/pool-baseline.png) · [新图](review/pool-candidate.png) · [差分](review/pool-diff.png) | 99.863524% | 变化集中于水面反射波峰。池沿、受光物体及物体倒影位置稳定 |
| [深度边缘光原图](review/rim-baseline.png) · [新图](review/rim-candidate.png) · [差分](review/rim-diff.png) | 99.950912% | 交叠轮廓处有零星差异，主体形状与地面保留 |

独立包验证使用实际下载的归档和单独的临时工作目录。场景文件按清单检查哈希，重放时禁止请求原站。共享依赖来自本地安装，未对每份归档重新联网安装依赖。

## 性能与选择

[性能对照与全馆分位数](performance.md) · [全馆 A 原始记录](gallery-candidate-timings.json) · [原 A](baseline-timings.json) · [当前 A](candidate-timings.json) · [B](candidate-B-timings.json) · [C](candidate-C-timings.json)

- 网格粒子默认 A 的缓冲上传中位数从 306.63 KiB 降到 297.89 KiB。CPU P95 三轮中位数由 1.8 ms 变为 2.4 ms，P99 由 3.2 ms 变为 3.7 ms。保留缩减上传的实现，不宣称稳定提升帧率。B/C 使用共享实例属性，中位数为 274.05 KiB。三条路径的粒子中心最低分依次为 99.999992%、99.678139%、99.675209%。
- 卡通漫反射的 CPU P95 在 A/B/C 分别为 0.8、0.9、1.3 ms。B/C 能复用节点材质，当前实测未提供全馆自动切换的依据。不同轮次启动和 GPU 计时波动较大，未锁显卡频率。不能将单次差值视作某个着色器的净收益。
- Compute 保留为原型。位置与法线误差、出生索引、输出及姿态缓冲字节数见独立实验。尚未证明将已在 CPU 上计算的姿态回传 GPU 后能改善正式帧时间。
- 反射、深度和历史缓冲继续由已有通道维护。保留 SSR、SSPR 与水面原有诊断视图，避免直接替换为平面镜。没有将原型黑洞或菲涅尔的成绩当作正式 C 的成绩。更早的关闭 HDR 粒子实验不能用于证明正式 HDR 路径的结果。

### 表面毛发

全馆扫描定位到 `Geometry_hair`。源三角形的三条边各自形成一面，原来同一个面片为三面写 9 个顶点。改为 Three.js BufferGeometry 索引，复用三个角点和一个尖端。不同源面仍然拥有各自的面法线、随机值和 UV。只在容量变化时生成索引，顶点数大于 65,535 时使用 32 位。合并后顶点顺序与三角形绕序由单测逐项检查。

- 该分支在公开卡片中只被表面毛发使用。全馆计时结束后用相同设备、视口、种子和三轮各 600 帧单独对照。[原记录](indexed/gallery-baseline-timings.json)与[新记录](indexed/gallery-candidate-timings.json)均为每帧 14 次绘制、116,996 个三角形。缓冲上传中位数由 2.68 MiB 降至 1.19 MiB，降幅 55.56%。CPU P50/P95/P99 由 10.7/11.5/12.6 ms 变为 7.1/7.7/7.9 ms。GPU 独立样本的 P95 三轮中位数由 3.08 ms 变为 2.67 ms。
- [40 秒原图](indexed/hair-baseline.png) · [索引版](indexed/hair-candidate.png) · [差分](indexed/hair-diff.png)。人工复核尖端、脚部和地面，索引改造后的 22 组画面最低 99.999782%，加入显式聚焦后复测同一批画面最低 99.999891%。
- 原入口把长度拉到 20 时镜头会在位移范围内。[保留原镜头](indexed/hair-960-max.png)。调参不强迫镜头跳走。主动点「聚焦主体」时，按当前动画包围球、毛发长度和较小的视场角把相机移出范围。默认视图与旧链接仍按原参数打开。[横屏聚焦](indexed/hair-960-focus.png) · [竖屏聚焦](indexed/hair-390-focus.png) · [分享回读与机位](indexed/focus.json)。这是极端参数下主动聚焦的行为修复，未用它代替原机位的 98% 检查。
- 两次[粒子与反射复测](performance.md)保留原始测量的波动。[复测原 A](repeat/baseline-timings.json)和[复测新 A](repeat/candidate-timings.json)的粒子 CPU P95 均为 2.0 ms，SSPR 从 1.5 变为 1.4 ms，SSR 从 1.4 变为 1.3 ms。结合首轮结果，时延差异不足以支持进一步替换。

### 静态模型的缓冲上传

Three.js r187 的 `BufferGeometry.copy` 保留属性的 usage。`renderers/common/Attributes.js` 会更新版本变化或标为 DynamicDrawUsage 的属性。模型切换原先把所有位置、法线、切线都改成动态。现在保留源属性的用途。Quinn 采样器仍使用动态属性，静态模型只在更换数据时更新。自动化测试反复切换模型并检查三种属性和拓扑。复测保留了相同参数、光照、模型和轮次，未合并不同构建的样本。

| 每帧上传中位数 | B 调整前 | B 调整后 | C 调整前 | C 调整后 |
|---|---:|---:|---:|---:|
| 六边形 | 215.71 KiB | 0 B | 215.71 KiB | 0 B |
| 卡通漫反射 | 156.15 KiB | 0 B | 156.15 KiB | 0 B |
| PBR | 156.15 KiB | 0 B | 156.15 KiB | 0 B |
| Bayer | 84.91 KiB | 512 B | 84.91 KiB | 512 B |
| 粒子 | 274.05 KiB | 274.05 KiB | 274.05 KiB | 274.05 KiB |

[调整前 B](before-usage/candidate-B-timings.json) · [调整前 C](before-usage/candidate-C-timings.json)。上传量仅含被探针捕获的缓冲写入，不包含贴图上传。未把 Bayer 剩余的写入归因于单一对象。

### 原有问题和验证范围

- 在修改前的构建上也能复现窄屏工具栏换行。320×568、DPR 1、Edge 触摸模拟、深色、减少动态效果下，白平衡图像列表第一行和工具按钮有重叠。使用现有工具栏实测高度定位列表后，首行按钮中心的命中目标从效果说明变为图片选项。两次列表顶部坐标分别为 253 和 301，工具栏底部为 295。见[调整前](picker/before.png)和[调整后](picker/after.png)。320、375、390 像素宽均实际点选模型与图片，检查了滑杆回显和静态页停止绘制。
- 草海点 Esc 后立即斜跑的竞态在整套浏览器回归中首次出现。在修复前构建中拦截一次原生解锁通知，延迟到新方向键按下时再分发，可稳定重现位移归零。原先 `release()` 在显式退出和原生通知中会执行两次。现在显式退出时就注销本次锁定，外部解锁时仍会取消输入。复查 URP 草海和旧版 Unity 金秋的移动方向、足迹、点燃、角色切换、鼠标控制与再次进入。该问题没有证据表明由节点材质改动引入。
- 旧浏览器测试引用已移除案例、既往参数分组、旧图片默认值和已更换的预取资源。按在用页面修改用例，保留重定向、材质编辑、撤销、控件尺寸、点击命中、默认值和加载时序的验证。泳池检查八个分组的逐组行数。旧移除记录未转为新增卡片。
- [参数与链接回读](controls.json)覆盖每个案例的一个可用滑杆、Ctrl+Z、重置与真实分享按钮生成的链接。测试替代剪贴板写入，重新访问并读取相同控件。未发送到外部服务。
- [长时对照](sequences.json)按 20 Hz 推进 40 秒，在 0、1、2、3、4、6、8、10、12、20、30、40 秒取样。另测两次不同方向的拖动，检查播放按钮可用时的暂停与恢复，依次把可编辑效果滑杆设到最小和最大再复原。未启用的控件记为 null。每组基线及新画面保存在本机 `Temp/standard-sequence/<键中冒号换成短横线>/{baseline,candidate}`。只对字节有差异的 PNG 写出放大 8 倍的差分和分区得分。
- 40 秒覆盖每秒 0.16 弧度的自动转台一周、镜面摆动和已知默认消融与翻书周期。实际以每个案例的运动方式为准，静态页允许跳过重绘。拖动可能触发专属交互。无周期模拟、任意自定义模型和所有参数的笛卡尔积无法由有限采样穷尽。透视相机检查有限矩阵和有效近远平面，不能代替着色器全部位移的数学证明。
- [独立包记录](kits.json)按公开键下载并校验来源、提示词、场景摘要和原始参数，在临时目录启动项目入口并回读效果和设置。复用本机安装的依赖，拦截外站请求，不代表已在无依赖的新电脑上执行安装。

## 重跑

从仓库根目录运行。基线与候选必须使用同版本依赖，分别从改动前后的代码构建。重跑时用新的输出目录，保留已冻结的证据。命令中的端口对应本轮两个隔离服务器。

```powershell
# 修改前。先保留当前工作区，再构建基线并单独启动预览。
npm run build -- --outDir ../Temp/standard-baseline-dist
node --input-type=module -e "import {preview} from 'vite'; const s=await preview({configFile:false,base:'/GameDev-AI/',build:{outDir:'Temp/standard-baseline-dist'},preview:{host:'127.0.0.1',port:5340,strictPort:true}});s.printUrls()"
# 修改完成后，另开终端构建候选，并单独启动预览。
npm run build
node --input-type=module -e "import {preview} from 'vite'; const s=await preview({configFile:false,base:'/GameDev-AI/',build:{outDir:'dist'},preview:{host:'127.0.0.1',port:5343,strictPort:true}});s.printUrls()"
```

```powershell
$original = 'http://127.0.0.1:5340/GameDev-AI/'
$candidate = 'http://127.0.0.1:5343/GameDev-AI/'
$out = 'docs/rendering/standard'
node tools/render-audit.mjs
python tools/verify-studio-matrix.py baseline $original --extended --root Temp/standard-matrix --out $out
python tools/verify-studio-matrix.py candidate $candidate --extended --root Temp/standard-matrix --out $out
python tools/verify-render-ownership.py $candidate
python tools/verify-render-controls.py $candidate
python tools/verify-render-sequence.py $original $candidate
python tools/verify-render-kits.py $candidate
python tools/verify-hair-focus.py $candidate
python tools/detail-motion.py $original $candidate "$out/motion"
python tools/detail-routes.py $candidate --patterns --out "$out/patterns"
python tools/detail-routes.py $candidate --out "$out/pbr"
python tools/detail-interactions.py $candidate "$out/interaction"
python tools/detail-replay.py $candidate "$out/replay"
python tools/render-gallery-compare.py $original $candidate "$out/rainbow"
foreach ($r in 'A','B','C') { python tools/studio-particles.py $original $candidate "$out/particles-$r" $r }
python tools/verify-reproduction.py $candidate
python tools/verify-gallery-delivery.py $candidate --log Temp/standard-delivery.jsonl
npm run test:properties:unit
# 单独运行计时，避免同时执行浏览器回归。仅对相同构建复用 --resume。
python tools/studio-benchmark.py baseline $original --out $out
python tools/studio-benchmark.py candidate $candidate --out $out
foreach ($r in 'B','C') { python tools/studio-benchmark.py candidate $candidate --out $out --route $r --case particles --case hex --case bands --case dither --case studio }
python tools/studio-benchmark.py candidate $candidate --out $out --gallery --resume
# 单例性能试验以该次替换前后两次构建为准。$preIndex 指向未应用毛发索引的构建。
$hair = 'unity:0270bc8d0e81d5343813977030af90e4'
python tools/studio-benchmark.py baseline $preIndex --gallery --case $hair --out "$out/indexed"
python tools/studio-benchmark.py candidate $candidate --gallery --case $hair --out "$out/indexed"
python tools/studio-benchmark.py baseline $original --out "$out/repeat" --case particles --case sspr --case ssr
python tools/studio-benchmark.py candidate $candidate --out "$out/repeat" --case particles --case sspr --case ssr
node tools/render-standard.mjs --strict --files
```

## 回滚与保留

本轮未推送或部署。为避免覆盖开始时已有的未提交改动，保留原文件副本于 `Temp/standard-source`，对应反向补丁与 SHA-256 清单位于 `Temp/standard-rollback`。这是本机恢复材料，未写入发布物。应用前检查差异并重新运行 `git apply --check`。用户在此之后的修改也需保留。

| 批次 | 最小恢复范围 | 恢复后检查 |
|---|---|---|
| 节点试用 | 去掉链接中的 pipeline 或暂时从 nodeDetailKeys 移除对应键 | 同一张卡、参数、模型和时间应落在 A |
| patterns | URP 创建与销毁、材质、详情接入、下载清单 | 检查三案例、PBR、旧版链接、预览退出和源码包 |
| particles | 网格粒子的上传、共享和包围盒 | 复测 201 帧、隐藏拖尾后增量恢复、快速切换模型 |
| meadow | mouse-look.ts 与 meadow_roam_browser.py | 检查 Esc 后立即斜跑、失焦和再次进入，避免旧解锁清空新输入 |
| hair | shaders-topology 和 animated-topology 单测 | 验证模型切换、索引容量、毛发位移和上传量 |
| unity | viewer、main、geometry-character、shaders-frame 为一组 | 检查多通道、相机、画布恢复及退出释放 |
| preview | preview-model.ts 和窄屏选择器样式可分别恢复 | 复测静态上传、Quinn 动画和 320 像素的图片点选 |
| host | 其余批次依赖公共接口，最后恢复这一组 | 保留旧入口与共享预览运行时，执行全馆对照 |
| validation | 新增探针与测试独立保存，不随单例回滚自动撤除 | 对照证据与源代码版本，勿将旧结果覆盖新结果 |
