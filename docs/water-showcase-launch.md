# GameDev-AI 首批效果展示与共建推广

首批按「交互水体 → 水墨挥斩 → 内部反射冰层」展示，分别体现实时交互、风格化动作特效和可用于项目的材质思路。每条主帖只放一个效果直达链接；中文与英文版本链接到对应语言，同一条目 ID 保持一致。共建入口集中用于通用回复或项目介绍。

## 准备状态

- 水体本地版本已加入完整闭合池体、青绿浅水、细波、吸收色和连续拖动涟漪。录制时使用本轮最终验证通过的版本。
- 三组中英文帖文为可选草稿，按对应演示的实际功能撰写。
- 本轮展示视频尚未录制，水体更新尚未部署，帖子尚未发布。
- 三个公开效果入口与投稿入口已通过 HTTP 200 检查；这项检查只确认页面入口可达。对外视频与可体验的线上效果应使用同一版本。

## 1. 交互水体：用鼠标拨动水面

**条目**：`unity:c0a98ebe50e106b4b80c9f737e91af2d`\
**展示定位**：用清楚的交互反馈吸引观众进入试玩；为游戏水面、水波和局部扰动提供实现参考。

### 可公开表述的功能

- 完整闭合的池体与青绿浅水场景，结合细波、吸收色及反射折射表现。
- 按住水面滑动，沿鼠标轨迹持续产生涟漪；松手后已有波纹继续传播、衰减。
- 在线调整参数、观察变化，并复制提示词继续探索实现。
- 这里展示的是实时水面渲染与交互波纹，不使用“物理级流体模拟”“光追水面”或未经验证的性能数字。

### 15 秒拍摄顺序

| 时间 | 拍摄内容 |
| --- | --- |
| 0–2 秒 | 使用默认三分之四俯视构图，让第一帧就能看到水色、池沿和水下细节。 |
| 2–7 秒 | 按住水面划一条清晰的 S 形轨迹，展示连续扰动。 |
| 7–10 秒 | 松开鼠标，保留波纹扩散并逐渐消退的过程。 |
| 10–15 秒 | 从水面外开始轻微环绕，经过较低侧视角展示完整池壁，再停在干净构图。 |

### 主帖 · 中文

```text
用鼠标，拨一池水。

按住滑动，涟漪沿轨迹散开，松手后逐渐消退。
在线调参，复制提示词，继续探索实现。

正在做 GameDev-AI。
欢迎带着你的材质、特效或工具，一起建设这个游戏开发社区。

https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=zh
```

### Main post · English

```text
Draw ripples with your mouse.

Drag across the water and watch them spread and fade. Tune the parameters and copy the prompt in your browser.

Part of GameDev-AI. Bring your shaders, VFX or tools. Let's build it together.

https://csdjk.github.io/GameDev-AI/effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=en
```

## 2. 水墨挥斩：挥刀像落笔

**条目**：`skills:ink-slash`\
**展示定位**：突出动作节奏与风格化表现，为近战技能、刀光、攻击轨迹和打击反馈提供参考。

### 可公开表述的功能

- 带飞白笔触、命中墨点与命中停顿的三连击。
- 玄墨、月白和幻彩三种风格，可调整笔触参数。
- 支持重播、暂停、慢放、时间轴及提示词复制。
- 提供源码和独立的 `skills/ink-slash` Skill 包。本组中只有这一项明确宣传独立 Skill。

### 15 秒拍摄顺序

| 时间 | 拍摄内容 |
| --- | --- |
| 0–4 秒 | 默认风格完整播放一次三连击，保留挥斩和命中节拍。 |
| 4–8 秒 | 切换月白或幻彩风格，再播放一次三连击。 |
| 8–12 秒 | 慢放最后一次命中，突出笔触边缘、墨点与短暂停顿。 |
| 12–15 秒 | 回到完整构图，小幅转动镜头，保留干净末帧。 |

### 主帖 · 中文

```text
挥刀，也可以像落笔。

飞白、墨点、命中停顿，组成一套水墨三连击。
可在线换风格、慢放、调参，观察打击感的变化。

体验已放进 GameDev-AI，源码和独立 Skill 已开放。
欢迎分享你的游戏开发效果。

https://csdjk.github.io/GameDev-AI/ink-slash/?lang=zh
```

### Main post · English

```text
Ink strokes, splashes, and a little hit stop.

Replay, slow down, and tune this three-hit combo in your browser. Source and a standalone Skill are included.

Try it out in GameDev-AI, then come share an effect of your own.

https://csdjk.github.io/GameDev-AI/ink-slash/?lang=en
```

## 3. 内部反射冰层：让材质有内部层次

**条目**：`urp:665b84ea3fd46bd4caae9d4f3b7e3024`\
**展示定位**：以视角变化展示材质结构，为冰封角色、冰晶道具和寒冷场景材质提供视觉实现参考。

### 可公开表述的功能

- 表面反射与内部裂纹的视差层次；正视和掠射角呈现不同观感。
- 可调整冰层深度、色调、反射强度、菲涅耳指数、裂纹强度、细节缩放、法线强度和折射比。
- 支持在线预览、调参和复制提示词。
- 使用内外裂纹采样与视向偏移形成层次感，文案不将其描述成真实体积冰或光线追踪。
- 当前保留条目是上述 `665b...`。已移除的旧条目 `urp:3af0a06b4b9c3cc439ba5b4c02a23c74` 不用于外发链接。

### 15 秒拍摄顺序

| 时间 | 拍摄内容 |
| --- | --- |
| 0–5 秒 | 缓慢环绕主体，让内部裂纹与表面反射的相对变化清楚可见。 |
| 5–9 秒 | 调整一次“冰层深度”，展示内部层次的前后变化。 |
| 9–12 秒 | 从正视转向较低角度，观察表面反射增强。 |
| 12–15 秒 | 回到清晰的材质特写，停在能同时看到表面与内部结构的位置。 |

### 主帖 · 中文

```text
让冰有“里面”的感觉。

转动视角，看反光与内部裂纹呈现不同层次。
冰层深度、裂纹强度和反射，都能在线调整。

来 GameDev-AI 试玩、调参、复制提示词。
也欢迎分享你的材质，一起完善这个社区。

https://csdjk.github.io/GameDev-AI/effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=zh
```

### Main post · English

```text
Give ice some depth.

Rotate the view to see reflections shift against the cracks inside. Tune the depth, cracks, and reflection in your browser.

Explore it in GameDev-AI. Bring your own materials and ideas to the community.

https://csdjk.github.io/GameDev-AI/effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=en
```

## 统一共建入口

[分享案例](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh)

下面的短回复可放在项目介绍或相关效果帖下。每份回复只保留一个共建入口。

### 中文

```text
想把 GameDev-AI 做成大家一起建设的游戏开发社区。

材质、特效、工具、玩法手感，都可以做成能体验、能学习的案例。
有想分享的作品或实现思路？欢迎来贡献，一起完善这个社区。

https://csdjk.github.io/GameDev-AI/contribute/?lang=zh
```

### English

```text
Let's build GameDev-AI together.

Shaders, VFX, tools, game feel: share a demo others can explore and learn from.

Have a project or an idea? Bring it to the community.

https://csdjk.github.io/GameDev-AI/contribute/?lang=en
```

## 内容核对依据

- `website/catalog/data.ts`、`website/catalog/effect-names.ts`：当前展示条目与名称。
- `website/content/gallery-curation.json`、`website/content/gallery-removals.json`：三项均为当前保留内容。
- `website/public/unity-index.json`：水体场景 ID 与来源。
- `website/unity/behaviors/water-contact.ts`、`website/ui/water-stroke.ts`：水面点击和连续拖动交互。
- `skills/ink-slash/src/motion.ts`、`skills/ink-slash/src/presets.ts`、`website/ink-slash/index.html`：三连击、命中停顿、风格和播放控制。
- `website/urp/source-index.json`、`website/urp/catalog.ts`、`website/urp/recipes.json`、`website/urp/prompt-variants.ts`：冰层条目、参数和视差实现。
- `vite.config.js`：站点 base 与公开路由。
- `website/contribute/view.ts`：案例投稿入口。
