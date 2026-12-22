import { categories, esc, lang, t, type Text } from "../catalog/data";
import { effectTagLabels, isDisplayTag } from "../catalog/effect-tags";
import { applyCardOverride, cardCoverURL, cardTags, type CardOverride } from "../catalog/card-overrides";
import type { GalleryItem } from "../catalog/gallery-items";
import { localized, sourceLanguage, type Language } from "../language";

const langs = ["zh", "en"] as const;
const sameText = (a?: Text, b?: Text) => a?.zh === b?.zh && a?.en === b?.en;
const sameList = (a?: string[], b?: string[]) => a?.length === b?.length && (a ?? []).every((value, i) => value === b?.[i]);
export function sameCard(a?: CardOverride | null, b?: CardOverride | null) {
  return sameText(a?.title, b?.title) && sameText(a?.summary, b?.summary) &&
    a?.category === b?.category && sameList(a?.tags, b?.tags) && a?.image === b?.image;
}

function validImage(value: string) {
  return !value || Boolean(cardCoverURL(value));
}

export function editCard(
  original: GalleryItem,
  current: () => CardOverride | undefined,
  save: (card: CardOverride | null) => Promise<boolean>,
  restoreFocus: () => void,
  online = false,
) {
  let baseline = current();
  let language: Language = sourceLanguage(lang);
  let busy = false;
  let selectedTags: string[] = [];
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  const titleLabel = t("Title", "标题"), summaryLabel = t("Summary", "简介");
  const dialog = document.createElement("dialog");
  dialog.className = "card-editor";
  dialog.setAttribute("aria-labelledby", "card-editor-title");
  dialog.innerHTML = `<form novalidate>
    <header class="edit-head"><h2 id="card-editor-title">${t("Edit card", "编辑卡片")}</h2>
      <button type="button" data-close class="edit-icon" aria-label="${t("Close", "关闭")}" title="${t("Close", "关闭")}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
    <div class="edit-scroll"><fieldset class="edit-fields">
      <div class="edit-form">
        <div class="edit-languages" role="group" aria-label="${t("Content language", "内容语言")}">
          <button type="button" data-lang="zh" lang="zh-CN">中文</button><button type="button" data-lang="en" lang="en">English</button></div>
        ${langs.map(l => `<div class="edit-copy" data-copy="${l}">
          <label class="admin-field">${titleLabel}<input id="card-title-${l}" lang="${l}" maxlength="120" required></label>
          <label class="admin-field">${summaryLabel}<textarea id="card-summary-${l}" lang="${l}" maxlength="600" rows="3" required></textarea></label></div>`).join("")}
        <label class="admin-field">${t("Category", "主分类")}<select id="card-category">${Object.keys(categories).map(id => `<option value="${esc(id)}">${esc(localized(categories[id], lang))}</option>`).join("")}</select></label>
        <div class="edit-tags"><label class="admin-field">${t("Tags", "标签")}<select id="card-add-tag" aria-label="${t("Add a tag", "添加标签")}"></select></label><div class="edit-chips"></div></div>
        <label class="admin-field">${t("Cover image", "封面图")}<input id="card-image" type="text" maxlength="2048" spellcheck="false" autocapitalize="off" placeholder="${t("Site image path or HTTPS URL", "站内图片路径或 HTTPS 地址")}"></label>
      </div>
      <aside class="edit-preview" aria-label="${t("Card preview", "卡片预览")}">
        <figure><img id="card-preview-image" alt=""><figcaption><strong></strong><span class="edit-english" lang="en"></span><div class="preview-tags"></div><p class="preview-summary"></p></figcaption></figure>
        <small class="preview-error" hidden>${t("Image could not be loaded.", "封面加载失败，请检查图片地址。")}</small>
      </aside>
    </fieldset></div>
    <footer class="edit-foot"><p class="edit-feedback" role="status" aria-live="polite"></p>
      <div class="edit-actions"><button type="button" id="card-defaults">${t("Restore defaults", "恢复默认")}</button>
      <button type="button" data-close>${t("Cancel", "取消")}</button>
      <button type="submit" id="card-save" class="primary">${online ? t("Save and publish", "保存并发布") : t("Save locally", "保存到本机")}</button></div></footer>
  </form>`;
  document.querySelector(".admin")!.append(dialog);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const input = (id: string) => get<HTMLInputElement | HTMLTextAreaElement>("#card-" + id);
  const category = get<HTMLSelectElement>("#card-category");
  const addTag = get<HTMLSelectElement>("#card-add-tag");
  const url = input("image");
  const picture = get<HTMLImageElement>("#card-preview-image");
  const message = get(".edit-feedback");
  const saveButton = get<HTMLButtonElement>("#card-save");
  const resets = get<HTMLButtonElement>("#card-defaults");
  const tagLabel = (id: string) => effectTagLabels[id] ? localized(effectTagLabels[id], lang) : id;
  const readText = (name: string): Text => ({ zh: input(name + "-zh").value.trim(), en: input(name + "-en").value.trim() });
  function draft(): CardOverride | null {
    const title = readText("title"), summary = readText("summary"), card: CardOverride = {};
    if (!sameText(title, original.title)) card.title = title;
    if (!sameText(summary, original.summary)) card.summary = summary;
    if (category.value !== original.category) card.category = category.value;
    const defaults = cardTags(original.tags, original.category, card).filter(id => id !== category.value);
    const extraTags = selectedTags.filter(id => id !== category.value);
    if (!sameList(extraTags, defaults)) card.tags = extraTags;
    if (url.value.trim()) card.image = url.value.trim();
    return Object.keys(card).length ? card : null;
  }
  function update() {
    const card = draft();
    const item = applyCardOverride(original, card ?? undefined);
    get(".edit-preview strong").textContent = item.title[language];
    get(".preview-summary").textContent = item.summary[language];
    const alternate = get(".edit-english");
    alternate.textContent = item.title.en;
    alternate.hidden = language !== "zh" || item.title.zh === item.title.en;
    get(".preview-tags").innerHTML = item.tags.filter(isDisplayTag).slice(0, 3).map(id => `<span>${esc(effectTagLabels[id]?.[language] ?? id)}</span>`).join("");
    saveButton.disabled = busy || sameCard(card, baseline);
    resets.disabled = busy || !card;
  }
  function updateImage() {
    clearTimeout(previewTimer);
    const value = url.value.trim();
    const valid = validImage(value);
    url.setCustomValidity(valid ? "" : t("Enter a site image path or HTTPS URL.", "请输入站内相对图片路径或 HTTPS 地址。"));
    const next = valid && value ? cardCoverURL(value) : original.image;
    if (picture.getAttribute("src") !== next) {
      get(".preview-error").hidden = true;
      picture.src = next;
    }
  }
  function renderTags() {
    get(".edit-chips").innerHTML = selectedTags.filter(id => isDisplayTag(id) && id !== category.value).map(id => `<button type="button" data-remove="${esc(id)}" aria-label="${esc(t("Remove tag", "移除标签") + " · " + tagLabel(id))}">${esc(tagLabel(id))} <span aria-hidden="true">×</span></button>`).join("");
    const available = Object.keys(effectTagLabels).filter(id => isDisplayTag(id) && id !== category.value && !selectedTags.includes(id));
    available.sort((a, b) => tagLabel(a).localeCompare(tagLabel(b), lang));
    addTag.innerHTML = `<option value="">${t("Add a tag…", "添加标签…")}</option>` + available.map(id => `<option value="${esc(id)}">${esc(tagLabel(id))}</option>`).join("");
    addTag.disabled = selectedTags.length >= 32;
  }
  function setLanguage(l: Language) {
    language = l;
    for (const copy of dialog.querySelectorAll<HTMLElement>("[data-copy]")) copy.hidden = copy.dataset.copy !== l;
    for (const btn of dialog.querySelectorAll<HTMLButtonElement>("[data-lang]")) btn.setAttribute("aria-pressed", String(btn.dataset.lang === l));
    update();
  }
  function populate(card?: CardOverride) {
    const item = applyCardOverride(original, card);
    for (const l of langs) {
      input("title-" + l).value = item.title[l];
      input("summary-" + l).value = item.summary[l];
    }
    category.value = item.category;
    selectedTags = item.tags.filter(id => id !== category.value);
    url.value = card?.image ?? "";
    message.textContent = "";
    renderTags();
    updateImage();
    setLanguage(language);
  }
  function close() {
    if (busy) return;
    clearTimeout(previewTimer);
    dialog.close();
    dialog.remove();
    restoreFocus();
  }
  function lock(value: boolean) {
    busy = value;
    dialog.setAttribute("aria-busy", String(value));
    get<HTMLFieldSetElement>("fieldset").disabled = value;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-close]")) b.disabled = value;
    update();
  }
  picture.onerror = () => { get(".preview-error").hidden = false; };
  picture.onload = () => { get(".preview-error").hidden = true; };
  for (const closeButton of dialog.querySelectorAll<HTMLButtonElement>("[data-close]")) closeButton.onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };
  dialog.addEventListener("click", event => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (button?.dataset.lang) setLanguage(button.dataset.lang as Language);
    if (button?.dataset.remove) {
      selectedTags = selectedTags.filter(id => id !== button.dataset.remove);
      renderTags(); update(); addTag.focus();
    }
  });
  dialog.oninput = event => {
    if (event.target === url) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(updateImage, 350);
    }
    update();
  };
  // Keep a secondary tag when it temporarily becomes the primary category.
  category.onchange = () => { renderTags(); update(); };
  addTag.onchange = () => {
    if (addTag.value) selectedTags.push(addTag.value);
    renderTags(); update();
  };
  resets.onclick = () => populate();
  get<HTMLFormElement>("form").onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    for (const l of langs) for (const field of ["title", "summary"]) {
      const control = input(field + "-" + l);
      if (control.value.trim()) continue;
      setLanguage(l); control.focus();
      message.textContent = t("Enter a title and summary in both languages.", "请补全中英文标题和简介。");
      return;
    }
    updateImage();
    if (!url.reportValidity()) return;
    const card = draft();
    if (sameCard(card, baseline)) return;
    lock(true);
    message.textContent = t("Saving…", "正在保存…");
    try {
      const saved = await save(card);
      lock(false);
      if (saved) { close(); return; }
      const changed = !sameCard(baseline, current());
      baseline = current();
      if (changed) {
        message.textContent = t("This card was edited elsewhere. Review the latest version or explicitly save this draft over it.", "此卡片已在其他页面修改。可载入最新版本，或再次保存以覆盖。");
        const latest = document.createElement("button");
        latest.type = "button";
        latest.textContent = t("Load latest", "载入最新版本");
        latest.onclick = () => populate(baseline);
        message.append(" ", latest);
      } else message.textContent = t("The gallery changed in another tab. Your draft is here. Save again to continue.", "其他页面已更新效果馆。草稿已保留，可再次保存。");
      update();
    } catch {
      lock(false);
      message.textContent = online ? t("Publication not confirmed. Check the card and retry.", "未能确认发布结果，请核对卡片后重试。") :
        t("Could not save. Check the local server and retry.", "保存失败，请检查本机服务后重试。");
    }
  };
  populate(baseline);
  dialog.showModal();
  input("title-" + language).focus({ preventScroll: true });
}
