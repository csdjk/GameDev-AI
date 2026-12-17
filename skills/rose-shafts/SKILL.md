---
name: rose-shafts
description: Moonlight filters through gilt tracery, catching motes in colored shafts and projecting petals on the floor.
---

# 彩窗体积光

用十二重对称绘出花窗，将光线沿倾斜方向投到地面。沿相机射线在圆柱光体内积分彩窗透射色，让尘粒随光束位置着色。

通过 npm install 和 npm run dev 运行示例。按 examples/main.ts 提供场景和所需输入，调用 createDemo 后用 entry.json 默认值初始化 set，以秒为单位调用 update，结束时调用 dispose。

转动视角后光束仍连着窗与地面，改变入射角时光斑随之移动。
