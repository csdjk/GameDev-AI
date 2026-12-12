## 效果目标
制作 Shader 变体裁剪规则实验，展示 48 组示例组合的保留、剔除与命中原因，帮助配置 Unity 构建规则。

## 预览场景
深灰摄影棚中，两列可点选方块分别对应两个 Shader。青色与暗红色区分保留和裁剪，显示准确统计与选中项详情，支持相机环绕、缩放和重置。

## 实现方法
生成 Demo/Lit、Demo/Character 两个 Shader，各有 ForwardBase、ShadowCaster、Meta 三个 Pass，以及 STEREO_INSTANCING_ON、EDITOR_VISUALIZATION、LIGHTMAP_ON 的八种组合。按启用状态、整 Shader/Pass 排除、关键词规则豁免、精确关键词匹配的顺序计算。可导出标记 sampleOnly 的逐条 JSON 决策报告。

## 当前参数
启用裁剪 {{active}}；裁剪立体渲染关键词 {{stripStereo}}；裁剪编辑器可视化 {{stripEditor}}；裁剪 Meta Pass {{stripMeta}}；角色 Shader 豁免关键词规则 {{reserveCharacter}}；整 Shader 剔除项 {{excludeShader}}；显示范围 {{view}}。

## 验收标准
保留与裁剪集合互斥且覆盖全部 48 个示例组合。关闭裁剪保留全部。关键词豁免不能覆盖整 Shader 或 Pass 排除。完全相同的关键词才匹配。示例计数不代表用户工程实际编译量，导出报告不冒充 Unity 配置。

## 交付内容
交付可直接运行的 TypeScript、Three.js 与 Vite 示例、独立规则函数和穷举验证，附带原生 Unity 工具使用说明。支持参数调整、报告导出和完整监听器、纹理、网格及 Blob URL 清理。
