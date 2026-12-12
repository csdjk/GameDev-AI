# 后处理参考图

偏 2D 的后处理统一使用用户提供的风景图作为输入，便于对比不同算法、参数和原图。
图片保存在 `website/public/media/post-process-reference.webp`（1920 × 1080，662,034 字节）。

## 选择输入

使用明确的允许列表，未分类的新效果继续使用原场景，避免把依赖场景数据的效果误变为平面图片。

- 原生：暗角、胶片颗粒、镜头畸变、锐化、白平衡、通道混合、Lift/Gamma/Gain、曲线、LUT。
- Unity：`website/unity/reference-input.ts`，包括纯图像模糊、调色、边缘检测、遮罩、故障、波纹和缩放。
- URP：`website/urp/post-input.ts` 中的 green / tint / gamma / heavy / chromatic / blur。
- Bloom、自发光、自动曝光、镜头光晕、HDR 色调映射、景深、运动模糊、深度/法线、AO、反射、光束和依赖几何边缘的抗锯齿演示保留专用场景。
- 毛玻璃等效果复用的模糊 pass 不独立替换输入。

## 渲染与生命周期

`preparePostReferenceImage(scene)` 必须在 `createStudio` 之前调用。
图片模式的 studio 默认关闭附加色调映射、曝光偏移、Bloom、AO 和暗角，让原图保持原有色彩。
演示自身的参数与 Shader 仍然正常工作；额外的 studio 控制仍由用户自行调整。

`await createPostReferenceImage(renderer, scene)` 在 studio 建立后挂载图片。
它隐藏现有场景对象，使用 sRGB 纹理和固定屏幕几何，按当前渲染视口居中裁切（cover），不会随相机旋转或把图拉伸。
图片加载完成后才发布预览 ready 状态。
返回的 `dispose()` 移除并释放纹理、材质、几何，恢复原场景可见性。

原图对照读取同一图片输入，效果侧使用原有后处理链。
图片预览隐藏不适用的聚焦操作，并禁用相机环绕；波纹等效果自身的点击交互继续保留。

## 验证与卡片素材

- `node --test tests/properties/post-reference.test.mjs`：分类边界，尤其是 Bloom/HDR/深度/运动/玻璃的保留规则。
- `python tests/integrations/post-reference-browser.py http://127.0.0.1:4900/GameDev-AI/`：图片加载、实际参数变化、原图对照、调色中性值、专用 3D 场景和手机比例。
- 封面由 `tools/capture-effect-covers.py` 对这次变更的条目重新捕获；原生条目同时更新悬停动画。
- 使用公共资源配置 `UNITY_ASSET_PROFILE=public`，刷新素材时不要加 `--resume`。
