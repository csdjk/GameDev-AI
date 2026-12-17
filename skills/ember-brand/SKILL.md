---
name: ember-brand
description: Coals swirl at the feet as fire climbs the figure. Flames curl and fork above the shoulders, lighting up seams in the char.
---

# 焰纹附魔与碳化

用带噪声的燃烧前沿控制点火范围。把炭纹固定在模型初始表面，沿三个轴投影裂隙，随局部热度点亮。把分段火带的根部绑定到动画顶点，让上部滞后摆动。向上滚动多尺度噪声，在火带内部切出分叉和脱落的焰尖，用暗红、橙黄和近白的色阶区分外焰和焰心。压低镜头前方的火光，保留角色轮廓。按粒子出生时刻筛选已点燃的区域，火星先迸射再上浮，烟气随时间扩散变淡。脚下的碎炭和短焰呼应起燃与复燃。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene 和带有动态几何体、包围盒及释放方法的 previewModel。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

放慢播放，观察火线从脚下爬升、焰尖脱落和火星上浮。调高火焰翻卷，观察火根是否贴住角色。将烟气浓度和火屑数量分别调到零，检查主焰是否仍然完整。
