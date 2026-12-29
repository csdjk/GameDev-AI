---
name: vfx-black-hole
description: "A molten gold disk crosses the event horizon. Its far side bends into two arcs while blue-shifted dust sweeps the rim."
---

# 涡光黑洞

用世界空间视线与吸积盘面求交。按射线角动量和到中心的距离对光路做变步长弯折，累加前盘、后盘和次级像。以半径剪切的周期噪声雕出细丝，用轨道切向和视线点积产生不对称红蓝移。采样当前帧的场景，越靠近黑洞，光线偏折越明显。视界内的背景完全消失。

在 Three.js 场景中从 `src/index.ts` 导入 `createDemo`，传入包含 scene 的宿主对象。按 entry.json 的默认参数调用 set。由宿主用秒数推进 timeline.advance 和 update，卸载时调用 dispose。下载独立包后运行 npm install 和 npm run dev 可查看示例。

绕到盘沿应看见前盘横穿暗核，后盘弯成弧线。从上方观察则恢复旋涡。改变倾角时远近两侧的亮暗关系要随之变化。
