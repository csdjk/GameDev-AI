---
name: astral-seal
description: Star polygons, ticks and arc glyphs counter-rotate on separate planes beneath a golden pillar.
---

# 星轨魔法阵

用极坐标距离场在三个水平面上刻出刻度、符文和星形，分层展开并反向旋转。用屏幕导数柔化细线，压低光柱亮度。让两道倾斜轨道围绕悬浮星核转动，星点沿轨道移动。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

角数变化应重排星芒。将视角降低，三层阵纹应有清晰间距。
