---
name: tide-cut
description: Animate a three-cut sword combo with curling waves and a diving water dragon, or preview the standalone two-cut blade study in Three.js.
---

# 水之呼吸·拾之型·生生流转2

效果馆中的三连斩与 `water-strike` 共用 Quinn 角色、骨骼动作和镜头。横扫和低位回斩卷起两道蓝白水浪。第三刀上挑时，浪尖凝成龙首，越过头顶后张口俯冲，咬合时散成白沫。

## 独立刀具示例（水面斩）

在包目录运行 `npm install` 和 `npm run dev`。用 `npm run offline` 生成可双击打开的离线页面。

从 `examples/stage.ts` 创建场景，传入 Three.js 的 WebGLRenderer。等待 `initial` 就绪，调用 `draw` 传入播放时间、宽高比、水平和俯仰角、取景倍率与观察中心。在 `set` 中调节水浪宽度、浪头高度、飞沫速度和拖尾时长。用播放时钟控制倍率。退出时调用 `dispose()`。

横扫到折返时，检查上一股水流是否继续向前翻卷。用 0.25 倍速看收刀时水丝断裂和飞沫落下的顺序。用相同时间反复取帧，确认暂停、倒放和环绕观察时轨迹一致。
