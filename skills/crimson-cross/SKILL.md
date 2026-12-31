---
name: crimson-cross
description: A four-cut sword combination with skeletal animation, a crimson and gold trail, and a crossing ground fracture.
---

# 赤月裂斩

预览整套 4.2 秒的剑术连招，观察剑尖轨迹、握剑松紧和落地冲击如何同步。下载后在包目录执行 `npm install` 和 `npm run dev`，浏览器打开示例。用 `npm run build` 构建。

## 动作和特效

从 `src/sequence.ts` 导入 `createSequence`，传入 Three.js 场景。用公共展台提供地面、灯光和反射，剑光与裂纹贴地叠加。等待角色就绪后，用 `set` 调节剑光宽度、裂地范围、碎石腾空高度和辉光强度。用 `update` 传入 0 到 4.2 之间的秒数。展台、运镜和命中效果的接入见 `examples/main.ts`。退出时释放动作、命中效果和展台资源。

调整关键帧时，先检查前后脚落点和重心，再检查手腕、剑刃及手指。把剑固定在右手掌心，沿剑尖轨迹生成弧光。在 0.95 秒和 1.28 秒检查两次横扫，在 2 秒检查上挑，在 2.43 秒检查落剑时刻。旋转镜头确认裂缝从触地点向外延伸，飞石沿弧线回落。

角色模型的来源与使用条件见 `examples/public/models/Quinn-SOURCE.md`。
