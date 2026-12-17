---
name: mirror-fracture
description: A mirror cracks from its center. Prism shards tumble apart to expose a violet nebula.
---

# 镜界破碎

在圆镜中心密集布点，外围稀疏布点。用种子间的垂直平分线裁出大小不一的 Voronoi 镜片，只让多边形外边缘发亮。裂片从中心向外依次翻转、分离，反射色带随视角滑动，露出旋涡星云后再合拢。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

降低破碎幅度时镜片应靠拢。侧视检查前后层次和翻转。
