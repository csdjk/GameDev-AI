---
name: rose-shafts
description: A whale parts a shoal as it crosses sunbeams.
---

# 深海体积光

把相机放到水下，仰望波动的海面。让鲸鱼横穿亮区，在前后景放置鱼群、礁石和海藻。

将视线穿过的水体分段，沿每段采样由水面波纹调制的阳光。光束、鲸背亮纹和海床焦散共用入射方向，让鱼群避开游动的鲸鱼。

让鲸身沿脊柱连续弯曲，带动胸鳍和尾鳍。求出视线与每束光相交的区间，截到最近的可见表面，再按穿过的厚度和水深计算散射。每轮 8 秒，从 2.1 秒起播。

在示例目录运行 `npm install` 和 `npm run dev`。按 [examples/main.ts](examples/main.ts) 创建场景，向 `createDemo` 传入 `scene`、`camera`、`canvas` 和 `orbit`。按 [entry.json](entry.json) 初始化 `set`，用秒调用 `update`，退出时调用 `dispose`。

从鲸头环绕到鲸尾，对照鲸背和海床上的亮纹。把浮尘密度调到零，再单独改变光束浓度。
