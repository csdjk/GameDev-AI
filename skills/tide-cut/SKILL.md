---
name: tide-cut
description: Animate a pair of katana cuts with rolling water, whitecaps and falling spray in Three.js.
---

# 水之呼吸·水面斩

在包目录运行 `npm install` 和 `npm run dev`。用 `npm run offline` 生成可双击打开的离线页面。

从 `examples/stage.ts` 创建场景，传入 Three.js 的 WebGLRenderer。等待 `initial` 就绪，调用 `draw` 传入播放时间、宽高比、水平和俯仰角、取景倍率与观察中心。在 `set` 中调节水浪宽度、浪头高度、飞沫速度和拖尾时长。用播放时钟控制倍率。退出时调用 `dispose()`。

横扫到折返时，检查上一股水流是否继续向前翻卷。用 0.25 倍速看收刀时水丝断裂和飞沫落下的顺序。用相同时间反复取帧，确认暂停、倒放和环绕观察时轨迹一致。
