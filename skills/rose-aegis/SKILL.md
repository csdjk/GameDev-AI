---
name: rose-aegis
description: Gold-rimmed petals form a stained-glass shield. Three strikes send fractures in different directions.
---

# 彩玻蔷薇盾

将圆盘分成十二瓣，每瓣按半径切成多块三角玻璃。极坐标绘制镶金花窗，碎片由外向内归位。按三处落点到各片中心的距离延迟冲击波，沿折线高亮裂缝，最后让碎片绕自身中心翻飞。

通过 npm install 和 npm run dev 运行示例。按 examples/main.ts 提供场景和所需输入，调用 createDemo 后用 entry.json 默认值初始化 set，以秒为单位调用 update，结束时调用 dispose。

减弱冲击时碎片后退变浅，扩大散射后碎片应飞得更远。
