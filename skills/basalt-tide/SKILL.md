---
name: basalt-tide
description: A glowing fault races ahead of a wave of basalt spires, hot grit and flying rocks.
---

# 熔岩地刺

将多面岩柱按簇实例化，以横向位置延迟破土。用扭曲的细胞边缘绘制炽热岩脉，地面裂纹提前扩散，岩屑旋转并在落地时弹起。

通过 npm install 和 npm run dev 运行示例。按 examples/main.ts 提供场景和所需输入，调用 createDemo 后用 entry.json 默认值初始化 set，以秒为单位调用 update，结束时调用 dispose。

提高岩柱时根部仍贴地。调低熔岩亮度应保留玄武岩的明暗面。
