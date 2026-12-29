---
name: vfx-dimensional-rend
description: "A slash shatters the view. Objects split along the cracks as reflections sweep over tumbling glass. The shards fly past the viewer and fall back into the void."
---

# 裂空碎斩

将同一组断面挤出厚度，切出斜边，沿刀路依次分离。每次绘制时从破碎中心采集六个方向的场景颜色和深度，排除特效自身。用世界空间反射向量和深度修正倒影位置。按法线与厚度计算折射偏移，用三个颜色通道分别采样当前镜头的透射画面。

在 Three.js 场景中从 `src/index.ts` 导入 `createDemo`，传入包含 scene 的宿主对象。按 entry.json 的默认参数调用 set。由宿主用秒数推进 timeline.advance 和 update，卸载时调用 dispose。下载独立包后运行 npm install 和 npm run dev 可查看示例。

在玻璃前后放置不同颜色的物体。移动前方物体时，倒影应随之移动。移动后方物体时，透过相邻碎片可见不同的偏移。
