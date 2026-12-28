---
name: rose-aegis
description: Titanium plates interlock as blue arcs trace their seams. Strike the shield to send a shock wave out from the point of contact.
---

# 磁暴护盾

让一面黑钛盾悬在深色反射地面上方。略从侧面看入，留出光矛飞入和甲片散开的空间。

把盾面分成有厚度和倒角的甲片，沿甲缝拉出分叉电弧。用每块甲片到落点的距离延迟凹陷和回弹。第三次重击让电弧向核心汇聚，甲片过载散开，随后重新扣合。

以盾心为局部坐标原点。把触点投到盾面，触发一轮独立的电弧、震波和火星。三支光矛依次在约 1.28、2.14、3.37 秒命中，3.56 秒后开始解体。每轮 5.8 秒，从 2.27 秒起播。保持受击时的甲片边缘、电流与投影同步。

在示例目录运行 `npm install` 和 `npm run dev`。按 [examples/main.ts](examples/main.ts) 创建场景，向 `createDemo` 传入 `scene`、`camera`、`canvas` 和 `orbit`。按 [entry.json](entry.json) 初始化 `set`，用秒调用 `update`，退出时调用 `dispose`。

先点盾尖，再点一侧外缘，看两处回弹有什么区别。放慢播放，调高碎片散射，观察第三击。
