# 向 GameDev-AI 贡献案例

[English](CONTRIBUTING.md) · [投稿入口](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh) · [效果馆](https://csdjk.github.io/GameDev-AI/?lang=zh#catalog)

欢迎分享游戏材质、Shader、特效、开发工具、引擎插件和制作流程。用中文或英文都可以。

## 提交一个项目链接

1. 打开[投稿页](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh)，贴上项目的 HTTPS 源码链接。GitHub 仓库链接会带出案例名称，你可以改成更好懂的名字。
2. 用一句话写清它解决的问题或能看到的效果。比如「在 Unity 中并排查看一张贴图的四个通道，排查遮罩打包错误」。
3. 在 GitHub 核对生成的 `case.json`，点右上角 **Commit changes…**。有仓库写入权限时，选择新建分支即可走投稿流程。外部贡献者按 GitHub 提示提交到自己 Fork 的分支。最后点 **Create pull request** 送审。审核通过并合并后，案例会在网站下次更新时收录到效果馆。若编辑器为空，可粘贴站内复制的清单。

引擎、分类、使用步骤和封面等都可选填。分享外部链接时可直接提交，链接指向的项目沿用原作者的许可。

## 源码、封面与后续修改

- **随 PR 上传文件**。选择「随 PR 上传源码」并填写作者。清单中的 `"source": "."` 表示文件随稿提交。选中刚提交清单的分支，进入同一案例目录，用 **Add file → Upload files** 放入源码或使用文档。审核会检查这些文件。
- **作品许可**。你有权授权、并贡献到本仓库的原创代码默认采用[仓库的 MIT 许可证](LICENSE)，无需手填。已有单独许可的文件请注明适用范围，并随文件保留原许可与署名，包括第三方模型、贴图和着色器。
- **附上封面或演示**。可以填写演示或录屏链接。封面支持 PNG、JPEG 或 WebP，最大 5 MiB。选好后把同名图片与清单一起提交。
- **改进或推荐**。在[效果馆](https://csdjk.github.io/GameDev-AI/?lang=zh#catalog)按名称或作者搜索已收录的案例，打开详情后点「在 GitHub 改进此案例」。仅想提供线索时，可在[推荐表单](https://github.com/csdjk/GameDev-AI/issues/new?template=submit-case.yml)用标题写项目名或用途，再贴链接或附件。

## 手动编辑和审核

也可以直接在 Fork 中新增 `community/cases/<slug>/case.json`。外链案例最少包含 `title`、`summary` 和 `source`。目录名使用小写字母、数字和词间单连字符。如需提供双语内容，`title`、`summary` 和 `usage` 都可以写成包含 `zh` 和 `en` 字段的对象。带原生交互的案例可以在同一 PR 提交[效果馆](https://csdjk.github.io/GameDev-AI/?lang=zh#catalog)的 Three.js 预览。

本地使用 Node.js 24，在仓库根目录执行 `node tools/check-community.mjs`。预览网站时运行 `npm ci` 和 `npm run dev`，打开 `/GameDev-AI/community/?case=<slug>&lang=zh`。

维护者在 PR 的 **Checks** 中查看校验、变更摘要及可下载的离线预览，核对内容、实际效果、署名、授权和重复案例，再决定是否合并。
