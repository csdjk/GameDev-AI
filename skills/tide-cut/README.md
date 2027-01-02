# 水之呼吸·拾之型·生生流转2

效果馆中的三连斩与 `water-strike` 共用 Quinn 角色、骨骼动作和镜头。横扫和低位回斩卷起两道蓝白水浪。第三刀上挑时，浪尖凝成龙首，越过头顶后张口俯冲，咬合时散成白沫。

## 独立刀具示例（水面斩）

刀锋从湖面上方向左横扫，转腕后顺势向右回斩。浪头越过刃口向内翻卷，收刀时水丝断成飞沫，落回湖面。

### 播放

用支持 WebGL 2 的浏览器打开离线包。系统开启“减少动态效果”时，画面停在斩击展开的一刻。

- `index.html` 用一个连续镜头播放起势、斩击、回斩和收刀。每轮 6 秒，按每秒 60 帧逐帧查看。
- `Timing.html` 用两个镜头重放出刀与停顿。每轮 1.84 秒，每秒 50 帧。横屏可看到完整构图，竖屏会自动调整视角。

| 操作 | 效果 |
| --- | --- |
| 点击画面或按空格 | 暂停或继续 |
| 左右方向键 | 暂停并前后移动一帧 |
| 拖动 | 环绕刀身和水浪观察 |
| 滚轮或双指捏合 | 在指向的位置放大细节，向外缩放回到全景 |
| Home | 复位视角，回到第一帧 |

想看刀装，按 Home 后把指针放在刀镡或刀柄上，向上滚动，再拖动查看侧面。要检查浪尖、回斩或水珠落下的瞬间，暂停后用方向键逐帧移动。

### 运行与导出

在解压后的 `tide-cut` 目录安装依赖并启动预览。

```powershell
npm install
npm run dev
```

运行 `npm run build` 构建网站，或用 `npm run offline` 生成 `dist/offline/index.html` 和 `dist/offline/Timing.html`。开发预览地址加上 `?timing` 可以播放短版。

如需在其他工具中继续编辑，先生成离线版，再用以下命令把刀模和动画导出到同一文件夹。再次导出时使用新的文件名。

```powershell
node model.mjs dist/offline/sword.glb
node model.mjs dist/offline/swing.glb --swing
node timing-model.mjs dist/offline/sword.glb dist/offline/timing.glb
```

模型全长约 0.88 米，刀尖朝局部 +X，原点在护手处。GLB 用六组标准 PBR 材质和顶点色分别表现丝带、红色柄皮、铁、银、鎏金和黑钢。导入时启用顶点色，给金属设置环境光照。

静态模型适合装配。加上 `--swing` 可以导出带 `Tide_Cut` 动作的模型，按每秒 60 个姿态采样，包含闭环终点。用动画播放器预览长版的位移和旋转。

短版用 `timing-model.mjs` 读取静态刀模，导出 `Tide_Cut_Timing` 动作。播放时保留阶梯插值（STEP），每帧持续 20 毫秒，第 1 秒切换刀位。网页控制镜头构图。水浪、飞沫、动态刃光和山湖在网页运行时绘制。

### 接入场景

用 `src/sequence.ts` 的 `createSequence(scene)` 加入刀、水浪和飞沫。将秒数传入 `src/continuous.ts` 的 `takeTime`，用 `update(takeTime(seconds))` 定位动作，返回当前镜头的参考宽度。用 `set` 修改参数，在下次 `update` 时生效。离开场景时调用 `dispose()` 释放资源。

默认镜头见 `examples/shot.ts` 和 `examples/stage.ts`。要保留山林、湖面、涟漪和泛光，参考 `examples/valley.ts` 的合成步骤，渲染器清屏时保持透明。

| 参数 | 范围 | 作用 |
| --- | --- | --- |
| `width` | 0.6–1.31 | 刀后水带的宽度 |
| `foam` | 0.48–1.25 | 卷浪高度 |
| `spray` | 0.38–1.32 | 飞沫的抛出速度 |
| `linger` | 0.73–1.18 | 水带的消散时间 |

所有倍率默认为 1。在长版控制台可用以下命令查看任一时刻。

```js
TideCut.draw(1.36)  // 横斩
TideCut.draw(1.53)  // 左侧卷浪
TideCut.draw(2.17)  // 转腕
TideCut.draw(2.55)  // 回斩
TideCut.draw(2.72)  // 浪头翻卷
TideCut.draw(3.52)  // 收刀
TideCut.draw(3.86)  // 飞沫落下
TideCut.set({ foam: 1.15 })
TideCut.set({ width: 1, foam: 1, spray: 1, linger: 1 })
```

短版的 `TideCut.draw(t)` 使用短片自身的秒数。调用 `TideCut.draw(0.24)` 查看急转，`TideCut.draw(1)` 查看切换视角后的第一帧。需要单独使用其中一帧的刀位和水浪时，先用 `createSequence(scene, true)` 创建短版序列，再将 `examples/timing.ts` 中的 `timingAt(t).pose` 传给 `update`。
