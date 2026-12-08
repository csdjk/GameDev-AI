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
    if (typeof draft.cover === "string" && draft.cover.length <= 128 && coverPattern.test(draft.cover)) coverName = draft.cover;
  } catch { /* The form also works without tab storage. */ }
}
function saveDraft() {
  try {
    const draft = Object.fromEntries(fields.map(name => [name, input(name).value]));
    sessionStorage.setItem(storageKey, JSON.stringify({ ...draft, cover: coverName }));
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

function refresh() {
  const title = value("case-title"), slug = value("slug"), author = value("author"), license = value("license");
  const engines = list(value("engines")), tags = list(value("tags"));
  const bundled = value("source-mode") === "bundled";
  const source = input("source");
  source.disabled = bundled;
  source.required = !bundled;
  el("remote-source").hidden = bundled;
  el("bundled-tip").hidden = !bundled;

  const required = t("Enter a value for this field.", "请填写此项。");
  for (const name of fields) {
    const field = input(name);
    field.setCustomValidity(field.required && !field.disabled && !field.value.trim() ? required : "");
    if (!field.disabled && /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(field.value))
      field.setCustomValidity(t("Remove control characters from this field.", "请删除字段中的控制字符。"));
  }
  if (slug && (!slugPattern.test(slug) || slug.length > 64)) {
    input("slug").setCustomValidity(t("Use 1–64 lowercase letters, numbers or single hyphens between words.", "请输入 1–64 个小写英文字母、数字或词间单连字符。"));
  } else if (existing.has(slug)) {
    input("slug").setCustomValidity(t("This directory exists. Choose another name, or edit the original entry in GitHub.", "这个目录已存在。请换一个标识，或在 GitHub 编辑已有案例。"));
  }
  if (!engines.length || engines.length > 8 || engines.some(x => x.length > 48)) {
    input("engines").setCustomValidity(t("Add 1–8 platforms with up to 48 characters each.", "请输入 1–8 个引擎或平台名称，每项最多 48 字符。"));
  }
  if (tags.length > 12 || tags.some(x => x.length > 48)) {
    input("tags").setCustomValidity(t("Use up to 12 tags with up to 48 characters each.", "最多 12 个标签，每项最多 48 字符。"));
  }
  for (const name of ["source","author-url","demo"]) {
    if (input(name).disabled || !value(name)) continue;
    if (!isHTTPS(value(name))) input(name).setCustomValidity(t("Enter an HTTPS address without login details.", "请输入不含账号密码的 HTTPS 链接。"));
  }

  const kind = value("kind") as keyof typeof kinds;
  const manifest = {
    title, summary: value("summary"), usage: value("usage"), kind, engines, tags,
    author: { name: author, ...(value("author-url") ? { url: value("author-url") } : {}) },
    license, source: bundled ? "." : value("source"),
    ...(value("demo") ? { demo: value("demo") } : {}),
    ...(coverName ? { cover: coverName } : {}),
  };
  jsonField.value = JSON.stringify(manifest, null, 2) + "\n";
  el("preview-kind").textContent = kinds[kind];
  el("preview-title").textContent = title || t("Your case name", "你的案例名称");
  el("preview-summary").textContent = manifest.summary || t("Your description will appear here.", "这里会显示你填写的简介。");
  el("preview-credits").textContent = [author, license].filter(Boolean).join(" · ");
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
  create.href = url.href;
  el<HTMLAnchorElement>("manual-create").href = url.href;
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
form.addEventListener("input", evt => {
  if (evt.target !== coverInput) updateDraft();
});
form.addEventListener("change", evt => {
  if (evt.target !== coverInput) updateDraft();
});
function selectManifest() {
  el<HTMLDetailsElement>("manifest-view").open = true;
  jsonField.focus();
  jsonField.select();
}
create.addEventListener("click", async event => {
  refresh();
  if (!form.reportValidity()) { event.preventDefault(); return; }
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const destination = create.href;
  if (await copyText(jsonField.value)) {
    location.assign(destination);
  } else {
    selectManifest();
    el("manual-create").hidden = false;
    el("status").textContent = t("Copy the selected JSON, then use the Continue link.", "请手动复制选中的清单，再点击继续前往 GitHub。");
  }
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  refresh();
  if (!form.reportValidity()) return;
  const action = (event.submitter as HTMLButtonElement | null)?.value ?? "copy";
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
refresh();
