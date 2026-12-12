# Unity 原工具 / Original Unity tool

来源版本 / Source revision: `69839705e2c725d2aef19afe3cb5faf42ef05474`

- [ShaderStripper.cs](https://github.com/csdjk/LcL-Tools-Unity/blob/69839705e2c725d2aef19afe3cb5faf42ef05474/Editor/ShaderCollection/ShaderVariantStripper/ShaderStripper.cs)
- [ShaderStripperAssets.cs](https://github.com/csdjk/LcL-Tools-Unity/blob/69839705e2c725d2aef19afe3cb5faf42ef05474/Editor/ShaderCollection/ShaderVariantStripper/ShaderStripperAssets.cs)
- [完整仓库及配套编辑器代码](https://github.com/csdjk/LcL-Tools-Unity/tree/69839705e2c725d2aef19afe3cb5faf42ef05474)

## 中文

1. 获取原仓库，按其目录结构引入 ShaderCollection 及其引用的编辑器工具；原配置引用 Button/Rename 等自定义 Attribute，单独复制 ShaderStripper.cs 无法形成完整工具。
2. 创建 `LcL/ShaderVariantTools/ShaderStripperAssets` 资源。原工具扫描 Assets 下的此类资源，构建前初始化，并在 IPreprocessShaders 回调中处理变体。
3. 配置整 Shader 排除、PassType 排除、关键词及各自的保留 Shader 列表。构建时只有 Active 的配置生效。
4. 在工程副本验证目标平台：Meta Pass、立体渲染和编辑器关键词是否需要，取决于项目的烘焙、XR 与构建流程。网页默认值只是用于解释规则的样例。
5. 检查生成的 `ShaderVariantStripperOutput.txt` 与 `ShaderVariantBuildOutput.txt`，并验证场景、材质切换和运行时启用的关键词。

原版本的 `reservedShaderList` 没有字段初始化，使用前应初始化为空列表或增加 null 判断；配置缓存也需要覆盖直接构建 AssetBundle 等独立入口。网站没有改动原仓库。浏览器实验对此使用有定义的空集合行为。

## English

Fetch the original repository with its editor dependencies, create a ShaderStripperAssets asset, configure shader/pass/keyword exclusions and keyword-specific exceptions, then activate the configuration for a tested Unity build target. The browser is a sample rule visualization; it neither scans your project nor compiles shaders.

Initialize nullable reservedShaderList values and ensure configuration initialization covers every build entry point. Inspect both build and stripping logs, then check scenes and runtime material/keyword changes. Use the exact original source links above for the real plugin.
