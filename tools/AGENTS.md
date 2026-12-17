# 工具与证据

## 清单与变更

- 以当前注册表和实际公开状态统计卡片，另列可重放隐藏链接、合并预设、历史跳转和独立示例。核对 `website/content/preview-media.json`、`website/content/gallery-curation.json` 和 `website/content/gallery-removals.json`，按键比较变更前后的增减与去向，避免重复或误下架。
- 调整编目逻辑时检查 `tools/check-gallery-curation.mjs`。修改复制或下载工具时遵守[站点与交付](../docs/agents/站点与交付.md)。涉及渲染依赖、计时或差分时遵守[渲染与迁移](../docs/agents/渲染与迁移.md)。

## 全馆验收

- 按[逐例验证流程](../docs/rendering/standard/README.md)在改动前冻结当前工作区的生产构建，基线与候选不得使用同一构建。保存固定条件原图、差分、局部最低分、交互与逐轮原始数据。区分原有缺陷与新增回归，只有构建、设备、缓存与脚本口径一致时才能续跑。
- `npm test` 运行项目回归。`node tools/render-standard.mjs --strict --files` 单独核对冻结批次的证据，脚本中的数量和来源断言仅适用于对应基线。清单变化时先查明差异，另存新批次证据，保留历史报告和原断言的校验能力。
