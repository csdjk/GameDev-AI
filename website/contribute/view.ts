import { localLanguage, translate, message } from "../language";
import { siteHeader } from "../ui/navigation";

export const lang = localLanguage();
export const t = (en: string, zh: string) => translate(en, zh, lang);
export const repo = "https://github.com/csdjk/GameDev-AI";
export const kinds = {
  shader: t("Material / shader", "材质 / Shader"),
  vfx: t("Visual effects", "视觉特效"),
  tool: t("Development tool", "开发工具"),
  plugin: t("Plugin", "插件"),
  workflow: t("Workflow", "工作流"),
  other: t("Other", "其他"),
};

const gallery = import.meta.env.BASE_URL + "?lang=" + lang + "#catalog";
const guide = repo + "/blob/main/" + (lang === "zh" ? "CONTRIBUTING.zh-CN.md" : "CONTRIBUTING.md");
const external = 'target="_blank" rel="noopener noreferrer"';

function field(id: string, label: string, control: string) {
  return `<div class="field"><label for="${id}">${label}</label>${control}</div>`;
}
function text(id: string, max: number, extra = "") {
  return `<input type="text" id="${id}" name="${id}" maxlength="${max}" ${extra}>`;
}
function url(id: string, extra = "") {
  return `<input type="url" id="${id}" name="${id}" maxlength="2048" autocomplete="off" spellcheck="false" ${extra}>`;
}

export function pageMarkup() {
  const primary = t("Continue to GitHub", "前往 GitHub 提交");
  return siteHeader("contribute", lang) + `
    <main class="contribution" id="main-content" tabindex="-1">
      <header class="intro">
        <a class="back" href="${gallery}">← ${t("Back to effects", "返回效果馆")}</a>
        <h1 id="contribute-title">${t("Share a case", "分享案例")}</h1>
        <p>${t("Paste a project link and describe what other developers can do with it.", "粘贴项目链接，简单介绍它的用途。")}</p>
      </header>
      <section class="gd-glass builder" id="builder" aria-labelledby="contribute-title">
        <form id="case-form" novalidate>
          <button type="submit" value="github" hidden>${primary}</button>
          <div class="source-head">
            <label for="source" class="url-label">${t("Project link", "项目链接")}</label>
            <label for="source-mode" class="files-label">${t("Source files", "项目源码")}</label>
            <select id="source-mode" name="source-mode" aria-label="${t("Submission method", "源码提交方式")}">
              <option value="url">${t("Share a link", "填写链接")}</option>
              <option value="bundled">${t("Upload files with my PR", "随 PR 上传源码")}</option>
            </select>
          </div>
          <div class="field" id="remote-source">
            ${url("source", `required aria-label="${t("Project link", "项目链接")}" placeholder="https://github.com/…"`)}
          </div>
          <p id="bundled-tip" class="hint" hidden>${message(
            "Your original code uses the {licenseLink} by default. Keep existing licenses and credits for third-party files. On GitHub, add your source or usage guide beside case.json on the same branch.",
            { licenseLink: `<a href="${repo}/blob/main/LICENSE" ${external}>${t("repository’s MIT license", "本仓库的 MIT 许可")}</a>` },
            "你提交的原创代码默认采用{licenseLink}。第三方文件保留原许可和署名。在 GitHub 的同一分支，把源码或使用文档放到 case.json 所在目录。", lang,
          )}</p>
          ${field("case-title", t("Case name", "案例名称"), text("case-title", 120, `required placeholder="${t("e.g. Water ripple shader", "例如，水面涟漪 Shader")}"`))}
          ${field("summary", t("What does it do?", "一句话介绍"), `<textarea id="summary" name="summary" rows="2" maxlength="600" required placeholder="${t("What can another developer do with it?", "例如，让角色经过水面时产生扩散的涟漪。")}"></textarea>`)}
          <div id="source-author" hidden></div>
          <details id="case-options" class="disclosure">
            <summary>${t("Add case details", "补充案例信息")}</summary>
            <div class="options">
              <div class="pair">
                ${field("kind", t("Category", "类别"), `<select name="kind" id="kind">${Object.entries(kinds).map(([key, label]) => `<option value="${key}" ${key === "other" ? "selected" : ""}>${label}</option>`).join("")}</select>`)}
                ${field("engines", t("Engines or platforms", "引擎或平台"), text("engines", 500, 'placeholder="Unity, WebGL"'))}
              </div>
              ${field("usage", t("How to use it", "使用方法"), `<textarea name="usage" id="usage" rows="3" maxlength="6000" placeholder="${t("How can someone try your case?", "其他人可以怎么体验这个案例？")}"></textarea>`)}
              <div class="pair" id="optional-author">
                ${field("author", t("Author or team", "作者或团队"), text("author", 100))}
                ${field("author-url", t("Author profile", "作者主页"), url("author-url", 'placeholder="https://…"'))}
              </div>
              ${field("demo", t("Demo or video", "演示或视频链接"), url("demo", 'placeholder="https://…"'))}
              <div class="field">
                <label for="cover">${t("Cover image", "封面图片")}</label>
                <input type="file" id="cover" accept="image/png,image/jpeg,image/webp" aria-describedby="cover-hint">
                <small id="cover-hint">${t("PNG, JPG or WebP, up to 5 MiB. Upload the same image beside case.json on GitHub.", "PNG、JPG 或 WebP，最大 5 MiB。提交时将同名图片与 case.json 一起上传。")}</small>
                <small id="cover-status" role="status"></small>
                <button type="button" id="undo-cover" hidden>${t("Undo removal", "撤销移除")}</button>
                <div id="cover-selected" hidden><span></span> <button type="button" id="remove-cover">${t("Remove cover", "移除封面")}</button></div>
              </div>
              <div class="pair">
                ${field("tags", t("Tags", "标签"), text("tags", 650, 'placeholder="PBR, ShaderLab"'))}
                ${field("slug", t("Case directory", "案例目录名"), text("slug", 64, `spellcheck="false" autocomplete="off" placeholder="${t("Generated from your case", "根据案例自动生成")}"`))}
              </div>
              <details id="license-options" class="disclosure">
                <summary>${t("Specify an existing license (optional)", "注明原项目许可（选填）")}</summary>
                ${field("license", t("License stated by the project", "原项目注明的许可"), text("license", 100, 'placeholder="Apache-2.0, BSD-3-Clause, …"'))}
              </details>
            </div>
          </details>
          <div class="submit-row">
            <a id="create-file" href="${repo}/new/main" class="action primary">${primary} <span aria-hidden="true">↗</span></a>
            <span id="submit-note" class="submit-note">${t("On GitHub, commit to a new branch, then choose Create pull request.", "在 GitHub 点 Commit changes…，提交到新分支，再点 Create pull request 送审。")}</span>
          </div>
          <p id="status" role="status" aria-live="polite"></p>
          <a id="manual-create" href="${repo}/new/main" hidden>${t("Continue to GitHub after copying ↗", "手动复制后继续前往 GitHub ↗")}</a>
        </form>
      </section>
      <details id="export-options" class="disclosure export">
        <summary>${t("Preview or export the case file", "预览或导出案例清单")}</summary>
        <div class="export-grid">
          <article class="preview-card" aria-label="${t("Case preview", "案例预览")}">
            <img id="preview-image" hidden alt="">
            <span id="preview-kind"></span><h2 id="preview-title"></h2><p id="preview-summary"></p>
            <small id="preview-credits"></small><div id="preview-chips"></div>
          </article>
          <div class="export-controls">
            <code id="preview-path" dir="ltr"></code>
            <div class="export-actions">
              <button class="action" type="submit" form="case-form" value="copy">${t("Copy JSON", "复制清单")}</button>
              <button class="action" type="submit" form="case-form" value="download">${t("Download case.json", "下载 case.json")}</button>
            </div>
            <details id="manifest-view" class="json-view"><summary>${t("View JSON", "查看 JSON")}</summary>
              <textarea id="manifest-json" rows="8" readonly spellcheck="false" aria-label="case.json"></textarea>
            </details>
          </div>
        </div>
      </details>
      <footer class="review-links">
        <a href="${repo}/issues/new?template=submit-case.yml" ${external}>${t("Recommend a project", "推荐他人的项目")} ↗</a>
        <a href="${guide}" ${external}>${t("Contribution guide", "投稿指南")} ↗</a>
        <a href="${repo}/pulls" ${external}>${t("View pull requests", "查看投稿进度")} ↗</a>
      </footer>
    </main>`;
}
