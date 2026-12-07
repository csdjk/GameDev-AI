# 效果馆中的 LearnUnityShader

[在效果馆浏览](https://csdjk.github.io/GameDev-AI/?lang=zh&collection=unity#catalog)可查看原工程的 162 个场景。切换类型可查看 260 个 ShaderLab 和 10 个 Compute 程序。每一项都有固定链接、源文件路径和双语复现提示词。同名场景分别使用各自的 Unity GUID。

## 使用

选择原场景后，可以拖动环绕、滚轮或双指缩放，并用「复位镜头」回到展台默认机位。「对照 Unity」并排显示 Unity 编辑器实拍。具备 Play 参考的场景可切换到加载后的第八帧，模拟以每秒 30 帧运行。对于模型绘制和预制体布置实验，可切换「观察」「绘制」或「布置」模式；选择「擦除」去掉笔迹或对象。材质滑杆会更新可复制提示词中的参数。参数名沿用原 ShaderLab。

LearnUnityShader、LearnURP 和精选材质共用效果馆的摄影棚、透视镜头与半透明棋盘地板。独立材质用曲面展示，模拟和屏幕处理使用各自需要的演示对象。有原始参考的案例可以点击「对照 Unity」。左侧的 Three.js 使用导出的 Unity 相机投影、朝向和原场景灯光，右侧是 Unity 编辑器实拍。切换「打开场景」或「运行第 8 帧」可同步两边的时刻，点击「重置为参考帧」可在调参后重做对照。再次点击「对照 Unity」返回效果馆展台。复制提示词会带上当前参数、效果做法和画面验收条件。

[同馆的 LearnURP 案例](https://csdjk.github.io/GameDev-AI/?collection=urp&lang=zh#catalog)包含 58 个场景、96 个 ShaderLab、5 个 Compute 与 4 个 Shader Graph。清单按 Unity GUID 关联到已固定版本的源文件，包含场景模板、调试视图和独立渲染通道。160 项来自作者的案例和程序，另外 3 项是随工程提供的 URP 示例和噪声插件示例。清单涵盖 Assets 下四种类型的全部文件，Packages 下的引擎实现作为依赖。浏览器以 WebGL2 实现渲染和数据处理，示例模型与纹理可由程序生成。

## 本机完整版

在项目根目录运行：

```powershell
npm ci
npm run dev
```

打开终端打印的地址，在项目首页进入「效果馆」，按来源或关键词筛选。开发服务器和本机生产预览会检查 `Temp/unity-assets/gallery-covers/pack.json`。如果本地完整导出、案例索引和公开版封面批次都与记录一致，就配套使用完整素材和本地封面。首次安装或缓存过期时，网站使用公开素材与对应的公开封面。如完整导出在其他位置，可在启动前设置 `$env:UNITY_ASSETS_DIR`。完整目录含原模型、纹理、骨骼、粒子、相机参考图和运行参考图，网页只请求当前实验需要的数据。公开版的资源清单和原作者署名随项目发布。[资源来源与许可](../tools/unity-assets/CREDITS.md) · [着色器署名](../website/public/unity-shader-notices.md)

## 重建与验证

使用源工程记录的 Unity 2021.3.11f1。导出工具在单独的工程副本中运行。原工程、材质、贴图及场景文件可继续用于 Unity 开发。[场景导出命令](../tools/unity-assets/README.md)

```powershell
python tools/unity-index.py ../LearnUnityShader
node tools/check-unity.mjs
npm run build
```

场景索引跟随 Unity 的序列化引用和脚本中可解析的 Shader.Find 调用。着色程序保留材质默认值、关键词变体和多 Pass 顺序。浏览器使用 WebGL2。为几何生成、曲面细分及缓冲区读取编写了相应的网格或纹理实现。计算案例提供可独立运行的浏览器计算路径。细分、阴影采样、随机粒子、物理积分和屏幕空间效果的一致性可逐场对照。[完整案例表](unity-migration-inventory.csv)

要重录运行态，先按场景导出说明生成独立工程，然后执行：

```powershell
$env:UNITY_CASE_EXPORT = (Resolve-Path Temp/unity-assets).Path
& 'C:/Program Files/Unity/Hub/Editor/2021.3.11f1/Editor/Unity.exe' -batchmode -force-d3d11 -projectPath (Resolve-Path Temp/unity-archive-editor).Path -executeMethod UnityPlayReferences.Run -logFile (Join-Path (Get-Location) Temp/unity-play.log) | Out-Null
python tools/unity-play-index.py --log Temp/unity-play.log
```

为实时画面做回归时，启动网站，用安装了 Playwright Chromium、Pillow 和 NumPy 的 Python 环境运行 `python tools/verify-unity.py http://127.0.0.1:5173/GameDev-AI/`。工具会为每个场景打开真实浏览器、记录控制台错误、保存 Three.js 画面，并计算与已有 Unity 参考图的画面差异。展台与历史相机的取景、灯光和地板会影响这些数值。运行期生成的实例、粒子或笔迹还可通过页面上的 Play 参考和交互检查。运行时参考用同一命令加上 --phase play。

卡片封面取自普通详情入口的默认镜头、参数和第一帧。精选卡片的悬停视频从同一帧继续播放。重新拍摄需要 Playwright Chromium、Pillow 和 FFmpeg。在 PowerShell 中启动公开版生产预览：

```powershell
$env:UNITY_ASSET_PROFILE = 'public'
npm run build
npm run preview -- --port 4895
```

在另一个终端运行 `python tools/capture-effect-covers.py http://127.0.0.1:4895/GameDev-AI/`。工具会检测缺失预览、着色器编译错误和全色空帧。加入 `--verify` 可将每张封面与浏览器重载后的实际像素比对。公开版全部 Unity 封面的内容哈希记录在 `website/public/effect-covers/revision.json`。

本机完整导出使用独立的封面缓存。用 `$env:UNITY_ASSET_PROFILE = 'capture-local'` 启动生产预览，再在另一个终端运行 `python tools/capture-effect-covers.py http://127.0.0.1:4895/GameDev-AI/ --local-assets Temp/unity-assets`。工具会为显示资源有差异的场景及关联程序另拍封面，保存在该导出的 `gallery-covers/`。对于单独修改过的本地水墨演示，使用 `--local-ink .` 从该工作副本正在运行的页面录制私有封面与悬停视频。拍摄后停止预览，在预览终端运行 `Remove-Item Env:UNITY_ASSET_PROFILE`，按日常方式启动项目即可自动选择配套资源。

构建后可运行 `node tools/check-effect-briefs.mjs --archives` 检查双语提示词、参数同步和下载包。

本次修复的验证范围、逐项结果和已知差异见[效果还原跑测](verification/gallery-fidelity.md)。

以下为迁移到统一摄影棚前、使用原机位时的历史对照。旧版查看器在本机完整资源与公开资源上分别完成 162/162 个浏览器实绘。以 0–1 的 RGB 计算，162 组编辑器参考帧的 MAE 中位数为 0.0212，SSIM 中位数为 0.9204。另有 161 组 Play 第八帧参考，MAE 中位数为 0.0222，SSIM 中位数为 0.9164。各场景的具体值见下表。ShaderToy 体积雾偏暗，部分阴影、反射和运行期随机布局仍有差异。

[逐场运行与差异记录](verification/unity-studies.csv) · [Unity 与 Three.js 同机位画面对照](verification/unity-studies.jpg)
