# GameDev-AI

[English](README.md) · [在线预览](https://csdjk.github.io/GameDev-AI/) · [社区案例](https://csdjk.github.io/GameDev-AI/community/?lang=zh) · [投稿案例](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh)

由开发者共同维护的开源游戏开发案例库，收录可交互的材质与特效、开发工具、引擎插件和制作流程。

## 效果馆与术语图鉴

可以搜“敌人消失”“边缘发光”等口语，也可以用中英文术语查询。打开效果、调整参数，即可复制带当前数值的完整提示词。有配套 Skill 的效果也可以单独下载。

在参数列表顶部点击上传图标或拖入图片，即可替换材质贴图。支持撤销和恢复原图。锁形图标表示该贴图由预览实时生成，或需要专用格式。

材质预览按效果选择适合的默认模型，并提供褶皱布料等内置网格。在预览工具栏切换模型，或点击导入图标、拖入本地 GLB、GLTF、FBX、OBJ。GLTF 的 BIN 文件需一同选择。导入的静态网格会自动归一化并使用当前效果材质，不继承原材质或骨骼动画。文件仅在本机处理（最多 64 MiB、30 万顶点、50 万三角形）；暂不支持 Draco 压缩的 GLTF。

**复制提示词**　把文字直接交给开发者的 Agent，即可从空项目开始实现。卡片提供默认设置，详情页带上当前参数和镜头。提示词不含本地文件。缺少原素材时，Agent 可生成或选用可分发的替代素材，并说明视觉差异。

**下载复现包**　如需运行原实现，或传递替换贴图和自定义静态网格，请单独导出复现包。包内保留替换原图及其元数据，分享前请检查。解压后使用 Node.js 22.12+ 依次运行 `npm ci` 和 `npm start`，打开终端给出的地址。复现包保留交互功能，不记录临时笔迹和水面波纹。

| 在线预览 | GitHub |
| --- | --- |
| [噪声溶解](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=b0c777880bfef7648945b2a35b7d7f4e) | [实现与 Skill](skills/noise-dissolve) |
| [菲涅尔边缘光](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=a1c244f88fd444c4c95f1b786eba11f7) | [实现与 Skill](skills/fresnel-rim) |
| [MatCap 材质捕捉](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=1293db7987a8c2f4e8d21f42d946a5ed) | [实现与 Skill](skills/matcap-lookdev) |
| [流向贴图](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=3db40c37c20ca9c4c910280c101dbb38) | [实现与 Skill](skills/flow-map) |
| [三向投影](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=52726ddaca95e6d4abfdb1bbdc847f95) | [实现与 Skill](skills/triplanar-mapping) |
| [土狼时间](https://csdjk.github.io/GameDev-AI/coyote-time/) | [实现与 Skill](skills/coyote-time) |
| [实例化草场](https://csdjk.github.io/GameDev-AI/effects/?collection=urp&case=ad1a8d08174bcef4ebabbf60cfe8f8b3) | [实现与 Skill](skills/instanced-grass) |
| [网格纹理绘制](https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=72710755992a814439295f6f8fe368f9) | [实现与 Skill](skills/mesh-painter) |

[交互术语图鉴](https://csdjk.github.io/GameDev-AI/terms/) · [Unity 与 WebGL 同条件对照](docs/verification/material-reference.md) · [投稿短片与 X 草稿](docs/x-posts.md) · [Unity 迁移清单](docs/unity-migration-inventory.csv)

## [水墨挥斩](https://csdjk.github.io/GameDev-AI/ink-slash/)

![水墨挥斩与命中溅墨](skills/ink-slash/assets/ink.jpg)

点击场景朝指定方向打出三连击。角色横扫、逆挑后跃向空中，短暂悬停，再俯冲落地，泼墨收招。可切换玄墨、月白和幻彩，暂停拖动时间轴，调整笔宽、飞白、粒子、辉光和镜头震动。使用 TypeScript、Three.js 和 GLSL 实现。

将[完整目录](skills/ink-slash)复制到支持该格式的智能体技能目录，例如 `~/.agents/skills/ink-slash`。再分发时保留 MIT 许可。开启新会话后可以这样使用。

> 使用 $ink-slash 给我的 Three.js 角色添加水墨三连击，沿攻击方向展开笔触，命中时溅墨。

[接入说明](skills/ink-slash/references/integration.md) · [独立示例](skills/ink-slash/examples)

本地使用 Node 24，依次运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。运行 `npm run build` 构建网站。独立运行时，将 Skill 复制到空目录，在其中安装 three@0.187.0 和 Vite，运行 `npx vite` 后访问 `/examples/`。

历史修复的属性回归可用 `npm test` 运行。[测试环境、种子重放和覆盖清单](tests/properties/README.md)

隐含不变量的证明与反例可用 `npm run audit:invariants` 复核。[审计范围、证明、反例与运行方法](docs/invariants/README.md)

[MIT 许可](LICENSE)

[浏览精选 Unity 案例](https://csdjk.github.io/GameDev-AI/unity/?lang=zh) · [原始资源、本机完整版与复现方法](docs/unity-studies.md)

模型、贴图及移植的着色器沿用各自的原作者署名和许可。[资源署名](tools/unity-assets/CREDITS.md) · [着色器许可](website/public/unity-shader-notices.md)
