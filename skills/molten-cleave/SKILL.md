---
name: molten-cleave
description: A light sweep freezes a moving mesh. The halves slide apart along a glowing cut that cools from white to amber.
---

# 熔光切割

在命中时冻结蒙皮顶点，按同一平面的有符号距离分别裁掉两侧。保留内壁背面，绘制熔融纹理和随时间收窄的炽白切缘。上半沿法线分离后倾覆下落，回放时还原姿态。

通过 npm install 和 npm run dev 运行示例。按 examples/main.ts 提供场景和所需输入，调用 createDemo 后用 entry.json 默认值初始化 set，以秒为单位调用 update，结束时调用 dispose。

改变切角与高度时两边应严丝合缝，暂停后拖动视角可看见内部。
