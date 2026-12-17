---
name: tidal-lance
description: Droplets collect in a suspended sphere. A jet wrapped in spiral sheets erupts into a fan of spray.
---

# 潮涌水束

从带青色边光的水球射出深蓝水芯，沿弯曲中线缠绕半透明水膜，细亮边和噪声顺流移动。水束抵达末端后，向外翻出不规则的冠状水花。水滴分批抛落，落点下方漾开逐渐变淡的涟漪。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

水珠应先汇聚再喷射。改变绕流圈数时，水带缠绕间距应改变。
