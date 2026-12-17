---
name: rift-strike
description: A violet cut opens onto a field of stars. Forks of lightning trace its edges as the gap closes.
---

# 次元雷斩

让星屑在刀尖汇聚，白紫刀光沿倾斜弧线扫过，裂口紧跟刀锋分开，冷蓝和紫红的亮边向两侧剥出两道余波。按局部视线在不同深度采样星云、星屑和带光环的暗色星体，收口时只遮挡景物，保持星体的圆形。用多尺度折线从裂口两侧错时放电，次级电弧从主弧上的采样点分叉。棱形碎片翻转飞散，随后和星屑一起向内回卷。裂口从两端合拢，反向刀光沿原路径扫回，留下短促火花。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

转动斩切角度，刀光和电弧应同步倾斜。拖动镜头观察星云和星体的视差。收窄裂隙时，亮边仍然可见，星体被遮住的部分逐渐增多。
