import { captureLayout } from "../ui/motion";
import { meadowKey } from "../catalog/field-presets";
import { compositionChildren } from "../catalog/visibility";
import { watchSearch } from "../search-input";
import { base, esc, lang, t, localized, message } from "../catalog/data";
import {
  collectionNames,
  kindNames,
  loadUnityCards,
  loadUrpCards,
  rawSkills,
  type GalleryItem,
} from "../catalog/gallery-items";
import { localGalleryEditor, siteHeader } from "../ui/navigation";
import { showCopyFeedback } from "../ui/feedback";
import { copyText } from "../clipboard";
import { effectKey, nearDuplicates } from "./duplicates";
import { applyCardOverride, type CardOverride, type CardOverrides } from "../catalog/card-overrides";
import { editCard, sameCard } from "./card-editor";
import { adminSearchText, mountStats } from "./stats";
import "./curation.css";

export type Change = { key: string; hidden?: boolean; card?: CardOverride | null; expectedCard?: CardOverride | null };
export type Snapshot = { hidden: string[]; revision: string; cards?: CardOverrides; baseline?: string[]; baselineCards?: CardOverrides; keys?: Set<string> };
type RemoteEditor = {
  request: (revision?: string, changes?: Change[]) => Promise<{snapshot: Snapshot; saved: boolean}>;
  signOut: () => Promise<void>;
};
let remote: RemoteEditor | undefined;
const online = !localGalleryEditor;
const endpoint = base + "__admin/curation";
const workflow =
  "https://github.com/csdjk/GameDev-AI/actions/workflows/curate-gallery.yml";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const root = el("admin-root");
document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
document.title = t("Manage effects", "效果馆管理") + " · GameDev-AI";
root.innerHTML =
  siteHeader("admin", lang) +
  `<main class="admin" id="main-content" tabindex="-1">
  <header class="admin-head"><h1>${t("Manage effects", "效果馆管理")}</h1>
    <nav class="admin-sections"><button type="button" id="edit-section" aria-controls="editor" aria-pressed="true">${t("Manage entries","条目管理")}</button>
    <button type="button" id="stats-section" aria-controls="stats" aria-pressed="false">${t("Analytics","数据统计")}</button>
    ${online ? `<button id="editor-logout">${t("Sign out", "退出登录")}</button>` : ""}</nav>
  </header>
  <section id="stats" hidden></section>
  <div id="editor">
  <p class="admin-instructions">${online
    ? t("Save a card to publish it. Review listing changes before publishing them together.", "卡片保存后直接发布。上下架可先暂存，核对后一起发布。")
    : t("Edit cards and visibility locally. Publish your changes to update the public gallery.", "在本机编辑卡片、管理上下架，发布后对所有访客生效。")}</p>
  ${online ? '<section id="github-sync"></section>' : ""}
  <div class="admin-tools">
    <label class="admin-field">${t("Search entries", "搜索条目")}<input id="search-admin" type="search" aria-keyshortcuts="/" placeholder="${t("Name, original path or ID", "效果名称、原始路径或 ID")}"></label>
    <label class="admin-field">${t("Visibility", "上架状态")}<select id="visibility"><option value="all">${t("All entries", "全部条目")}</option><option value="visible">${t("Listed", "已上架")}</option><option value="hidden">${t("Unlisted", "已下架")}</option></select></label>
    <label class="toggle"><input id="duplicates" type="checkbox">${t("Similar names", "疑似重复")}</label>
  </div>
  <div class="admin-groups">
    <section class="admin-panel" aria-label="${t("Entries", "条目列表")}">
      <div class="admin-listbar"><label><input type="checkbox" id="select-page">${t("Select page", "选择本页")}</label><small id="range" role="status"></small></div>
      <div id="rows" aria-busy="true"></div><nav class="admin-pager" aria-label="${t("Page navigation", "翻页")}"><button type="button" id="prev">${t("Previous", "上一页")}</button><span id="page-number"></span><button type="button" id="next">${t("Next", "下一页")}</button></nav>
    </section>
    <aside class="admin-changes">
      <h2>${t("Changes", "变更管理")}</h2>
      <div class="admin-ops" id="admin-ops"><p id="selection"></p><button id="hide">${t("Unlist selected", "下架所选")}</button><button id="restore">${t("Restore selected", "恢复所选")}</button><button id="clear-selection" hidden>${t("Clear selection", "清除选择")}</button><div class="history-ops"><button type="button" id="undo-stage" hidden>${t("Undo", "撤销上一步")}</button><button type="button" id="redo-stage" hidden>${t("Redo", "重做")}</button></div><button type="button" id="show-pending" hidden>${t("Review changes", "查看变更")}</button></div>
      <div class="commit" id="commit-tools" tabindex="-1" hidden><p id="summary"></p>
      <button id="save-local" class="primary">${online ? t("Publish changes", "发布上下架变更") : t("Save locally", "保存到本机")}</button>
      <button id="prepare">${t("Copy publishing list", "复制发布清单")}</button><button id="discard">${t("Discard all pending changes", "清空全部暂存")}</button>
      <details id="review" hidden><summary>${t("Review publishing list", "查看发布清单")}</summary><textarea id="commands" readonly rows="4" aria-label="${t("Publishing list", "发布清单")}"></textarea></details>
      <div id="release" hidden><p class="note">${t("In GitHub Actions, choose Run workflow on main, paste the list and confirm. Publishing requires repository write access.", "进入 GitHub Actions，点击 Run workflow，在 main 分支粘贴清单并运行。发布需要仓库写入权限。")}</p><a class="release-link" target="_blank" rel="noopener" href="${workflow}">${t("Open GitHub to publish ↗", "前往 GitHub 发布 ↗")}</a></div>
      </div><p class="admin-status" role="status" aria-live="polite" id="feedback"></p><button id="retry-admin" type="button" hidden>${t("Retry", "重试")}</button>
    </aside>
  </div></div></main>`;

const selected = new Set<string>();
const pending = new Map<string, boolean>();
type Edit = { key: string; before: boolean; after: boolean };
const undoStack: Edit[][] = [], redoStack: Edit[][] = [];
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
let originals = new Map<string, GalleryItem>();
let cards: CardOverrides = {}, baselineCards: CardOverrides = {};
let pageItems: GalleryItem[] = [];
let groupOrigin: { query: string; visibility: string; similar: boolean; page: number; scroll: number; key: string } | undefined;
const searchNames = new Map<string, string>();
const perPage = 24;
function feedback(text: string, error = false) {
  el("feedback").textContent = text;
  el("feedback").classList.toggle("error", error);
}
function canSelect(key: string) {
  return key !== meadowKey || listedHidden.has(key);
}
function effective(key: string) {
  return pending.get(key) ?? listedHidden.has(key);
}

function publishingChanges(): Change[] {
  if (online) return [];
  const touched = new Set([...baseHidden, ...listedHidden, ...pending.keys(), ...Object.keys(baselineCards), ...Object.keys(cards)]);
  const result: Change[] = [];
  for (const key of [...touched].sort()) {
    if (!byId.has(key)) continue;
    const change: Change = { key };
    if (baseHidden.has(key) !== effective(key)) change.hidden = effective(key);
    if (!sameCard(cards[key], baselineCards[key])) {
      change.card = cards[key] ?? null;
      change.expectedCard = baselineCards[key] ?? null;
    }
    if ("card" in change || "hidden" in change) result.push(change);
  }
  return result;
}
function commands(changes: Change[]) {
  if (changes.some(change => "card" in change)) return JSON.stringify(changes, null, 2);
  return changes
    .map((change) => (change.hidden ? "-" : "+") + change.key)
    .join(" \n");
}
const draftKey = "gallery-curation-draft:" + base;
function saveDraft() {
  if (online) return;
  try {
    if(pending.size) sessionStorage.setItem(draftKey,JSON.stringify([...pending]));
    else sessionStorage.removeItem(draftKey);
  } catch { /* In-memory editing is available when storage is disabled. */ }
}
function loadDraft() {
  if (online) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "[]");
    for(const [key, hidden] of saved) {
      if(byId.has(key) && canSelect(key) && typeof hidden==="boolean" && hidden!==listedHidden.has(key))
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
  if (!loaded) el("page-number").parentElement!.hidden = true;
  const canHide = [...selected].some((key) => !effective(key)),
    canRestore = [...selected].some(effective);
  const outsidePage = selected.size - pageItems.filter(item => selected.has(effectKey(item))).length;
  el("selection").textContent = selected.size
    ? message("{count} selected", { count: selected.size }, "已选 {count} 项", lang) +
      (outsidePage ? message(" · {count} outside this page", { count: outsidePage }, " · 其中 {count} 项在其他页面", lang) : "")
    : !loaded ? "" : pending.size ? message("{count} pending", { count: pending.size }, "已暂存 {count} 项", lang)
      : changes.length ? message("{count} to publish", { count: changes.length }, "待发布 {count} 项", lang)
      : t("Select entries to change their visibility.", "勾选条目后可以下架或恢复。");
  el("hide").hidden = !canHide;
  el("restore").hidden = !canRestore;
  el("save-local").hidden = !pending.size;
  el("prepare").hidden = !changes.length;
  el("discard").hidden = !pending.size;
  el("summary").hidden = !pending.size && !changes.length;
  el("undo-stage").hidden = !undoStack.length;
  el("redo-stage").hidden = !redoStack.length;
  el<HTMLButtonElement>("undo-stage").disabled = busy;
  el<HTMLButtonElement>("redo-stage").disabled = busy;
  el("commit-tools").hidden = !changes.length && !pending.size;
  el("show-pending").hidden = !pending.size && !changes.length;
  el("admin-ops").classList.toggle("has-actions", !!selected.size || !!pending.size || !!changes.length || !!redoStack.length || !!undoStack.length);
  el<HTMLButtonElement>("hide").disabled = busy || !canHide;
  el<HTMLButtonElement>("restore").disabled = busy || !canRestore;
  el("clear-selection").hidden = !selected.size;
  el<HTMLButtonElement>("clear-selection").disabled = busy;
  el<HTMLButtonElement>("save-local").disabled = busy || !pending.size;
  el<HTMLButtonElement>("prepare").disabled = busy || !changes.length;
  el<HTMLButtonElement>("discard").disabled = busy || !pending.size;
  el("summary").textContent = online ? [...pending].map(([key, hidden]) =>
    (hidden ? t("Unlist · ", "下架 · ") : t("Restore · ", "上架 · ")) +
    (byId.has(key) ? localized(byId.get(key)!.title, lang) : key)).join("\n") :
    message("{pending} unsaved · {changes} to publish",
        { pending: pending.size, changes: changes.length },
        "待保存 {pending} 项 · 待发布 {changes} 项", lang);
  el("review").hidden = !changes.length;
  el<HTMLTextAreaElement>("commands").value = commands(changes);
  const selectable = pageItems.map(effectKey).filter(canSelect);
  pageCheck.checked = !!selectable.length && selectable.every(key => selected.has(key));
  pageCheck.indeterminate = !pageCheck.checked && selectable.some(key => selected.has(key));
  pageCheck.disabled = busy || !selectable.length;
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
    return searchNames.get(key)!.includes(needle);
  });
  if (similar.checked)
    matches.sort((a, b) => localized(a.title, lang).localeCompare(localized(b.title, lang), lang));
  const pages = Math.max(1, Math.ceil(matches.length / perPage));
  page = Math.max(1, Math.min(page, pages));
  const start = (page - 1) * perPage;
  pageItems = matches.slice(start, start + perPage);
  const rows = el("rows");
  const groupHeading = relatedTo
    ? `<div class="admin-listbar"><span>${esc(byId.has(relatedTo) ? localized(byId.get(relatedTo)!.title, lang) : "")} · ${t("related names", "相似名称")}</span><button id="all-groups">${groupOrigin ? t("Back to results", "返回筛选结果") : t("Show all", "查看全部")}</button></div>`
    : "";
  const finishMotion = captureLayout(rows, ".admin-row");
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
      <input type="checkbox" class="pick" data-key="${esc(key)}" ${selected.has(key) ? "checked" : ""} ${busy || !canSelect(key) ? "disabled" : ""}><img class="admin-img" src="${esc(item.image)}" width="82" height="47" alt="" loading="lazy">
      <span class="admin-desc"><span class="admin-name">${esc(localized(item.title, lang))}</span>
      <small class="meta">${esc(localized(collectionNames[item.collection], lang))} · ${esc(kindNames[item.kind] ? localized(kindNames[item.kind], lang) : item.kind)} · <span class="state">${visibilityLabel}</span></small>
      <span class="admin-path">${esc(path)}</span></span></label>
      <button type="button" class="edit-card" data-edit="${esc(key)}" aria-label="${esc(t("Edit card", "编辑卡片") + " · " + localized(item.title, lang))}" title="${t("Edit card", "编辑卡片")}" ${busy ? "disabled" : ""}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5 4 4m-14 10 4.6-1.1L20 7.6a2.8 2.8 0 0 0-4-4L5.8 14.3z"/></svg></button>
      ${group && !related ? `<button type="button" data-peers="${esc(key)}" title="${t("Compare similarly named entries", "比对相似名称条目")}">${t("Similar", "相似")} ${group.size + 1}</button>` : ""}
      ${hidden ? "" : `<a href="${esc(item.href)}" target="_blank" rel="noopener">${t("Preview ↗", "预览 ↗")}</a>`}</div>`;
      })
      .join("") ||
      `<div class="admin-empty"><p>${t("No matching entries.", "没有匹配的条目。")}</p><button type="button" id="reset-filters">${t("Clear filters", "清除筛选")}</button></div>`);
  finishMotion();
  rows.setAttribute("aria-busy", String(!loaded));
  el("range").textContent = message("{count} entries", { count: matches.length }, "共 {count} 项", lang);
  el("page-number").textContent = page + " / " + pages;
  el("page-number").parentElement!.hidden = pages <= 1;
  el<HTMLButtonElement>("prev").disabled = page <= 1;
  el<HTMLButtonElement>("next").disabled = page >= pages;
  toolbar();
}
function setVisibility(key: string, hidden: boolean) {
  if (listedHidden.has(key) === hidden) pending.delete(key);
  else pending.set(key, hidden);
}
function applyEdit(keys: Iterable<string>, target: (key: string) => boolean) {
  const edits: Edit[] = [];
  for (const key of keys) {
    const before = effective(key), after = target(key);
    if (before !== after) edits.push({ key, before, after });
  }
  if (!edits.length) return;
  for (const entry of edits) setVisibility(entry.key, entry.after);
  undoStack.push(edits);
  redoStack.length = 0;
  saveDraft();
  clearRelease();
  render();
}
function stage(hidden: boolean) {
  if (busy) return;
  const keys = [...selected];
  selected.clear();
  const count = keys.filter(key => effective(key) !== hidden).length;
  applyEdit(keys, () => hidden);
  feedback(hidden ? message("Staged {count} entries for removal.", { count }, "已暂存下架 {count} 项。", lang)
    : message("Staged {count} entries for restoration.", { count }, "已暂存恢复 {count} 项。", lang));
  el("undo-stage").focus({ preventScroll: true });
}
function travel(back: boolean) {
  if (busy) return;
  const from = back ? undoStack : redoStack, to = back ? redoStack : undoStack;
  const edits = from.pop();
  if (!edits) return;
  for (const entry of edits) setVisibility(entry.key, back ? entry.before : entry.after);
  to.push(edits);
  saveDraft();
  clearRelease();
  render();
  feedback(back ? message("Undid changes to {count} entries.", { count: edits.length }, "已撤销 {count} 项变更。", lang)
    : message("Reapplied changes to {count} entries.", { count: edits.length }, "已重做 {count} 项变更。", lang));
  if (!from.length) el(back ? "redo-stage" : "undo-stage").focus({ preventScroll: true });
}
function adopt(state: Snapshot) {
  listedHidden = new Set(state.hidden);
  revision = state.revision;
  cards = state.cards ?? {};
  if (state.baseline) baseHidden = new Set(state.baseline);
  if (state.baselineCards) baselineCards = state.baselineCards;
  items = Array.from(originals, ([key, item]) => applyCardOverride(item, cards[key]));
  byId = new Map(items.map((i) => [effectKey(i), i]));
  for (const [key, item] of byId) {
    searchNames.set(key, adminSearchText(item, key));
  }
  peers = nearDuplicates(items);
}
async function start(snapshot?: Snapshot) {
  feedback(t("Loading entries…", "正在加载条目…"));
  if (online && !snapshot) snapshot = (await remote!.request()).snapshot;
  const [unity, urp, state] = await Promise.all([
    loadUnityCards(true),
    loadUrpCards(true),
    snapshot ?? fetch(endpoint, { cache: "no-store" }).then(async r => {
      if (!r.ok) throw Error(String(r.status));
      return await r.json() as Snapshot;
    }),
  ]);
  originals = new Map([...rawSkills, ...unity, ...urp].filter(i => state.keys
    ? state.keys.has(effectKey(i)) : !compositionChildren(effectKey(i)).length).map(i => [effectKey(i), i]));
  adopt(state);
  if (!state.baseline) baseHidden = new Set(state.hidden);
  loadDraft();
  if (byId.has(focused)) relatedTo = focused;
  loaded = true;
  render();
  feedback("");
  if (!online) mountStats({ items: () => byId, names: searchNames });
}

el("rows").addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  if (!input.matches(".pick:enabled") || busy) return;
  const key = input.dataset.key!;
  if (input.checked) selected.add(key);
  else selected.delete(key);
  toolbar();
});
el("rows").addEventListener("click", (e) => {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!button) return;
  if (button.dataset.edit && !busy) {
    const key = button.dataset.edit;
    const original = originals.get(key);
    if (original) editCard(original, () => cards[key], card => saveCard(key, card), () => {
      (el("rows").querySelector<HTMLButtonElement>(`[data-edit="${CSS.escape(key)}"]`) ?? query).focus({ preventScroll: true });
    }, online);
    return;
  }
  if (button.id === "all-groups" && groupOrigin) {
    const previous = groupOrigin;
    groupOrigin = undefined;
    relatedTo = "";
    query.value = previous.query;
    visibility.value = previous.visibility;
    similar.checked = previous.similar;
    page = previous.page;
    render();
    window.scrollTo(0, previous.scroll);
    const trigger = el("rows").querySelector<HTMLButtonElement>(`button[data-peers="${CSS.escape(previous.key)}"]`);
    (trigger ?? query).focus({ preventScroll: true });
    return;
  }
  if (button.id === "reset-filters") {
    query.value = "";
    visibility.value = "all";
    similar.checked = false;
    relatedTo = "";
    groupOrigin = undefined;
    query.focus();
  } else if (button.id === "all-groups") relatedTo = "";
  else if (button.dataset.peers) {
    groupOrigin = { query: query.value, visibility: visibility.value, similar: similar.checked, page, scroll: window.scrollY, key: button.dataset.peers };
    relatedTo = button.dataset.peers;
    query.value = "";
    visibility.value = "all";
    similar.checked = false;
  }
  page = 1;
  render();
  if (button.dataset.peers) el("all-groups").focus();
  else if (button.id === "all-groups") query.focus();
});
function syncChecks() {
  for (const input of el("rows").querySelectorAll<HTMLInputElement>(".pick")) input.checked = selected.has(input.dataset.key!);
  toolbar();
}
pageCheck.onchange = () => {
  for (const item of pageItems) {
    const key = effectKey(item);
    if (pageCheck.checked && canSelect(key)) selected.add(key);
    else selected.delete(key);
  }
  syncChecks();
};
el("clear-selection").onclick = () => {
  selected.clear();
  syncChecks();
  pageCheck.focus({ preventScroll: true });
};
watchSearch(query, () => {
  page = 1;
  relatedTo = "";
  groupOrigin = undefined;
  render();
});
similar.onchange = () => {
  page = 1;
  relatedTo = "";
  groupOrigin = undefined;
  render();
};
visibility.onchange = () => {
  page = 1;
  render();
};
function changePage(delta: number) {
  page += delta;
  render();
  const first = el("rows").querySelector<HTMLInputElement>(".pick");
  if (first) {
    first.focus({ preventScroll: true });
    first.closest(".admin-row")!.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
}
el("next").onclick = () => changePage(1);
el("prev").onclick = () => changePage(-1);
el("hide").onclick = () => stage(true);
el("restore").onclick = () => stage(false);
el("discard").onclick = () => {
  if (busy) return;
  applyEdit([...pending.keys()], key => listedHidden.has(key));
  el("undo-stage").focus({ preventScroll: true });
};
el("show-pending").onclick = () => el("commit-tools").focus();
el("undo-stage").onclick = () => travel(true);
el("redo-stage").onclick = () => travel(false);
el("prepare").onclick = async () => {
  const value = commands(publishingChanges());
  if (!value) return;
  const ok = await copyText(value);
  if (value !== commands(publishingChanges())) return;
  el("release").hidden = false;
  el<HTMLDetailsElement>("review").open = !ok;
  if (!ok) {
    el<HTMLTextAreaElement>("commands").select();
  }
  showCopyFeedback(el("prepare"), ok, el("feedback"));
  feedback(
    ok
      ? t(
          "List copied. Open GitHub to publish.",
          "清单已复制，可以前往 GitHub 发布。",
        )
      : t("Select and copy the list above.", "请手动复制上方已选中的清单。"),
  );
};
async function persist(changes: Change[]) {
  if (remote) {
    const { snapshot, saved } = await remote.request(revision, changes);
    adopt(snapshot);
    if (!saved) reconcile();
    return saved;
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revision, changes }),
  });
  if (!response.ok && response.status !== 409) throw Error(String(response.status));
  adopt(await response.json());
  if (response.status === 409) reconcile();
  return response.ok;
}
function reconcile() {
  for (const [key, value] of pending) {
    if (listedHidden.has(key) === value) pending.delete(key);
  }
  undoStack.length = redoStack.length = 0;
  saveDraft();
}
async function saveCard(key: string, card: CardOverride | null) {
  if (busy) throw Error(t("Another save is in progress.", "正在保存其他改动。"));
  busy = true;
  clearRelease();
  try {
    const saved = await persist([{ key, card }]);
    if (saved) feedback(online ? t("Card published.", "卡片已发布。") :
      t("Card saved locally. Publish to update the public gallery.", "卡片已保存到本机，发布后同步到公开效果馆。"));
    return saved;
  } finally {
    busy = false;
    render();
  }
}
el("save-local").onclick = async () => {
  if (busy || !pending.size) return;
  busy = true;
  render();
  clearRelease();
  feedback(t("Saving changes…", "正在保存…"));
  try {
    const changes = [...pending].map(([key, hidden]) => ({ key, hidden }));
    if (!await persist(changes)) {
      feedback(
        t(
          "Another editor saved changes. Review the updated list and save again.",
          "其他编辑页已保存改动。请核对更新后的列表，再次保存。",
        ),
        true,
      );
    } else {
      pending.clear();
      undoStack.length = redoStack.length = 0;
      saveDraft();
      feedback(online ? t("Listing changes published.", "上下架变更已发布。") :
        t(
          "Saved locally. Copy the publishing list to update the public site.",
          "已保存到本机。复制发布清单即可更新公开站点。",
        ),
      );
    }
  } catch (e) {
    feedback(online ? t("Publication not confirmed. Refresh to check the latest entries.", "未能确认发布结果，请刷新核对最新条目。") :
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
document.addEventListener("beforelanguagechange", saveDraft);
export async function loadAdmin(snapshot?: Snapshot, editor?: RemoteEditor) {
  if (editor) {
    remote = editor;
    el("stats-section").onclick = () => { location.href = base + "admin/?panel=stats&lang=" + lang; };
    el("editor-logout").onclick = async () => {
      if (busy) return;
      if (pending.size && !confirm(t("Sign out and discard staged changes?", "退出登录并放弃暂存的变更？"))) return;
      try { await editor.signOut(); }
      catch { feedback(t("Could not sign out. Try again.", "退出失败，请重试。"), true); }
    };
    window.addEventListener("beforeunload", event => {
      if (!root.childElementCount) return;
      if (!busy && !pending.size && !document.querySelector(".card-editor[open]")) return;
      event.preventDefault();
      event.returnValue = true;
    });
  }
  const retryFocused = document.activeElement === el("retry-admin");
  el("retry-admin").hidden = true;
  try {
    await start(snapshot);
    if (retryFocused && document.activeElement === document.body) query.focus({ preventScroll: true });
  } catch {
    el("rows").setAttribute("aria-busy", "false");
    feedback(t("Could not load the entries.", "条目加载失败。"), true);
    el("retry-admin").hidden = false;
  }
}
el("retry-admin").onclick = () => void loadAdmin();
toolbar();
