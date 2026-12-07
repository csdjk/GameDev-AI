# LearnUnityShader 实验室

[在线实验室](https://csdjk.github.io/GameDev-AI/unity/?lang=zh) 从原工程的 162 个场景进入。切换类型可查看 260 个 ShaderLab 和 10 个 Compute 程序。每一项都有固定链接、源文件路径和双语复现提示词。同名场景分别使用各自的 Unity GUID。

## 使用

选择原场景后，可以拖动环绕、滚轮或双指缩放，并用「复位镜头」回到原机位。「对照 Unity」并排显示 Unity 编辑器实拍。具备 Play 参考的场景可切换到加载后的第八帧，模拟以每秒 30 帧运行。对于模型绘制和预制体布置实验，可切换「观察」「绘制」或「布置」模式；选择「擦除」去掉笔迹或对象。材质滑杆会更新可复制提示词中的参数。参数名沿用原 ShaderLab。

窗口比较保留原场景的相机、灯光、材质和预览模型。效果馆中的十个精选演示继续使用带半透明棋盘地板的深灰摄影棚。独立 GPU 程序可以选择关联场景或独立预览；独立材质预览以球体和源默认属性为起点。

## 本机完整版

在项目根目录运行：

```powershell
npm ci
npm run dev
```

打开终端打印的地址，在项目首页点「Unity 实验」。开发服务器和本机生产预览（npm run preview）会优先读取本项目的 `Temp/unity-assets/`。如完整导出在其他位置，可在启动前设置 `$env:UNITY_ASSETS_DIR`。完整目录含原模型、纹理、骨骼、粒子、相机参考图和运行参考图，网页只请求当前实验需要的数据。公开版的资源清单和原作者署名随项目发布。[资源来源与许可](../tools/unity-assets/CREDITS.md) · [着色器署名](../website/public/unity-shader-notices.md)

## 重建与验证

使用源工程记录的 Unity 2021.3.11f1。导出工具在单独的工程副本中运行。原工程、材质、贴图及场景文件可继续用于 Unity 开发。[场景导出命令](../tools/unity-assets/README.md)

```powershell
python tools/unity-index.py I:/LiChangLong/LearnUnityShader
node tools/check-unity.mjs
npm run build
```

场景索引跟随 Unity 的序列化引用和脚本中可解析的 Shader.Find 调用。着色程序保留材质默认值、关键词变体和多 Pass 顺序。浏览器使用 WebGL2。为几何生成、曲面细分及缓冲区读取编写了相应的网格或纹理实现。计算案例提供可独立运行的浏览器计算路径。细分、阴影采样、随机粒子、物理积分和屏幕空间效果的一致性可逐场对照。[完整案例表](unity-migration-inventory.csv)

要重录运行态，先按场景导出说明生成独立工程，然后执行：

```powershell
$env:UNITY_CASE_EXPORT = (Resolve-Path Temp/unity-assets).Path
& 'D:/Program Files/Unity 2021.3.11f1/Editor/Unity.exe' -batchmode -force-d3d11 -projectPath (Resolve-Path Temp/unity-archive-editor).Path -executeMethod UnityPlayReferences.Run -logFile (Join-Path (Get-Location) Temp/unity-play.log) | Out-Null
python tools/unity-play-index.py --log Temp/unity-play.log
```

为实时画面做回归时，启动网站，用安装了 Playwright Chromium、Pillow 和 NumPy 的 Python 环境运行 `python tools/verify-unity.py http://127.0.0.1:5173/GameDev-AI/`。工具会为每个场景打开真实浏览器、记录控制台错误、保存 Three.js 画面，并与相同机位的 Unity 参考图计算平均绝对误差和亮度结构相似度。运行期生成的实例、粒子或笔迹还可通过页面上的 Play 参考和交互检查。运行时参考用同一命令加上 --phase play。

本机完整资源与公开资源分别完成 162/162 个浏览器实绘。以 0–1 的 RGB 计算，162 组编辑器参考帧的 MAE 中位数为 0.0212，SSIM 中位数为 0.9204。另有 161 组 Play 第八帧参考，MAE 中位数为 0.0222，SSIM 中位数为 0.9164。各场景的具体值见下表。ShaderToy 体积雾偏暗，部分阴影、反射和运行期随机布局仍有差异。

[逐场运行与差异记录](verification/unity-studies.csv) · [Unity 与 Three.js 同机位画面对照](verification/unity-studies.jpg)
