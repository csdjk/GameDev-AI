---
name: leaf-cyclone
description: Steer a jade vortex. A dragon rides its crest as maple and ginkgo leaves sweep past the eye.
---

# 风卷叶舞

在深色地面上留出落叶贴地滑行的空间，用斜上方的透视镜头框住整个风柱。

让阵风沿弯曲的风眼上升。用螺旋带表现风速，按轨迹切线摆放龙首和鳞片。枫叶与银杏叶各自沿叶脉弯折，重叶比轻叶晚一点升起。拖动时按离触点的高度差调整风柱弯曲程度，松开后逐渐回正。

用两层中空曲面表现薄雾，沿圆周连续采样噪声。为龙首放样出吻部、角与鬃毛，越接近龙尾，鳞片越透明。枫叶有七个裂片，银杏叶呈扇形，叶缘背光。用固定种子分配重量和起始角，回采这一片叶子出生后的轨迹作为暖色拖尾。从 0.8 秒起播，拖动空白处环绕。

在示例目录运行 `npm install` 和 `npm run dev`。按 [examples/main.ts](examples/main.ts) 创建场景，向 `createDemo` 传入 `scene`、`camera`、`canvas` 和 `orbit`。按 [entry.json](entry.json) 初始化 `set`，用秒调用 `update`，退出时调用 `dispose`。

放慢旋转，把风口拉向一侧。再将落叶数量调到零，从斜上方看风带围出的空心。
