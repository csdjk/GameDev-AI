---
name: vfx-colorful-big-explosion
description: "A rainbow meteor hits the ground. An iridescent butterfly rises above a golden dial, beats its wings and dissolves into a shower of stars."
---

# 七彩流星

七条光带沿俯冲轨迹缠绕。以触地帧为起点，按抛物线弹出棱晶，展开两侧各七片带弧度的翼面。翼根先动，翼尖晚几帧跟随。根据视角与曲面法线偏移色相，用金线描出羽脉。沿翼面采样星点，让翅尖先碎成星雨。

在 Three.js 场景中从 `src/index.ts` 导入 `createDemo`，传入包含 scene 的宿主对象。按 entry.json 的默认参数调用 set。由宿主用秒数推进 timeline.advance 和 update，卸载时调用 dispose。下载独立包后运行 npm install 和 npm run dev 可查看示例。

0.3127 秒触地，星核升起时双翼展开，光环淡出后星点逐渐消散。
