---
name: lava-flow
description: Dark crust drifts over molten rock. Gold-white seams glow through the gaps as sparks lift away.
---

# 熔岩流与冷却结壳

将圆形玄武岩台细分，沿流向拉伸并扭曲胞元坐标。用一条蜿蜒的高温流道切开冷却岩板，以顶点位移抬高暗色岩壳，按表面导数计算受光。熔浆中心偏黄白，冷却边缘偏红，少量熔滴沿流道跳起再落下。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

增加岩壳覆盖应挤窄发光缝。把流速设为零，表面纹理停止平移。
