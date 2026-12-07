import { base, esc, lang, t } from "../catalog/data";
import {
  collectionNames,
  kindNames,
  loadUnityCards,
  loadUrpCards,
  skills,
  type GalleryItem,
} from "../catalog/gallery-items";
import { siteHeader } from "../ui/navigation";
import { copyText } from "../clipboard";
import { effectKey, nearDuplicates } from "./duplicates";
import "./curation.css";

type Change = { key: string; hidden: boolean };
type Snapshot = { hidden: string[]; revision?: string; baseline?: string[] };
const local =
  import.meta.env.DEV &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const endpoint = base + (local ? "__admin/curation" : "gallery-curation.json");
const workflow =
  "https://github.com/csdjk/GameDev-AI/actions/workflows/curate-gallery.yml";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const root = el("admin-root");
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
document.title = t("Manage effects", "效果馆管理") + " · GameDev-AI";
root.innerHTML =
  siteHeader("admin", lang) +
  `<main class="admin" id="main-content">
  <header class="admin-head"><h1>${t("Manage effects", "效果馆管理")}</h1><p>${t("Compare entries, then unlist or restore them. Published changes reach everyone.", "比对案例，选择要下架或恢复的条目。发布后所有访客都会看到更新。")}</p></header>
  <div class="admin-tools">
    <label class="admin-field">${t("Search entries", "搜索条目")}<input id="search-admin" type="search" placeholder="${t("Name, original path or ID", "效果名称、原始路径或 ID")}"></label>
    <label class="admin-field">${t("Visibility", "上架状态")}<select id="visibility"><option value="all">${t("All entries", "全部条目")}</option><option value="visible">${t("Listed", "已上架")}</option><option value="hidden">${t("Unlisted", "已下架")}</option></select></label>
    <label class="toggle"><input id="duplicates" type="checkbox">${t("Similar names", "疑似重复")}</label>
  </div>
  <div class="admin-groups">
    <section class="admin-panel" aria-label="${t("Entries", "条目列表")}">
      <div class="admin-listbar"><label><input type="checkbox" id="select-page">${t("Select page", "选择本页")}</label><small id="range"></small></div>
      <div id="rows" aria-busy="true"></div><nav class="admin-pager" aria-label="${t("Page navigation", "翻页")}"><button type="button" id="prev">${t("Previous", "上一页")}</button><span id="page-number"></span><button type="button" id="next">${t("Next", "下一页")}</button></nav>
    </section>
    <aside class="admin-changes">
      <h2>${t("Visibility changes", "上下架管理")}</h2><p id="selection"></p>
      <div class="admin-ops"><button id="hide">${t("Unlist selected", "下架所选")}</button><button id="restore">${t("Restore selected", "恢复所选")}</button><button id="clear-selection" hidden>${t("Clear selection", "清除选择")}</button></div>
      <div class="commit"><p id="summary"></p>
      <button id="save-local" class="primary" ${local ? "" : "hidden"}>${t("Save locally", "保存到本机")}</button>
      <button id="prepare" ${local ? "" : 'class="primary"'}>${t("Copy publishing list", "复制发布清单")}</button><button id="discard">${t("Discard pending changes", "撤销暂存")}</button>
      <details id="review" hidden><summary>${t("Review publishing list", "查看发布清单")}</summary><textarea id="commands" readonly rows="4" aria-label="${t("Publishing list", "发布清单")}"></textarea></details>
      <div id="release" hidden><p class="note">${t("In GitHub Actions, choose Run workflow on main, paste the list and confirm. Publishing requires repository write access.", "进入 GitHub Actions，点击 Run workflow，在 main 分支粘贴清单并运行。发布需要仓库写入权限。")}</p><a class="release-link" target="_blank" rel="noopener" href="${workflow}">${t("Open GitHub to publish ↗", "前往 GitHub 发布 ↗")}</a></div>
      </div><p class="admin-status" role="status" aria-live="polite" id="feedback"></p>
    </aside>
  </div></main>`;

const selected = new Set<string>();
const pending = new Map<string, boolean>();
const query = el<HTMLInputElement>("search-admin"),
  visibility = el<HTMLSelectElement>("visibility"),
  similar = el<HTMLInputElement>("duplicates");
const pageCheck = el<HTMLInputElement>("select-page");
const searchParams = new URLSearchParams(location.search);
const focused = searchParams.get("focus") ?? "";
let revision = "",
  listedHidden = new Set<string>(),
  baseHidden = new Set<string>(),
  items: GalleryItem[] = [],
  peers = new Map<string, Set<string>>();
let byId = new Map<string, GalleryItem>(),
  relatedTo = "",
  page = 1,
  loaded = false,
  busy = false;
let pageItems: GalleryItem[] = [];
const perPage = 24;
function feedback(text: string, error = false) {
  el("feedback").textContent = text;
  el("feedback").classList.toggle("error", error);
}
function effective(key: string) {
  return pending.get(key) ?? listedHidden.has(key);
}

function publishingChanges(): Change[] {
  const touched = new Set([...baseHidden, ...listedHidden, ...pending.keys()]);
  return [...touched]
    .filter((key) => baseHidden.has(key) !== effective(key) && byId.has(key))
    .sort()
    .map((key) => ({ key, hidden: effective(key) }));
}
function commands(changes: Change[]) {
  return changes
    .map((change) => (change.hidden ? "-" : "+") + change.key)
    .join(" \n");
}
const draftKey = "gallery-curation-draft:" + base;
function saveDraft() {
  try {
    if(pending.size) sessionStorage.setItem(draftKey,JSON.stringify([...pending]));
    else sessionStorage.removeItem(draftKey);
  } catch { /* In-memory editing is available when storage is disabled. */ }
}
function loadDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "[]");
    for(const [key, hidden] of saved) {
      if(byId.has(key) && typeof hidden==="boolean" && hidden!==listedHidden.has(key))
        pending.set(key,hidden);
    }
    saveDraft();
  } catch { /* Ignore an obsolete tab draft. */ }
}
function clearRelease() {
  el("release").hidden = true;
  feedback("");
}
function toolbar() {
  const changes = publishingChanges();
  const canHide = [...selected].some((key) => !effective(key)),
    canRestore = [...selected].some(effective);
  el("selection").textContent = t(
    `${selected.size} selected`,
    `已选 ${selected.size} 项`,
  );
  el<HTMLButtonElement>("hide").disabled = busy || !canHide;
  el<HTMLButtonElement>("restore").disabled = busy || !canRestore;
  el("clear-selection").hidden = !selected.size;
  el<HTMLButtonElement>("save-local").disabled = busy || !pending.size;
  el<HTMLButtonElement>("prepare").disabled = busy || !changes.length;
  el<HTMLButtonElement>("discard").disabled = busy || !pending.size;
  el("summary").textContent = local
    ? t(
        `${pending.size} unsaved · ${changes.length} to publish`,
        `待保存 ${pending.size} 项 · 待发布 ${changes.length} 项`,
      )
    : t(`${changes.length} changes to publish`, `待发布 ${changes.length} 项`);
  el("review").hidden = !changes.length;
  el<HTMLTextAreaElement>("commands").value = commands(changes);
  pageCheck.checked =
    !!pageItems.length &&
    pageItems.every((item) => selected.has(effectKey(item)));
  pageCheck.indeterminate =
    !pageCheck.checked &&
    pageItems.some((item) => selected.has(effectKey(item)));
  pageCheck.disabled = busy || !pageItems.length;
}
function render() {
  const needle = query.value.trim().normalize("NFKC").toLowerCase();
  const related = relatedTo
    ? new Set([relatedTo, ...(peers.get(relatedTo) ?? [])])
    : null;
  const matches = items.filter((item) => {
    const key = effectKey(item);
    if (related && !related.has(key)) return false;
    if (similar.checked && !peers.has(key)) return false;
    if (
      visibility.value !== "all" &&
      (visibility.value === "hidden") !== effective(key)
    )
      return false;
    if (!needle) return true;
    return [
      item.title.zh,
      item.title.en,
      key,
      item.path,
      item.slug,
      ...item.aliases.zh,
      ...item.aliases.en,
    ]
      .join(" ")
      .normalize("NFKC")
      .toLowerCase()
      .includes(needle);
  });
  if (similar.checked)
    matches.sort((a, b) => a.title[lang].localeCompare(b.title[lang], lang));
  const pages = Math.max(1, Math.ceil(matches.length / perPage));
  page = Math.max(1, Math.min(page, pages));
  const start = (page - 1) * perPage;
  pageItems = matches.slice(start, start + perPage);
  const rows = el("rows");
  const groupHeading = relatedTo
    ? `<div class="admin-listbar"><span>${esc(byId.get(relatedTo)?.title[lang])} · ${t("related names", "相似名称")}</span><button id="all-groups">${t("Show all", "查看全部")}</button></div>`
    : "";
  rows.innerHTML =
    groupHeading +
    (pageItems
      .map((item) => {
        const key = effectKey(item),
          hidden = listedHidden.has(key),
          staged = pending.has(key);
        const visibilityLabel = staged
          ? effective(key)
            ? t("Pending unlist", "待下架")
            : t("Pending restore", "待恢复")
          : hidden
            ? t("Unlisted", "已下架")
            : t("Listed", "已上架");
        const group = peers.get(key);
        const path = item.path || "skills/" + item.id;
        return `<div class="admin-row${key === focused ? " is-focus" : ""}" data-key="${esc(key)}"><label class="identify">
      <input type="checkbox" class="pick" data-key="${esc(key)}" ${selected.has(key) ? "checked" : ""} ${busy ? "disabled" : ""}><img class="admin-img" src="${esc(item.image)}" width="82" height="47" alt="" loading="lazy">
      <span class="admin-desc"><span class="admin-name">${esc(item.title[lang])}</span>
      <small class="meta">${esc(collectionNames[item.collection][lang])} · ${esc(kindNames[item.kind]?.[lang] ?? item.kind)} · <span class="state">${visibilityLabel}</span></small>
      <span class="admin-path">${esc(path)}</span></span></label>
      ${group && !related ? `<button type="button" data-peers="${esc(key)}" title="${t("Compare similarly named entries", "比对相似名称条目")}">${t("Similar", "相似")} ${group.size + 1}</button>` : ""}
      ${hidden ? "" : `<a href="${esc(item.href)}" target="_blank" rel="noopener">${t("Preview ↗", "预览 ↗")}</a>`}</div>`;
      })
      .join("") ||
      `<p class="admin-empty">${t("No matching entries.", "没有匹配的条目。")}</p>`);
  rows.setAttribute("aria-busy", String(!loaded));
  el("range").textContent = t(
    `${matches.length} entries`,
    `共 ${matches.length} 项`,
  );
  el("page-number").textContent = page + " / " + pages;
  el<HTMLButtonElement>("prev").disabled = page <= 1;
  el<HTMLButtonElement>("next").disabled = page >= pages;
  toolbar();
}
function stage(hidden: boolean) {
  if (busy) return;
  for (const key of selected) {
    if (listedHidden.has(key) === hidden) pending.delete(key);
    else pending.set(key, hidden);
  }
  selected.clear();
  saveDraft();
  clearRelease();
  render();
}
function adopt(state: Snapshot) {
  listedHidden = new Set(state.hidden);
  revision = state.revision ?? "";
  if (state.baseline) baseHidden = new Set(state.baseline);
}
async function start() {
  feedback(t("Loading entries…", "正在加载条目…"));
  const [unity, urp, state] = await Promise.all([
    loadUnityCards(),
    loadUrpCards(),
    fetch(endpoint, { cache: "no-store" }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as Snapshot;
    }),
  ]);
  items = [...skills, ...unity, ...urp];
  byId = new Map(items.map((i) => [effectKey(i), i]));
  peers = nearDuplicates(items);
  adopt(state);
  if (!state.baseline) baseHidden = new Set(state.hidden);
  loadDraft();
  if (byId.has(focused)) relatedTo = focused;
  loaded = true;
  render();
  feedback("");
}

el("rows").addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  if (!input.matches(".pick") || busy) return;
  const key = input.dataset.key!;
  if (input.checked) selected.add(key);
  else selected.delete(key);
  toolbar();
});
el("rows").addEventListener("click", (e) => {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!button) return;
  if (button.id === "all-groups") relatedTo = "";
  else if (button.dataset.peers) {
    relatedTo = button.dataset.peers;
    query.value = "";
    visibility.value = "all";
  }
  page = 1;
  render();
});
pageCheck.onchange = () => {
  for (const item of pageItems) {
    const key = effectKey(item);
    if (pageCheck.checked) selected.add(key);
    else selected.delete(key);
  }
  render();
};
el("clear-selection").onclick = () => {
  selected.clear();
  render();
};
query.oninput = () => {
  page = 1;
  relatedTo = "";
  render();
};
similar.onchange = () => {
  page = 1;
  relatedTo = "";
  render();
};
visibility.onchange = () => {
  page = 1;
  render();
};
el("next").onclick = () => {
  page++;
  render();
};
el("prev").onclick = () => {
  page--;
  render();
};
el("hide").onclick = () => stage(true);
el("restore").onclick = () => stage(false);
el("discard").onclick = () => {
  pending.clear();
  saveDraft();
  clearRelease();
  render();
};
el("prepare").onclick = async () => {
  const value = commands(publishingChanges());
  if (!value) return;
  el("release").hidden = false;
  el<HTMLDetailsElement>("review").open = true;
  const ok = await copyText(value);
  if (value !== commands(publishingChanges())) return;
  el<HTMLDetailsElement>("review").open = !ok;
  if (!ok) {
    el<HTMLTextAreaElement>("commands").select();
  }
  feedback(
    ok
      ? t(
          "List copied. Open GitHub to publish.",
          "清单已复制，可以前往 GitHub 发布。",
        )
      : t("Select and copy the list above.", "请手动复制上方已选中的清单。"),
  );
};
el("save-local").onclick = async () => {
  if (!local || busy || !pending.size) return;
  busy = true;
  toolbar();
  clearRelease();
  try {
    const changes = [...pending].map(([key, hidden]) => ({ key, hidden }));
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, changes }),
    });
    if (r.status === 409) {
      adopt(await r.json());
      for (const [key, value] of pending)
        if (listedHidden.has(key) === value) pending.delete(key);
      feedback(
        t(
          "Another editor saved changes. Review the updated list and save again.",
          "其他编辑页已保存改动。请核对更新后的列表，再次保存。",
        ),
        true,
      );
    } else if (r.ok) {
      adopt(await r.json());
      pending.clear();
      saveDraft();
      feedback(
        t(
          "Saved locally. Copy the publishing list to update the public site.",
          "已保存到本机。复制发布清单即可更新公开站点。",
        ),
      );
    } else throw Error(String(r.status));
  } catch (e) {
    feedback(
      t(
        "Could not save. Retry after checking the dev server.",
        "保存失败，请检查本机开发服务后重试。",
      ) +
        " (" +
        String(e) +
        ")",
      true,
    );
  } finally {
    busy = false;
    render();
  }
};
el("language").onclick = () => {
  const u = new URL(location.href);
  u.searchParams.set("lang", lang === "zh" ? "en" : "zh");
  location.href = u.href;
};
toolbar();
void start().catch(() => {
  feedback(
    t(
      "Could not load the gallery or visibility list. Reload to try again.",
      "条目或上下架清单加载失败，请刷新重试。",
    ),
    true,
  );
});
