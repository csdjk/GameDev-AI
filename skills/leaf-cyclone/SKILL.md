---
name: leaf-cyclone
description: Jade streamers skim the floor, lifting tumbling leaves around a hollow eye.
---

# 风卷叶舞

沿收腰后向外张开的螺旋线铺设宽窄相间的风带，风带两端收尖，边缘随噪声断续。让红金色裂叶沿不同半径翻转上升，保留叶脉和稀疏亮点，地面用两圈旋动的风痕提示卷吸。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

将落叶数量调至零应只剩气流。增大风眼半径时中部应变宽。
