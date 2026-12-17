# 术语图鉴维护说明

图鉴覆盖视觉表现、画质与渲染、角色与动画、操作手感、UI 与体验、玩法与策划、关卡与引导、游戏音频、AI 与行为、物理与交互、性能优化、工程与联网 12 个领域。

图鉴共 1,401 个词条。2026 年 12 月对照 [5iPlay 游戏开发术语表](https://5iplay.cc/glossary.html) 的 20 个大类、59 个分组，按概念合并 1,345 条记录中的重复项和同义写法，得到 1,257 个概念。其中 99 个沿用已有词条，新增 1,158 个。原有 243 个词条的链接保持不变。

来源页用于核对词名和覆盖范围。中英文释义按概念编写，原词、常用缩写和译名用于检索。遇到同名异义或翻译错配时按实际含义区分，例如灯具遮光板与投影遮罩分别收录。完整标题和标题中的缩写优先于其他条目的关联别名。

## 内容与导航

| 文件 | 作用 |
| --- | --- |
| website/content/terms.json | 稳定 slug、双语名称/别名/摘要、练习提示、主领域、交叉领域、学习深度、关系和演示链接 |
| website/content/term-explanations.json | 每个 slug 独立保存双语场景、原理、案例、步骤、取舍、误区和参考来源 |
| website/content/glossary-categories.json | 12 个主领域的名称、说明和图标 |
| website/content/term-topics.json | 具体子主题；保留旧 topic 标识以兼容旧链接 |
| website/content/glossary-paths.json | 按学习目标排序的词条序列 |
| website/catalog/glossary-model.ts | URL 筛选与分页状态、主领域及交叉领域匹配 |
| website/catalog/glossary-index.ts | 分类、主题、深度、演示筛选、搜索和自动加载 |
| website/catalog/term-knowledge.ts | 详情页知识章节、前置概念、来源链接 |

每个词条必须有一个主领域。交叉领域用于发现同一概念，例如战争迷雾可以同时出现在玩法、关卡、AI 和渲染领域，因此分类按钮的数字不能相加当作总词条数。

学习深度使用 foundation、intermediate、advanced，对应基础、进阶、深入。详情中的 related 用于相近概念的对照；prerequisites 只表达真正的前置关系，不应用它表示“可能感兴趣”，也不能形成循环。

category、topic、level、path、q、lab、shown 保存于 URL。旧的 topic=material、topic=systems 等链接仍可打开。列表每次先展示 24 条，向下滚动继续加载，键盘用户也可使用加载按钮。进入词条后返回列表，会保留筛选条件与已展开数量。

6 条学习路线分别覆盖操作响应、清晰的 UI、稳定画面、玩法循环、帧率分析、NPC 行为。路线的顺序是编辑内容的一部分，不应由标题排序替代。

## 每个词条的内容标准

摘要先让读者理解“这是什么”。use 说明什么时候需要它，principle 解释工作方式，example 给出具体游戏场景。steps 应包含至少两项可执行动作，tradeoffs 说明取舍，pitfalls 指出具体误用方式。相近概念容易混淆时添加 comparison。

每个词条单独撰写各栏和项目自查问题。主题只用于分类和检索。相近概念应当选取能看出区别的案例，写清改变什么、观察什么、怎样判断结果。例如，检查纹理带宽时观察缓存命中和外部读取量，检查渲染目标带宽时关注附件格式和写回流量。内容回归会分别检查两种语言，拒绝重复段落或照搬其他词条的操作步骤。

中英文内容均为完整文本。引用使用原作者文章、官方文档、原始论文或实际项目源码，说明引用支持的范围。不要把 API 文档当作某个玩法必然有效的证明。项目例子与调参建议需要明确条件，不能把教学模型当作自动平衡算法或真实设备测量结果。

demos 只引用实际存在的独立效果，examples 只引用当前真实效果卡片。没有站内效果或独立演示的词条应设置 definitionOnly: true，并提供完整的实践说明与参考资料。页面会显示“项目自查”，不显示不存在的交互体验入口。不要为增加数量制造无关的效果链接。

## 独立概念演示

新增 8 个概念演示由 concept-labs.ts 和 concept-lab-models.ts 实现，前者负责界面，后者提供可独立验证的数学模型。

| slug | 能观察什么 | 模型范围 |
| --- | --- | --- |
| color-contrast | 文字与背景配色、对比度、两种字号的阈值 | 不透明 sRGB 文字对比度；并不代表完整无障碍检查 |
| easing-functions | 线性、二次与 smoothstep 的位置和瞬时速度 | 同距离、同时长的多项式示例，不等同于 CSS ease 关键字 |
| difficulty-curve | 基准增长与周期性恢复关 | 固定教学曲线，不预测玩家技能或通关率 |
| resource-sources-sinks | 固定收入、计划支出、真实支出和库存 | 每回合先收入后支出，无负库存、利息或交易模型 |
| attack-telegraph | 预备、生效和恢复三个阶段 | 时间轴演示，不模拟命中检测或玩家反应能力 |
| finite-state-machine | 巡逻、追击、攻击及转换条件 | 可见性和距离驱动的确定性示例，无路径规划或状态迟滞 |
| spring-damping | 欠阻尼、临界阻尼、过阻尼响应 | 相同初始位移、零初速度的线性弹簧解析解 |
| frame-budget | CPU/GPU 阶段与目标帧预算 | 流水线稳定吞吐的简化模型，不是输入延迟测量 |

动画默认暂停。支持显式播放、拖动时间线、减少动态效果设置，以及页面隐藏时暂停。销毁时清理动画和事件监听器。可见图形之外也提供文字数值与状态，避免只依靠颜色说明结果。

每个带 lab 的词条必须有 website/public/term-covers/<slug>.webp。封面应从真实演示捕获，不能用占位图片通过构建。现有法线、视线方向、透明裁剪、音频、跳跃、对照演示继续使用原实现。

## 多语言

所有新界面和说明沿用现有 12 语机制。中英文是结构化源文本，其余 10 语使用本地词典，运行时不调用翻译服务。新增标题、分类和容易误译的技术名词应进入 tools/i18n/overrides.json。这批新增词条在其他语言中大多保留英文技术名称，正文使用本地机器辅助翻译，尚未逐句进行母语审校。

更新内容后运行：

```sh
python tools/i18n/extract.py
python tools/i18n/translate.py
python tools/i18n/translate.py --validate-only
python tools/i18n/audit.py
```

公式、数字、变量、路径、网址与代码片段不能随语言改变。更多流程见 [多语言维护](i18n.md)。

## 验证

```sh
node tools/check-catalog.mjs
node --test tests/properties/glossary-model.test.mjs tests/properties/glossary-content.test.mjs tests/properties/concept-lab-models.test.mjs
npm run build
python tests/integrations/glossary-browser.py --base http://127.0.0.1:4901/GameDev-AI/
```

浏览器脚本使用已有运行地址，不负责启动或停止用户的开发服务器。它检查领域/主题/深度筛选、旧链接、学习路线、历史返回、语言切换、自动加载与键盘加载、12 语详细内容、窄屏布局，以及原有表面法线演示和应用案例。只读测试不会修改下架标记或提交管理操作。
