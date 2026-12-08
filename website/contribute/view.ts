import { localLanguage } from "../language";
import { siteHeader } from "../ui/navigation";

export const lang = localLanguage();
export const t = (en: string, zh: string) => lang === "zh" ? zh : en;
export const repo = "https://github.com/csdjk/GameDev-AI";
export const kinds = {
  shader: t("Material / shader", "材质 / Shader"),
  vfx: t("Visual effects", "视觉特效"),
  tool: t("Development tool", "开发工具"),
  plugin: t("Plugin", "插件"),
  workflow: t("Workflow", "工作流"),
  other: t("Other", "其他"),
};
const library = import.meta.env.BASE_URL + "community/?lang=" + lang;
const guide = repo + "/blob/main/" + t("CONTRIBUTING.md", "CONTRIBUTING.zh-CN.md");
const external = 'target="_blank" rel="noopener noreferrer"';

function field(name: string, title: string, input: string, tip = "") {
  return `<div class="field"><label for="${name}">${title}</label>${input}${tip ? `<small id="${name}-hint">${tip}</small>` : ""}</div>`;
}

export function pageMarkup() {
  const text = (name: string, max: number, required = true, extra = "") =>
    `<input type="text" id="${name}" name="${name}" maxlength="${max}" ${required ? "required" : ""} ${extra}>`;
  const multiline = (name: string, max: number, rows: number, placeholder: string) =>
    `<textarea id="${name}" name="${name}" maxlength="${max}" required rows="${rows}" placeholder="${placeholder}"></textarea>`;
  const https = (name: string, required = false) =>
    `<input id="${name}" name="${name}" type="url" maxlength="2048" placeholder="https://…" ${required ? "required" : ""} autocomplete="off" spellcheck="false">`;
  return siteHeader("contribute", lang) + `
  <main class="contribution" id="main-content">
    <header class="intro"><a class="back" href="${library}">← ${t("Community library", "社区案例库")}</a>
      <h1>${t("Contribute a case", "贡献案例")}</h1>
      <p>${t("Share a shader, tool, plugin or workflow with game developers. A maintainer reviews each case before it appears in the library.", "把你的材质、特效、开发工具或插件分享给其他游戏开发者。维护者审核合并后，案例会出现在社区库中。")}</p>
    </header>
    <div class="routes">
      <section class="gd-glass route"><h2>${t("Recommend a project", "推荐项目")}</h2>
        <p>${t("Have a useful project or an effect to share? Open a GitHub Issue with a link, a short description and an optional screenshot.", "发现了好用的项目，或想先展示一个效果？在 GitHub 提案里贴上链接、用途和截图即可。")}</p>
        <a class="action" href="${repo}/issues/new?template=submit-case.yml" ${external}>${t("Recommend on GitHub ↗", "去 GitHub 填提案 ↗")}</a>
      </section>
      <section class="gd-glass route"><h2>${t("Submit a pull request", "提交可收录的案例")}</h2>
        <p>${t("Add a case file with the author, source and usage. Include your code and cover image in the same pull request if you have them.", "生成包含作者、源码和用法的案例清单。可以在同一个 PR 中附上代码和封面，也可以链接到已有仓库。")}</p>
        <a class="action primary" href="#builder">${t("Prepare my case ↓", "填写案例清单 ↓")}</a>
      </section>
    </div>
    <div class="review-links">
      <a href="${guide}" ${external}>${t("Contribution guide ↗", "投稿指南 ↗")}</a>
      <a href="${repo}/issues" ${external}>${t("Track proposals ↗", "查看提案进度 ↗")}</a>
      <a href="${repo}/pulls" ${external}>${t("Track pull requests ↗", "查看 PR 进度 ↗")}</a>
    </div>
    <section id="builder" class="builder" aria-labelledby="builder-title">
      <div class="builder-intro"><h2 id="builder-title" tabindex="-1">${t("Prepare a case", "填写案例清单")}</h2>
        <p>${t("Write in the language you use. Your draft stays in this tab until you take it to GitHub.", "用你熟悉的语言填写。草稿保存在当前标签页，准备好后再带到 GitHub。")}</p></div>
      <div class="workbench">
        <form id="case-form">
          <fieldset><legend>${t("About the case", "案例信息")}</legend>
            <div class="pair">${field("case-title", t("Case name", "案例名称"), text("case-title", 120))}
            ${field("kind", t("Category", "类型"), `<select name="kind" id="kind">${Object.entries(kinds).map(([id,label]) => `<option value="${id}">${label}</option>`).join("")}</select>`)}</div>
            ${field("slug", t("Directory name", "目录标识"), text("slug", 64, true, 'placeholder="toon-outline" spellcheck="false" autocomplete="off" aria-describedby="slug-hint"'), t("Use lowercase letters, numbers and single hyphens. This becomes the case’s permanent address.", "使用小写英文字母、数字和单个连字符。此标识用于案例的固定链接。"))}
            ${field("summary", t("What does it do?", "这个案例有什么用？"), multiline("summary", 600, 2, t("Outline a character using two passes…", "例如，为角色生成可调宽度的描边……")))}
            ${field("usage", t("How to use it", "如何使用"), multiline("usage", 6000, 3, t("Describe the setup, a first run and the expected result.", "写下配置步骤、最小操作和预期效果。")))}
            <div class="pair">${field("engines", t("Engines / platforms", "引擎 / 平台"), text("engines", 500, true, 'placeholder="Unity, WebGL" aria-describedby="engines-hint"'), t("Separate multiple entries with commas.", "多项之间用逗号分隔。"))}
            ${field("tags", t("Tags (optional)", "标签（选填）"), text("tags", 650, false, 'placeholder="PBR, ShaderLab"'))}</div>
          </fieldset>
          <fieldset><legend>${t("Credits and files", "署名与文件")}</legend>
            <div class="pair">${field("author", t("Author / team", "作者 / 团队"), text("author",100))}
            ${field("license", t("Project license", "项目许可证"), text("license",100,true,'placeholder="MIT, Apache-2.0, …"'))}</div>
            ${field("author-url", t("Author profile (optional)", "作者主页（选填）"), https("author-url"))}
            ${field("source-mode", t("Where are the source files?", "源码位置"), `<select id="source-mode" name="source-mode"><option value="url">${t("An existing HTTPS link", "已有源码链接")}</option><option value="bundled">${t("Include files with this PR", "随本次 PR 一起上传")}</option></select>`)}
            <div id="remote-source">${field("source", t("Source URL", "源码链接"), https("source", true))}</div>
            <p id="bundled-tip" class="file-tip" hidden>${t("Upload the source files or documentation alongside case.json in your fork. Include them on the same branch before opening the pull request.", "在自己的 Fork 中，将源码或使用文档与 case.json 放在同一目录，提交到同一分支后再发起 PR。")}</p>
            ${field("demo", t("Live demo or video (optional)", "演示或视频链接（选填）"), https("demo"))}
            <div class="field"><label for="cover">${t("Cover image (optional)", "封面（选填）")}</label>
              <input type="file" id="cover" accept="image/png,image/jpeg,image/webp" aria-describedby="cover-hint">
              <small id="cover-hint">${t("PNG, JPG or WebP, up to 5 MiB. Upload the same file beside case.json when you open the PR.", "支持 PNG、JPG、WebP，最大 5 MiB。提交时将同名图片与 case.json 一起上传。")}</small>
              <div id="cover-selected" hidden><span></span> <button type="button" id="remove-cover">${t("Remove cover", "移除封面")}</button></div>
            </div>
          </fieldset>
        </form>
        <aside class="gd-glass output" aria-labelledby="preview-heading">
          <h3 id="preview-heading">${t("Case preview", "案例预览")}</h3>
          <article class="preview-card">
            <img id="preview-image" hidden alt="">
            <span id="preview-kind"></span><h4 id="preview-title"></h4><p id="preview-summary"></p>
            <small id="preview-credits"></small><div id="preview-chips"></div>
          </article>
          <code id="preview-path" dir="ltr"></code>
          <div class="export-actions">
            <button class="action" type="submit" form="case-form" value="copy">${t("Copy JSON", "复制清单")}</button>
            <button class="action" type="submit" form="case-form" value="download">${t("Download case.json", "下载 case.json")}</button>
          </div>
          <details id="manifest-view"><summary>${t("Inspect generated JSON", "查看生成的 JSON")}</summary><textarea id="manifest-json" rows="8" readonly spellcheck="false" aria-label="Generated case.json"></textarea></details>
          <a id="create-file" class="action primary" href="${repo}/new/main">${t("Copy and open GitHub ↗", "复制并前往 GitHub ↗")}</a>
          <a id="manual-create" href="${repo}/new/main" hidden>${t("Continue after copying manually ↗", "手动复制后继续前往 GitHub ↗")}</a>
          <p class="next-step">${t("Paste the copied JSON into the file editor and commit to a branch in your fork. In the case directory, choose Add file → Upload files for code or a cover, then Compare &amp; pull request.", "将已复制的清单粘贴到 GitHub 编辑器，提交到自己 Fork 的分支。在案例目录点 Add file → Upload files 上传附带文件，再选 Compare &amp; pull request 发起审核。")}</p>
          <div class="output-links"><a href="${repo}/fork" ${external}>${t("Fork repository ↗", "创建 Fork ↗")}</a>
          <a href="${repo}/compare" ${external}>${t("Compare branches ↗", "选择分支发起 PR ↗")}</a></div>
          <p class="status" role="status" aria-live="polite" id="status"></p>
        </aside>
      </div>
    </section>
  </main>`;
}
