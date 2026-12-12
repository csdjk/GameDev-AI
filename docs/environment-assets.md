# 内置环境反射贴图

预览面板提供 6 个环境选项：保留原有默认摄影棚，另附 5 张真实 HDRI。所有资源随站点部署，运行时不请求 Poly Haven 的 API 或 CDN。

## 资源清单

| 预设 ID | 显示名称 | 来源 | 作者 | HDR 大小 | 缩略图大小 |
| --- | --- | --- | --- | ---: | ---: |
| `default` | 默认摄影棚 | 项目现有四灯板场景 | GameDev-AI | 无下载 | 840 B |
| `studio-soft` | 柔光摄影棚 | [studio_small_08](https://polyhaven.com/a/studio_small_08) | Sergej Majboroda | 1,508,872 B | 2,396 B |
| `studio-strip` | 条形灯摄影棚 | [photo_studio_01](https://polyhaven.com/a/photo_studio_01) | Sergej Majboroda | 1,597,273 B | 2,478 B |
| `interior` | 室内自然光 | [lebombo](https://polyhaven.com/a/lebombo) | Greg Zaal | 1,476,953 B | 2,112 B |
| `daylight` | 晴天草地 | [meadow_2](https://polyhaven.com/a/meadow_2) | Sergej Majboroda | 1,552,993 B | 6,146 B |
| `overcast` | 阴天户外 | [kloofendal_overcast](https://polyhaven.com/a/kloofendal_overcast) | Greg Zaal | 1,590,386 B | 4,186 B |

资源位于 `website/public/environments/`。HDR 与缩略图使用相同 ID 命名，例如 `studio-soft.hdr` 和 `studio-soft.webp`。`default` 仅提供缩略图，其反射继续由现有程序场景生成。

5 张 HDR 合计 **7,726,477 B（7.37 MiB）**；6 张缩略图合计 **18,158 B**。HDR 统一为 1024 × 512 的经纬全景 RGBE，缩略图统一为 256 × 128 WebP。

## 选择依据

- 柔光摄影棚：宽大的柔光箱和低对比环境，便于查看通用 PBR、粗糙度与材质底色。
- 条形灯摄影棚：天花荧光灯条和较明确的亮部，适合观察光滑表面、金属与涂层的高光带。
- 室内自然光：窗户、地面和室内墙面提供不同方向与暖冷色调的反射。
- 晴天草地：直射日光、蓝天与绿色环境，适合户外材质。
- 阴天户外：柔和天空照明，便于检查在低对比环境下的表面层次。

这些资源提供常见 DCC 材质预览场景风格，并非从 Photoshop 或 Blender 安装包抽取的素材。

## 来源与许可

五张 HDRI 均来自 [Poly Haven](https://polyhaven.com/)，以 [CC0](https://polyhaven.com/license) 发布，可随项目重新分发。原 HDR 文件保持不变，下载时与官方 API 给出的 MD5 和文件大小核对，另记录 SHA-256。缩略图从本地 HDR 派生，不使用网站示例渲染。作者与逐文件来源记录在公开目录的 `LICENSE.md` 和 `sources.json`。

`default.webp` 使用现有摄影棚四块灯板的真实参数，以浮点立方体相机渲染为经纬缩略图；没有重新设计环境。

## 加载与数值约束

- 初始默认摄影棚不增加 HDR 网络请求；选择外部预设时按需加载对应的一张贴图。
- 输入 HDR 保留真实线性高动态范围；缩略图经过单独的曝光、色调映射和 sRGB 输出，仅用于识别环境。
- 五张图在解码检查中均为有限、非负数。运行时使用 Three.js `HDRLoader` 的 `HalfFloatType`；加载器将超过半浮点范围的亮点安全限制为 65504。晴天环境仅有 5 个颜色分量超过该范围；原始 HDR 文件保持不变。FloatType 与 HalfFloatType 的实际解码检查均通过，没有 NaN 或 Infinity。
- HDR 的固定方向不在资源处理中旋转，旋转由场景参数统一控制。

## 使用与实现

入口为「参数 → 预览场景 → 环境反射」。缩略图支持鼠标、触屏和方向键选择；强度为 0–3 倍，旋转为 0–360°，背景显示独立开关。环境强度调整反射与环境光照，背景保留自身亮度，主光和补光仍由原有设置控制。

环境设置参与现有撤销、重做、场景重置、提示词和分享链接。URL 使用稳定的 `studio.environment` ID，以及 `studio.environmentIntensity`、`studio.environmentRotation`、`studio.environmentBackground`。未知 ID 回退到默认环境，默认值从分享链接省略。

- `studio-environment-presets.ts` 管理稳定 ID、显示名称与基于站点 BASE_URL 的资源路径。
- `studio-environment.ts` 负责按需解码、PMREM、异步切换和资源所有权。最多缓存两张已加载 HDR；新请求取消旧请求，迟到结果不能覆盖当前选择。失败保留上一个可用环境，并提供重试。
- 标准 PBR 使用 `scene.environment`；选择 HDRI 时暂时让显式局部反射探针跟随全局环境，返回默认或销毁时恢复原探针，原作者贴图不会被销毁。
- `environment-sampling.ts` 提供自定义 Shader 的线性全景、用户强度及世界到环境的逆旋转。Unity 的真实反射槽和 URP 冰、钻石、湿润表面接入同一状态；Interior Mapping 的房间贴图与天空教学内容纹理保留原采样。
- 背景和地面远处使用相同的环境方向，避免旋转后地平线不一致。关闭背景仍保留材质反射。
- 使用二维参考图的后处理预览不显示环境反射控件；不支持浮点渲染目标的设备继续使用现有预览路径。

## 维护与验证

`sources.json` 是资源溯源清单，包含下载地址、官方 MD5、SHA-256、分辨率、字节数、源线性范围、加权平均亮度以及缩略图生成说明。更换资源时同时更新来源清单、缩略图和对应预设名称。

本次准备过程的临时记录保存在 `Temp/environment-presets/asset-validation.json`；六项联系表为 `Temp/environment-presets/asset-contact-sheet.png`。所有文件均已检查可解码、尺寸符合约定，缩略图已目视复核。
