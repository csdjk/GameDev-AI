# 在 GameDev-AI 中运行和查看移植效果

[效果馆](https://csdjk.github.io/GameDev-AI/?lang=zh#catalog)使用 Three.js 和 WebGL2 展示内置管线、URP 和独立效果。每一项都有固定链接。场景与着色程序用原 Unity GUID 标识，同名案例也能独立访问。

## 预览与复现

选择一个效果后，可以拖动环绕、滚轮或双指缩放，使用「复位镜头」回到默认机位。调整参数后再复制提示词，可以带上当前设置。要复现浏览器画面，请以本项目中的 Three.js 实现、公开资源和效果参数为准。

在项目根目录运行以下命令即可预览。正常启动、构建和访问资料页均无需克隆上游项目，也无需安装 Unity。

```powershell
npm ci
npm run dev
```

## 本地资源与资料页

- `website/public/unity-assets/` 存放公开场景清单、网格、纹理和粒子数据。`website/unity/shaders/`、`website/urp/` 和 `skills/` 包含实际的浏览器实现。
- `website/sources/effect-references.zip` 存放固定版本的场景、Shader、材质和脚本等参考文件。`website/sources/index.json` 将原资源路径关联到本项目的文件。Vite 在开发时按需提供文件，在构建时写入 `dist/effect-sources/`。打开单个链接只会下载对应文件。
- 资料页中的原路径用于说明出处。纹理和网格优先使用已转换的公开版本，一个模型含多个网格时链接到网格清单。Unity 内置包、受限制的第三方资源不会提供上游下载链接。若示例源码不能单独分发，资料页提供本站的 WebGL 程序或 Three.js 实现。
- 原作者的许可与署名继续适用。详见[场景资源署名](../website/public/unity-assets/CREDITS.md)、[着色器署名](../website/public/unity-shader-notices.md)和 [URP 素材清单](../website/urp/assets/SOURCES.md)。各独立效果的原项目和版本记录在对应的 `entry.json` 中。

```powershell
node tools/check-unity.mjs
node tools/check-effect-gallery.mjs
npm run build
```

## 维护者可选步骤

只有更新原工程资料时才需要上游 Git 工作副本。在这些仓库的父目录下准备对应版本，然后在 GameDev-AI 根目录运行 `python tools/archive-effect-sources.py <仓库父目录>`。工具按清单固定的提交读取资料，不会切换分支，生成的归档和索引应一起更新。

如需在维护者电脑上核对私有导出，可显式设置 `$env:UNITY_ASSET_PROFILE = 'local'`。只有本地场景导出与私有封面批次一致时才会使用对应的场景素材；默认开发环境和公开网站均使用库内公开版。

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

为实时画面做回归时，启动网站，用安装了 Playwright Chromium、Pillow 和 NumPy 的 Python 环境运行 `python tools/verify-unity.py http://127.0.0.1:5173/GameDev-AI/`。工具会为每个场景打开真实浏览器、记录控制台错误、保存 Three.js 画面，并计算与已有 Unity 参考图的画面差异。展台与历史相机的取景、灯光和地板会影响这些数值。运行期生成的实例、粒子或笔迹可以在预览中交互检查。运行时参考用同一命令加上 --phase play。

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
