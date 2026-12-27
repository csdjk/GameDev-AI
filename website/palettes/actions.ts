import { copyText } from "../clipboard";
import { localLanguage, sourceLanguage, translate as t } from "../language";
import { icon } from "../ui/action-icons";
import { clearCopyFeedback, showCopyFeedback } from "../ui/feedback";
import { exportPalette, parseHex, type PaletteFormat } from "./color-tools";
import { button, copy, el, issueNumber, manualField, panel, retryLabel, text } from "./elements";
import { issues, studies, type Study } from "./studies";

const findLabel = t("Find similar colors", "找相近色");
const compareLabel = t("Compare", "对比");
const exportLabel = t("Export palette", "导出配色");
const displayName = (study: Study) => sourceLanguage(localLanguage()) === "zh" ? study.chinese : study.game;
const maxCompare = 3;

function chip(hex: string) {
  const swatch = el("i");
  swatch.style.backgroundColor = hex;
  return swatch;
}

function strip(study: Study) {
  const colors = el("span", "tool-strip");
  colors.append(...study.colors.map(([hex]) => chip(hex)));
  return colors;
}

function openSearch(host: HTMLElement, value: string, apply: (hex: string) => void, source?: Study) {
  const { dialog, body } = panel(host, "color-picker", findLabel);
  const form = el("form", "near-form");
  const field = el("label");
  const preview = el("i");
  const input = el("input");
  input.type = "text";
  input.placeholder = "#FF704C";
  input.value = value;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("aria-label", t("HEX color", "HEX 色号"));
  input.setAttribute("aria-describedby", "near-error");
  const error = el("p", "near-error", t("Enter a 3- or 6-digit HEX color.", "请输入 3 位或 6 位十六进制色号。"));
  error.id = "near-error";
  error.setAttribute("role", "alert");
  const refresh = () => {
    error.hidden = true;
    input.removeAttribute("aria-invalid");
    preview.style.backgroundColor = parseHex(input.value) ?? "";
  };
  input.oninput = refresh;
  refresh();
  const submit = el("button", "tool-primary", t("Search", "查找"));
  submit.type = "submit";
  field.append(preview, input);
  form.append(field, submit);
  const select = (hex: string) => {
    dialog.close();
    apply(hex);
  };
  form.onsubmit = event => {
    event.preventDefault();
    const hex = parseHex(input.value);
    if (hex) return select(hex);
    error.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.focus();
  };
  const list = el("div", "picker-list");
  for (const issue of issues) {
    if (!source) list.append(el("h3", "", issueNumber(issue.number)));
    for (const study of issue.studies) {
      if (source && source !== study) continue;
      const row = el("div", "picker-row");
      const title = displayName(study);
      row.append(el("strong", "", title));
      for (const [hex, en, zh] of study.colors) {
        const swatch = button("picker-option", [title, t(en, zh), hex, findLabel].join(" · "));
        swatch.append(chip(hex), el("code", "", hex));
        swatch.onclick = () => select(hex);
        row.append(swatch);
      }
      list.append(row);
    }
  }
  body.append(form, error, el("p", "tool-caption", t("Choose a swatch to search", "或点选一个色块查找")), list);
  dialog.showModal();
  if (!source) input.select();
  else list.querySelector("button")?.focus();
}

function openExport(host: HTMLElement, study: Study) {
  const { dialog, body, status } = panel(host, "palette-export", exportLabel);
  const formats: [PaletteFormat, string][] = [["hex", "HEX"], ["css", "CSS"], ["unity", "Unity Color32"]];
  const choices = el("div", "export-formats");
  const preview = el("textarea", "export-preview");
  preview.readOnly = true;
  preview.spellcheck = false;
  preview.setAttribute("aria-label", t("Export preview", "导出预览"));
  const actions = el("div", "export-actions");
  const download = el("button", "tool-secondary");
  download.append(icon("save"), t("Download", "下载"));
  const copyAll = el("button", "tool-primary");
  copyAll.append(icon("copy"), t("Copy palette", "复制整套"));
  let file = exportPalette(study, "hex");
  for (const [format, label] of formats) {
    const tab = el("button", "", label);
    tab.setAttribute("aria-pressed", String(format === "hex"));
    tab.onclick = () => {
      file = exportPalette(study, format);
      clearCopyFeedback(copyAll);
      for (const item of choices.children) item.setAttribute("aria-pressed", String(tab === item));
      preview.value = file.content;
      preview.rows = file.content.split("\n").length;
      preview.scrollTop = 0;
      preview.scrollLeft = 0;
    };
    choices.append(tab);
  }
  preview.value = file.content;
  preview.rows = 4;
  copyAll.onclick = async () => {
    const requested = file;
    const copied = await copyText(requested.content);
    if (file !== requested || !dialog.open) return;
    if (!copied) preview.select();
    showCopyFeedback(copyAll, copied, status);
  };
  download.onclick = () => {
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([file.content], { type: "text/plain;charset=utf-8" }));
    link.download = file.filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  actions.append(download, copyAll);
  body.append(el("p", "tool-caption", displayName(study) + " · " + text(study.style)), strip(study), choices, preview, actions);
  dialog.showModal();
}

function openComparison(host: HTMLElement, selection: Study[]) {
  const { dialog, body, status } = panel(host, "palette-comparison", t("Compare palettes", "配色对比"));
  const grid = el("div", "comparison-grid");
  grid.style.setProperty("--columns", String(selection.length));
  const manual = manualField();
  for (const study of selection) {
    const column = el("section", "comparison-column");
    const cover = el("img", "comparison-cover");
    const src = import.meta.env.BASE_URL + "game-palettes/" + study.id + ".webp";
    const retry = el("button", "comparison-cover", retryLabel);
    retry.onclick = () => { cover.src = src; };
    cover.onerror = () => { cover.replaceWith(retry); };
    cover.onload = () => { retry.replaceWith(cover); };
    cover.alt = text(study.subject);
    cover.src = src;
    const title = el("h3", "", displayName(study));
    const colors = el("div", "comparison-colors");
    for (const [hex, en, zh] of study.colors) {
      const swatch = button("comparison-swatch", [t("Copy color", "复制色号"), t(en, zh), hex].join(" · "));
      swatch.append(chip(hex), el("span", "", t(en, zh)), el("code", "", hex));
      swatch.onclick = () => copy(swatch, hex, manual, status);
      colors.append(swatch);
    }
    const save = el("button", "tool-secondary", exportLabel);
    save.onclick = () => openExport(host, study);
    column.append(cover, title, el("span", "tool-caption", text(study.style)), colors,
      el("p", "", text(study.note)), save);
    grid.append(column);
  }
  body.append(grid, manual);
  dialog.showModal();
}

export function createPaletteTools(host: HTMLElement, url: URL, update: () => void, saveFilters: () => void) {
  let target = parseHex(url.searchParams.get("near") ?? "") ?? "";
  const ids = new Set(url.searchParams.get("compare")?.split(","));
  const selection = Array.from(ids, id => studies.find(study => study.id === id))
    .filter((study): study is Study => !!study).slice(0, maxCompare);
  const compareButtons = new Map<Study, HTMLButtonElement>();
  const find = button("palette-find", findLabel);
  find.append(icon("search"), el("span", "", findLabel));
  const tray = el("aside", "comparison-tray");
  tray.setAttribute("aria-label", t("Compare palettes", "配色对比"));
  const selected = el("div", "comparison-selection");
  const compare = el("button", "tool-primary");
  compare.onclick = () => openComparison(host, selection);
  tray.append(selected, compare);
  host.append(tray);

  function search(source?: Study) {
    openSearch(host, target, hex => {
      target = hex;
      update();
      window.scrollTo({ top: 0, behavior: "instant" });
      find.focus({ preventScroll: true });
    }, source);
  }
  find.onclick = () => search();

  function toggle(study: Study) {
    const index = selection.indexOf(study);
    if (index !== -1) selection.splice(index, 1);
    else if (selection.length < maxCompare) selection.push(study);
    syncComparison();
    saveFilters();
  }

  function syncComparison() {
    for (const [study, control] of compareButtons) {
      const active = selection.includes(study);
      control.setAttribute("aria-pressed", String(active));
      control.disabled = !active && selection.length === maxCompare;
      control.title = control.disabled ? t("Remove a palette to compare another", "先移除一款，再加入对比") : control.getAttribute("aria-label")!;
    }
    tray.hidden = selection.length === 0;
    selected.replaceChildren();
    for (const study of selection) {
      const remove = button("comparison-remove", t("Remove from comparison", "移出对比") + " · " + displayName(study));
      remove.append(strip(study), el("span", "comparison-name", displayName(study)), icon("close"));
      remove.onclick = () => {
        toggle(study);
        const origin = compareButtons.get(study)!;
        (origin.offsetWidth ? origin : selected.querySelector("button") ?? find).focus({ preventScroll: true });
      };
      selected.append(remove);
    }
    compare.disabled = selection.length < 2;
    compare.textContent = (compare.disabled ? t("Pick one more", "再选一款") : compareLabel) + " " + selection.length + "/" + maxCompare;
  }

  function controls(study: Study) {
    const wrap = el("div", "palette-tools");
    const near = button("card-near", findLabel + " · " + displayName(study));
    near.append(icon("search"), t("Similar colors", "相近色"));
    near.onclick = () => search(study);
    const add = button("card-compare", compareLabel + " · " + displayName(study));
    add.append(icon("compare"), compareLabel);
    add.onclick = () => toggle(study);
    compareButtons.set(study, add);
    const save = button("card-export", exportLabel + " · " + displayName(study));
    save.append(icon("save"), t("Export", "导出"));
    save.onclick = () => openExport(host, study);
    wrap.append(near, add, save);
    return wrap;
  }

  return {
    controls, find, syncComparison,
    get near() { return target; },
    get compare() { return selection.map(study => study.id).join(","); },
    clearNear() { target = ""; },
  };
}
