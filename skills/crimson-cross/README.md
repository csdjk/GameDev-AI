# 赤月裂斩

Quinn 回身藏锋，左手结剑诀，转身压低重心后出剑。正反两次横扫接腾空上挑，最后落地重斩。整套动作循环 4.2 秒。

## 预览

下载源码包后，进入解压后的 `crimson-cross` 目录，使用 Node.js 22.12 或更高版本运行示例。

```powershell
npm install
npm run dev
```

用 `npm run build` 构建，运行 `npm run preview` 查看构建结果。输入 `node export.mjs CrimsonCross.glb` 导出骨骼动画。模型来源和使用条件见包内的 `examples/public/models/Quinn-SOURCE.md`。

在 GameDev-AI 仓库中开发时，从仓库根目录启动示例。

```powershell
node node_modules/vite/bin/vite.js --config skills/crimson-cross/vite.config.mjs
```

| 操作 | 结果 |
| --- | --- |
| 点击画面或按空格 | 暂停或继续 |
| 左右方向键 | 暂停并前后移动一帧，每帧 1/60 秒 |
| 拖动画面 | 环绕角色查看动作 |
| 滚轮或双指捏合 | 调整远近 |
| V | 在跟拍和全景之间切换 |
| Home | 回到第一帧并重置当前机位 |

开启系统的“减少动态效果”时，画面停在第二次横扫，播放时关闭震屏。

## 从仓库生成离线回放和骨骼动画

```powershell
node node_modules/vite/bin/vite.js build --config skills/crimson-cross/vite.config.mjs
node skills/crimson-cross/export.mjs Temp/CrimsonCross.glb
```

打开 `Temp/crimson-cross/index.html` 即可离线查看完整特效。使用支持 WebGL 2 和浮点渲染目标的浏览器。

GLB 包含 Quinn、长剑和名为 `CrimsonCross` 的骨骼动画。动作按 120 Hz 采样，剑挂在右手的 `SwordGrip` 下。导出时指定一个新的文件名。

## 调整动作和特效

[动作表](src/score.ts) 每帧为 1/30 秒。预览和 GLB 从动作表第 106 帧开始，第 122 帧压至低位，接着从第 126 帧绕回第 0 帧。用 `scoreFrame(seconds)` 将播放时间换算成动作表帧号，或用 `playbackTime(frame)` 反查播放时间。预览会按剑尖的轨迹生成刀光。要更新骨骼动画，重新导出 GLB。

预览地址末尾可添加参数。例如，`?shot=wide&playRate=0.25&trailWidth=1.2` 会以全景和四分之一速度播放，剑光加宽 20%。`shot` 默认为 `follow`，`playRate` 默认为 1，范围为 0.1 到 2。

用 [createSequence](src/sequence.ts) 把角色和剑招加入场景，地面、灯光、阴影与反射由[示例中的公共展台](examples/main.ts)提供。剑光和裂纹叠加在地面上。通过 `set` 调参，再用 `update(seconds)` 定位到任意时刻。四项均为倍率，默认值为 1。

| 参数 | 范围 | 控制内容 |
| --- | --- | --- |
| `trailWidth` | 0.5–1.5 | 刀光宽度 |
| `waveReach` | 0.6–1.25 | 裂缝、飞石和冲击波的传播距离 |
| `shardHeight` | 0.3–1.45 | 飞石的初始上抛速度 |
| `radiance` | 0.35–1.8 | 剑刃、刀光和裂地的发光强度 |

传入 `set(defaults)` 还原参数，结束预览时调用 `dispose()`。
