---
name: vfx-dark-pillar-burst
description: "A dark pillar suspends a world. Three tremors ignite the seal, split the crust and scatter its plates into orbit."
---

# 黑暗光柱爆发

用球面 Voronoi 分区构造 76 块带厚度的岩板，沿法线张开，再分入两道倾斜轨道。以视角控制暗柱边缘的亮度，沿同一条螺线驱动光带与星尘。按三次冲击的相对时间驱动雷弧、碎石、雾浪与回落的冲击波。

在 Three.js 场景中从 `src/index.ts` 导入 `createDemo`，传入包含 scene 的宿主对象。按 entry.json 的默认参数调用 set。由宿主用秒数推进 timeline.advance 和 update，卸载时调用 dispose。下载独立包后运行 npm install 和 npm run dev 可查看示例。

在 1.15、5.8、11.8 秒依次震荡。星体分裂时黑色柱芯仍清晰，回收时星壳与法阵一起收缩。
