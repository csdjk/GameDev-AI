---
name: vfx-dark-lightning
description: "Violet-black clouds spread overhead as dust spirals inward. The clouds dim, a crimson bolt strikes and smaller bolts sweep the perimeter. A final blast hurls rocks from the center."
---

# 暗雷风暴

用起伏的曲面铺出云底，叠上随风翻滚的云团和疏密不一的雨幕。蓄力时让电弧在云底汇聚，落雷前短暂收暗。用同一条折线控制主雷和分叉的连接点，让外围追雷和地面火光共用落点。

在 Three.js 场景中从 `src/index.ts` 导入 `createDemo`，传入包含 scene 的宿主对象。按 entry.json 的默认参数调用 set。由宿主用秒数推进 timeline.advance 和 update，卸载时调用 dispose。下载独立包后运行 npm install 和 npm run dev 可查看示例。

主雷在 1.52 秒首次落地。追雷应与各自的地面爆点对齐，2.826 秒重击回到中心，碎石与余火在 4.85 秒前消退。
