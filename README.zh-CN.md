# GameDev-AI

[English](README.md) · [在线预览](https://csdjk.github.io/GameDev-AI/)

可试玩、可复用的开源游戏开发 Skill。

## [水墨挥斩](https://csdjk.github.io/GameDev-AI/ink-slash/)

![水墨挥斩与命中溅墨](skills/ink-slash/assets/ink.jpg)

点击场景选择挥斩方向。可以切换浓墨、飞白和朱砂，慢放观察笔触，或调整范围、速度、墨色和溅墨数量。使用 TypeScript、Three.js 和 GLSL 实现。

将[完整目录](skills/ink-slash)复制到支持该格式的智能体技能目录，例如 `~/.agents/skills/ink-slash`。再分发时保留 MIT 许可。开启新会话后可以这样使用。

> 使用 $ink-slash 给我的 Three.js 角色添加水墨挥斩，沿攻击方向展开笔触，命中时溅墨。

[接入说明](skills/ink-slash/references/integration.md) · [独立示例](skills/ink-slash/examples)

本地使用 Node 24，依次运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。运行 `npm run build` 构建网站。独立运行时，将 Skill 复制到空目录，在其中安装 three@0.187.0 和 Vite，运行 `npx vite` 后访问 `/examples/`。

[MIT 许可](LICENSE)
