# 向 GameDev-AI 贡献案例

[English](CONTRIBUTING.md) · [投稿入口](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh) · [社区案例库](https://csdjk.github.io/GameDev-AI/community/?lang=zh)

欢迎分享材质与 Shader、视觉特效、游戏开发工具、引擎插件和制作流程。Unity、Unreal、Godot、Cocos、Web 及跨引擎工具均可投稿。标题、简介和使用步骤可以先选用一种语言。

## 推荐已有作品

打开[推荐表单](https://github.com/csdjk/GameDev-AI/issues/new?template=submit-case.yml)，说明作品解决的问题、适用引擎及版本，贴上原作者与源码地址。可以在描述框中拖入截图或演示视频。推荐他人作品时请保留原作者署名和许可证信息。提交后可在同一个 Issue 跟进讨论、补充材料或认领实现。维护者或其他贡献者可以把已确认的推荐整理为 PR。

## 提交可收录的案例

1. 先[搜索社区案例](https://csdjk.github.io/GameDev-AI/community/?lang=zh)，确认该项目是否已有条目。若有，请在详情页点击「改进此案例」更新原条目。
2. 在[投稿页](https://csdjk.github.io/GameDev-AI/contribute/?lang=zh)填写名称、用途、安装或使用步骤、引擎、作者、许可证与源码地址，生成 `case.json`。也可直接参考[实际收录的清单](community/cases)。英文或中文各写一份时，用 `{"zh":"…","en":"…"}`。
3. 在自己的 Fork 分支中新建 `community/cases/<slug>/case.json`。例如 `my-water-tool`，名称采用小写字母、数字和单连字符。在网页投稿时可直接打开 GitHub 文件编辑器，粘贴生成的内容。
4. 外部开源项目可填写 HTTPS 源码链接。若把源码一同提交，在 `source` 填 `"."`，通过 GitHub 的 **Add file → Upload files** 或 Git 把源码、使用说明和所需的授权说明放到同一案例目录。封面可选，使用同目录下的 PNG、JPEG 或 WebP，最大 5 MiB；`cover` 填文件名。演示地址填 `demo`。桌面插件可以提供录屏和最短可验证的操作步骤。
5. 从 Fork 分支向 `csdjk/GameDev-AI:main` 创建 Pull Request。说明如何验证，若有关联推荐，在正文写 `Closes #编号`。从站内点到 GitHub 编辑器只会开始编辑，最后仍要在 GitHub 点 **Create pull request** 才完成提交。

上传外部工程时请保留作者给出的许可与署名。第三方模型、贴图、字体等素材若无法随源码公开，可提供原出处、获取方法及可公开的替代预览。

## 本地预览与审核

从项目根目录运行以下命令，使用 Node.js 24。

```sh
node tools/check-community.mjs
npm ci
npm run dev
```

在开发服务地址后打开 `/GameDev-AI/community/?case=<slug>&lang=zh`，检查卡片、封面、作者、源码、演示和使用步骤。浏览现有项目的[交互效果馆](https://csdjk.github.io/GameDev-AI/)可参考 Three.js 展台、首帧封面与可调参数的实现。带原生交互预览的作品可以在同一 PR 中提交相应的渲染集成。

维护者在 PR 的 **Checks** 查看案例校验结果。在对应的 Actions 运行摘要中检查条目变化，并可下载离线预览核对封面与内容。请实际打开源码和演示、复核署名与授权、按步骤试用，并检查是否重复。可在 PR 提出修改，后续提交会重新校验。确认收录后合并到 `main`，GitHub Pages 随后更新。每个案例详情都可发起后续修订。
