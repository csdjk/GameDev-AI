# X 投稿素材

每个主题配一段从实际交互 Demo 录制的短片和一张封面。下列中英文是可分别使用的草稿。链接直接打开该效果，页面提供源码、可复制提示词与 Skill 下载。

## 噪声溶解

How does one grayscale texture make holes spread through a mesh? Drag the cutoff, then turn off the colored edge and watch which pieces vanish first.

https://csdjk.github.io/GameDev-AI/noise-dissolve/

一张灰度图，怎么让怪物从中间破开？拖动阈值，再关掉边带，看哪些部分先消失。

[互动预览](https://csdjk.github.io/GameDev-AI/noise-dissolve/) · [短片](../website/public/media/noise-dissolve.mp4) · [封面](../website/public/media/noise-dissolve.jpg)

## 瞄准边缘光

Give a target a readable rim when you aim at it. Orbit the mesh and change the exponent to see where the highlight lands.

https://csdjk.github.io/GameDev-AI/fresnel-rim/

瞄准敌人时，只让轮廓发亮。转动镜头，再调指数，看亮带从宽到窄。

[互动预览](https://csdjk.github.io/GameDev-AI/fresnel-rim/) · [短片](../website/public/media/fresnel-rim.mp4) · [封面](../website/public/media/fresnel-rim.jpg)

## MatCap 外观切换

Same shape, different surface. Swap a spherical lookup from clay to chrome, then inspect the map that supplies the highlight.

https://csdjk.github.io/GameDev-AI/matcap-lookdev/

同一个形体，换一张球形查色图就能从陶土变成铬。打开查色图，能直接看到这道高光来自哪里。

[互动预览](https://csdjk.github.io/GameDev-AI/matcap-lookdev/) · [短片](../website/public/media/matcap-lookdev.mp4) · [封面](../website/public/media/matcap-lookdev.jpg)

## 流向贴图

How do ripples turn a corner on a flat surface? Inspect the direction field, then switch back to watch surface details follow it.

https://csdjk.github.io/GameDev-AI/flow-map/

水纹怎样绕着弯走？先看方向场，再看同一块表面上流动的细节。

[互动预览](https://csdjk.github.io/GameDev-AI/flow-map/) · [短片](../website/public/media/flow-map.mp4) · [封面](../website/public/media/flow-map.jpg)

## 三向投影

A texture stretches across one side of a rock. Switch between UVs and triplanar projection, then inspect the three blend weights.

https://csdjk.github.io/GameDev-AI/triplanar-mapping/

斜面贴图被拉长了？在同一块岩石上切换 UV 和三向投影，再用三种颜色看投影混合。

[互动预览](https://csdjk.github.io/GameDev-AI/triplanar-mapping/) · [短片](../website/public/media/triplanar-mapping.mp4) · [封面](../website/public/media/triplanar-mapping.jpg)

## 薄膜干涉

Why does a thin film change color when you tilt it? Change thickness at a fixed angle, then orbit at a fixed thickness.

https://csdjk.github.io/GameDev-AI/thin-film/

为什么变个角度，薄膜就换了颜色？固定视角调膜厚，再固定膜厚转动镜头。

[互动预览](https://csdjk.github.io/GameDev-AI/thin-film/) · [短片](../website/public/media/thin-film.mp4) · [封面](../website/public/media/thin-film.jpg)

## 土狼时间

Walk off the ledge and press jump a little late. Try zero grace and a short coyote window on the same platform.

https://csdjk.github.io/GameDev-AI/coyote-time/

晚按一点也能跳起来。试试零毫秒和带宽限的设置，同一个平台手感差多少？

[互动预览](https://csdjk.github.io/GameDev-AI/coyote-time/) · [短片](../website/public/media/coyote-time.mp4) · [封面](../website/public/media/coyote-time.jpg)

## 实例化草场

Same field, same blade count. Switch between individual meshes and GPU instancing and compare draw calls and frame timing on your machine.

https://csdjk.github.io/GameDev-AI/instanced-grass/

同一片草、同样的数量，切换两种绘制方式。读读本机的绘制调用和帧间隔。

[互动预览](https://csdjk.github.io/GameDev-AI/instanced-grass/) · [短片](../website/public/media/instanced-grass.mp4) · [封面](../website/public/media/instanced-grass.jpg)

## 网格纹理绘制

Paint a stroke directly on the mesh and watch it appear in texture space. Try predicting where the next dab will land.

https://csdjk.github.io/GameDev-AI/mesh-painter/

在三维表面画一笔，马上看见它落在二维纹理的哪个位置。模型和 UV 是怎么对应上的？

[互动预览](https://csdjk.github.io/GameDev-AI/mesh-painter/) · [短片](../website/public/media/mesh-painter.mp4) · [封面](../website/public/media/mesh-painter.jpg)

## 水墨挥斩

Drag to choose a view, tap to strike, then switch between ink, dry brush and vermilion. The brush opens along the attack direction, and a hit sends ink droplets across the floor.

来回拖动镜头，点一下挥刀。把浓墨换成飞白或朱砂，看看挥斩边缘和命中墨点的变化。调好手感后，可以把当前参数连同提示词一起复制。

[互动预览](https://csdjk.github.io/GameDev-AI/ink-slash/) · [短片](../website/public/media/ink-slash.mp4) · [封面](../website/public/media/ink-slash.jpg)
