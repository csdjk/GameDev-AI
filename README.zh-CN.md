# GameDev-AI

[English](README.md) · [在线预览](https://csdjk.github.io/GameDev-AI/) · [社区案例](https://csdjk.github.io/GameDev-AI/community/?lang=zh) · [投稿案例](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh)

由开发者共同维护的开源游戏开发案例库，收录可交互的材质与特效、开发工具、引擎插件和制作流程。

## 效果馆与术语图鉴

可以搜“敌人消失”“边缘发光”等口语，也可以用中英文术语查询。打开效果、调整参数，即可复制带当前数值的完整提示词，或下载可独立运行的 Skill 包。

| 在线预览 | GitHub |
| --- | --- |
| [噪声溶解](https://csdjk.github.io/GameDev-AI/noise-dissolve/) | [实现与 Skill](skills/noise-dissolve) |
| [菲涅尔边缘光](https://csdjk.github.io/GameDev-AI/fresnel-rim/) | [实现与 Skill](skills/fresnel-rim) |
| [MatCap 材质捕捉](https://csdjk.github.io/GameDev-AI/matcap-lookdev/) | [实现与 Skill](skills/matcap-lookdev) |
| [流向贴图](https://csdjk.github.io/GameDev-AI/flow-map/) | [实现与 Skill](skills/flow-map) |
| [三向投影](https://csdjk.github.io/GameDev-AI/triplanar-mapping/) | [实现与 Skill](skills/triplanar-mapping) |
| [薄膜干涉](https://csdjk.github.io/GameDev-AI/thin-film/) | [实现与 Skill](skills/thin-film) |
| [土狼时间](https://csdjk.github.io/GameDev-AI/coyote-time/) | [实现与 Skill](skills/coyote-time) |
| [实例化草场](https://csdjk.github.io/GameDev-AI/instanced-grass/) | [实现与 Skill](skills/instanced-grass) |
| [网格纹理绘制](https://csdjk.github.io/GameDev-AI/mesh-painter/) | [实现与 Skill](skills/mesh-painter) |

[交互术语图鉴](https://csdjk.github.io/GameDev-AI/terms/) · [Unity 与 WebGL 同条件对照](docs/verification/material-reference.md) · [投稿短片与 X 草稿](docs/x-posts.md) · [Unity 迁移清单](docs/unity-migration-inventory.csv)

## [水墨挥斩](https://csdjk.github.io/GameDev-AI/ink-slash/)

![水墨挥斩与命中溅墨](skills/ink-slash/assets/ink.jpg)

点击场景选择挥斩方向。可以切换浓墨、飞白和朱砂，慢放观察笔触，或调整范围、速度、墨色和溅墨数量。使用 TypeScript、Three.js 和 GLSL 实现。

将[完整目录](skills/ink-slash)复制到支持该格式的智能体技能目录，例如 `~/.agents/skills/ink-slash`。再分发时保留 MIT 许可。开启新会话后可以这样使用。

> 使用 $ink-slash 给我的 Three.js 角色添加水墨挥斩，沿攻击方向展开笔触，命中时溅墨。

[接入说明](skills/ink-slash/references/integration.md) · [独立示例](skills/ink-slash/examples)

本地使用 Node 24，依次运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。运行 `npm run build` 构建网站。独立运行时，将 Skill 复制到空目录，在其中安装 three@0.187.0 和 Vite，运行 `npx vite` 后访问 `/examples/`。

[MIT 许可](LICENSE)

[浏览全部 162 个 Unity 原工程实验](https://csdjk.github.io/GameDev-AI/unity/?lang=zh) · [原始资源、本机完整版与复现方法](docs/unity-studies.md)

模型、贴图及移植的着色器沿用各自的原作者署名和许可。[资源署名](tools/unity-assets/CREDITS.md) · [着色器许可](website/public/unity-shader-notices.md)
