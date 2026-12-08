import { copyText } from "../clipboard";
import { kinds, lang, pageMarkup, repo, t } from "./view";
import "./page.css";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(id);
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
document.title = t("Contribute a case", "贡献案例") + " · GameDev-AI";
el("app").innerHTML = pageMarkup();

const form = el<HTMLFormElement>("case-form");
const create = el<HTMLAnchorElement>("create-file");
const coverInput = el<HTMLInputElement>("cover");
const previewImage = el<HTMLImageElement>("preview-image");
const jsonField = el<HTMLTextAreaElement>("manifest-json");
const storageKey = "gamedev-ai:contribution-draft:v1";
const fields = ["case-title","kind","slug","summary","usage","engines","tags","author","license","author-url","source-mode","source","demo"];
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const coverPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i;
const existing = new Set(Object.keys(import.meta.glob("../../community/cases/*/case.json")).map(path => path.split("/").at(-2)));
const caseOptions = el<HTMLDetailsElement>("case-options");
const submitNote = el("submit-note");
const readyNote = submitNote.textContent;
let suggestTitle = true;
let coverName = "";
let coverObjectURL = "";

function readDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (!draft || typeof draft !== "object") return;
    for (const name of fields) {
      if (typeof draft[name] !== "string") continue;
      const field = input(name);
      if (field instanceof HTMLSelectElement && !Array.from(field.options).some(x => x.value === draft[name])) continue;
      field.value = draft[name];
    }
    // Older drafts contain explicitly typed case names and directory overrides.
    suggestTitle = typeof draft.suggestTitle === "boolean" ? draft.suggestTitle : !value("case-title");
    caseOptions.open = draft.optionsOpen === true;
    el<HTMLDetailsElement>("license-options").open = Boolean(value("license"));
    if (typeof draft.cover === "string" && draft.cover.length <= 128 && coverPattern.test(draft.cover)) coverName = draft.cover;
  } catch { /* The form also works without tab storage. */ }
}
function saveDraft() {
  try {
    const draft = Object.fromEntries(fields.map(name => [name, input(name).value]));
    sessionStorage.setItem(storageKey, JSON.stringify({ ...draft, cover: coverName, suggestTitle, optionsOpen: caseOptions.open }));
  } catch { /* The form also works without tab storage. */ }
}
function list(value: string) {
  const unique = new Map<string, string>();
  for (const raw of value.split(/[,，\n]/)) {
    const name = raw.trim(), key = name.toLowerCase();
    if (name && !unique.has(key)) unique.set(key, name);
  }
  return Array.from(unique.values());
}
function isHTTPS(value: string) {
  try {
    const url = new URL(value);
    return /^https:\/\//i.test(value) && value.length <= 2048 && !/[\s\\\u0000-\u001f]/.test(value)
      && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}
const value = (name: string) => input(name).value.trim();

function repositoryName(raw: string) {
  if (!isHTTPS(raw)) return "";
  const url = new URL(raw);
  const [owner, project, section] = url.pathname.slice(1).split("/");
  if (url.host !== "github.com" || !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner)) return "";
  if (/^(?:orgs|users|settings|topics|features|marketplace|collections|sponsors|events|login|apps|about|enterprise|solutions|security|readme)$/i.test(owner)) return "";
  if (!project || !/^[a-z0-9_.-]{1,104}$/i.test(project) || (section && !["tree", "blob", "releases", "wiki"].includes(section))) return "";
  return project.replace(/\.git$/i, "");
}

function updateSuggestedTitle() {
  if (suggestTitle) input("case-title").value = value("source-mode") === "url" ? repositoryName(value("source")) : "";
}

function directoryName(title: string) {
  if (!title) return "";
  let base = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 64).replace(/^-+|-+$/g, "");
  if (!base) {
    // Chinese and other non-Latin names still get a stable, portable URL.
    let hash = 2166136261;
    for (const char of title) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
    base = "case-" + (hash >>> 0).toString(36);
  }
  let candidate = base;
  for (let n = 2; existing.has(candidate); n++) {
    const suffix = "-" + n;
    candidate = base.slice(0, 64 - suffix.length).replace(/-+$/, "") + suffix;
  }
  return candidate;
}

function refresh() {
  const title = value("case-title"), author = value("author"), license = value("license");
  const suggestedSlug = directoryName(title);
  const slug = value("slug") || suggestedSlug;
  el<HTMLInputElement>("slug").placeholder = suggestedSlug || t("Generated from the name", "根据名称自动生成");
  const engines = list(value("engines")), tags = list(value("tags"));
  const bundled = value("source-mode") === "bundled";
  const source = input("source");
  source.disabled = bundled;
  source.required = !bundled;
  input("author").required = bundled;
  el("remote-source").hidden = bundled;
  el("bundled-tip").hidden = !bundled;

  const required = t("Enter a value for this field.", "请填写此项。");
  for (const name of fields) {
    const field = input(name);
    field.setCustomValidity(field.required && !field.disabled && !field.value.trim() ? required : "");
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      if (!field.disabled && field.maxLength > 0 && field.value.length > field.maxLength) {
        field.setCustomValidity(t("Shorten this field to " + field.maxLength + " characters.", "此项最多可填写 " + field.maxLength + " 个字符。"));
      }
    }
    if (!field.disabled && /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(field.value))
      field.setCustomValidity(t("Remove control characters from this field.", "请删除字段中的控制字符。"));
  }
  if (slug && (!slugPattern.test(slug) || slug.length > 64)) {
    input("slug").setCustomValidity(t("Use 1–64 lowercase letters, numbers or single hyphens between words.", "请输入 1–64 个小写英文字母、数字或词间单连字符。"));
  } else if (existing.has(slug)) {
    input("slug").setCustomValidity(t("This directory exists. Choose another name, or edit the original entry in GitHub.", "这个目录已存在。请换一个标识，或在 GitHub 编辑已有案例。"));
  }
  if (engines.length > 8 || engines.some(x => x.length > 48)) {
    input("engines").setCustomValidity(t("Use up to 8 platforms with up to 48 characters each.", "最多 8 个引擎或平台，每项最多 48 字符。"));
  }
  if (tags.length > 12 || tags.some(x => x.length > 48)) {
    input("tags").setCustomValidity(t("Use up to 12 tags with up to 48 characters each.", "最多 12 个标签，每项最多 48 字符。"));
  }
  for (const name of ["source","author-url","demo"]) {
    if (input(name).disabled || !value(name)) continue;
    if (!isHTTPS(value(name))) input(name).setCustomValidity(t("Enter an HTTPS address without login details.", "请输入不含账号密码的 HTTPS 链接。"));
  }

  if (value("author-url") && !author) input("author").setCustomValidity(t(
    "Add the name that goes with this profile.", "请补充此作者主页对应的署名。",
  ));
  const kind = value("kind") as keyof typeof kinds;
  const manifest = {
    title, summary: value("summary"), source: bundled ? "." : value("source"),
    ...(kind !== "other" ? { kind } : {}),
    ...(value("usage") ? { usage: value("usage") } : {}),
    ...(engines.length ? { engines } : {}), ...(tags.length ? { tags } : {}),
    ...(author ? { author: { name: author, ...(value("author-url") ? { url: value("author-url") } : {}) } } : {}),
    ...(license ? { license } : {}),
    ...(value("demo") ? { demo: value("demo") } : {}),
    ...(coverName ? { cover: coverName } : {}),
  };
  jsonField.value = JSON.stringify(manifest, null, 2) + "\n";
  el("preview-kind").textContent = kinds[kind];
  el("preview-title").textContent = title || t("Your case name", "你的案例名称");
  el("preview-summary").textContent = manifest.summary || t("Your description will appear here.", "这里会显示你填写的简介。");
  const previewLicense = license || (bundled ? t("MIT (original code)", "MIT（原创代码）") : "");
  el("preview-credits").textContent = [author, previewLicense].filter(Boolean).join(" · ");
  const chips = [...engines, ...tags].map(label => {
    const chip = document.createElement("span");
    chip.textContent = label;
    return chip;
  });
  el("preview-chips").replaceChildren(...chips);
  el("cover-selected").hidden = !coverName;
  el("cover-selected").querySelector("span")!.textContent = coverName;
  const path = "community/cases/" + (slug || "<slug>") + "/case.json";
  el("preview-path").textContent = path;
  const url = new URL(repo + "/new/main");
  if (slugPattern.test(slug)) url.searchParams.set("filename", path);
  el<HTMLAnchorElement>("manual-create").href = url.href;
  url.searchParams.set("value", jsonField.value);
  // Leave room for GitHub's encoded sign-in / fork redirect.
  const prefilled = url.href.length <= 1800;
  create.href = prefilled ? url.href : el<HTMLAnchorElement>("manual-create").href;
  submitNote.textContent = prefilled ? readyNote : t(
    "Paste the copied case file on GitHub, commit to a new branch and create a pull request.", "清单较长，请在 GitHub 粘贴复制的内容，提交到新分支后创建 PR。",
  );
}

function updateDraft() {
  el("status").textContent = "";
  el("manual-create").hidden = true;
  refresh();
  saveDraft();
}
function clearCover() {
  coverName = "";
  coverInput.value = "";
  coverInput.setCustomValidity("");
  if (coverObjectURL) URL.revokeObjectURL(coverObjectURL);
  coverObjectURL = "";
  previewImage.hidden = true;
  previewImage.onerror = null;
  previewImage.removeAttribute("src");
}
async function matchesImageType(file: File) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (/\.png$/i.test(file.name)) return [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => head[i] === n);
  if (/\.webp$/i.test(file.name)) return String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WEBP";
  return head[0] === 255 && head[1] === 216 && head[2] === 255;
}
coverInput.addEventListener("change", async () => {
  const file = coverInput.files?.[0];
  if (!file) return;
  coverInput.setCustomValidity(t("Reading the cover…", "正在读取封面……"));
  const ok = coverPattern.test(file.name) && file.name.length <= 128 && file.size > 0 && file.size <= 5 * 1024 * 1024
    && await matchesImageType(file).catch(() => false);
  if (coverInput.files?.[0] !== file) return;
  coverInput.setCustomValidity("");
  if (!ok) {
    const message = t("Choose a nonempty PNG, JPG or WebP up to 5 MiB. Use a filename of up to 128 ASCII letters, numbers, dots, underscores or hyphens, starting with a letter or number.", "请选择非空的 PNG、JPG 或 WebP，最大 5 MiB。文件名最多 128 字符，可含英文字母、数字、点、下划线和连字符，以字母或数字开头。");
    clearCover();
    updateDraft();
    el("status").textContent = message;
    coverInput.setCustomValidity(message);
    coverInput.reportValidity();
    coverInput.setCustomValidity("");
    return;
  }
  if (coverObjectURL) URL.revokeObjectURL(coverObjectURL);
  coverName = file.name;
  coverObjectURL = URL.createObjectURL(file);
  previewImage.onerror = () => {
    clearCover();
    updateDraft();
    el("status").textContent = t("This image could not be decoded. Choose another cover.", "无法解码该图片，请重新选择封面。");
  };
  previewImage.src = coverObjectURL;
  previewImage.hidden = false;
  updateDraft();
});
el("remove-cover").onclick = () => { clearCover(); updateDraft(); };
function onFieldChange(event: Event) {
  const control = event.target;
  if (!(control instanceof HTMLElement) || control === coverInput) return;
  if (control.id === "case-title") suggestTitle = !value("case-title");
  if (control.id === "source" || control.id === "source-mode") updateSuggestedTitle();
  if (control.id === "source-mode" && value("source-mode") === "bundled") caseOptions.open = true;
  updateDraft();
}
form.addEventListener("input", onFieldChange);
form.addEventListener("change", onFieldChange);
caseOptions.addEventListener("toggle", saveDraft);

function selectManifest() {
  el<HTMLDetailsElement>("export-options").open = true;
  el<HTMLDetailsElement>("manifest-view").open = true;
  jsonField.focus();
  jsonField.select();
}

function validate() {
  refresh();
  const invalid = form.querySelector(":invalid");
  if (invalid && caseOptions.contains(invalid)) {
    caseOptions.open = true;
    const nested = invalid.closest("details");
    if (nested) nested.open = true;
  }
  return form.reportValidity();
}

async function continueOnGitHub(event?: MouseEvent) {
  if (!validate()) { event?.preventDefault(); return; }
  const destination = create.href;
  const prefilled = new URL(destination).searchParams.has("value");
  const modified = event && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button === 1);
  if (prefilled && modified) {
    // The browser handles the tab/window choice. Keep a paste fallback for the editor.
    void copyText(jsonField.value);
    return;
  }
  event?.preventDefault();
  const tab = modified ? window.open("about:blank", "_blank") : null;
  if (tab) tab.opener = null;
  if (await copyText(jsonField.value) || prefilled) {
    if (tab) tab.location.replace(destination);
    else location.assign(destination);
  } else {
    tab?.close();
    selectManifest();
    el("manual-create").hidden = false;
    el("status").textContent = t("Copy the selected JSON, then continue to GitHub and paste it into the editor.", "请复制选中的清单，再前往 GitHub 粘贴。");
  }
}

create.addEventListener("click", event => void continueOnGitHub(event));
create.addEventListener("auxclick", event => {
  if (event.button === 1) void continueOnGitHub(event);
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  const action = (event.submitter as HTMLButtonElement | null)?.value;
  if (action !== "download" && action !== "copy") { await continueOnGitHub(); return; }
  if (!validate()) return;
  if (action === "download") {
    const file = URL.createObjectURL(new Blob([jsonField.value], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = file;
    link.download = "case.json";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(file), 1000);
    el("status").textContent = t("case.json is ready to add to your case directory.", "清单已生成，可将 case.json 加入案例目录。");
    return;
  }
  const copied = await copyText(jsonField.value);
  if (!copied) selectManifest();
  el("status").textContent = copied
    ? t("Copied. Paste the JSON into the GitHub file editor.", "清单已复制，可粘贴到 GitHub 文件编辑器。")
    : t("JSON selected. Copy it with your browser’s copy command.", "已选中清单，请使用浏览器的复制功能。");
});
el("language").onclick = () => {
  saveDraft();
  const url = new URL(location.href);
  url.searchParams.set("lang", lang === "zh" ? "en" : "zh");
  location.assign(url.href);
};
readDraft();
updateSuggestedTitle();
if (value("source-mode") === "bundled") caseOptions.open = true;
refresh();
