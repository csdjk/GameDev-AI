import { localLanguage, message, sourceLanguage, translate as t } from "../language";
import { watchSearch } from "../search-input";
import { icon } from "../ui/action-icons";
import { siteHeader } from "../ui/navigation";
import { issues, issueTitle, studies, stylePrompt, type Study } from "./studies";
import { colorFamilies, indexStudy, matchesStudy, searchWords, styleGroups, styleKey } from "./filters";
import { button, copy, el, issueNumber, manualField, retryLabel, text } from "./elements";
import { nearestPalettes, parseHex } from "./color-tools";
import { createPaletteTools } from "./actions";
import "./palettes.css";
import "./actions.css";
import "./frames.css";
import framesSvg from "./frames.svg?raw";
import seamsSvg from "./seams.svg?raw";
import "./editorial.css";

const lang = localLanguage();
const language = sourceLanguage(lang);
const title = t("Game art palettes", "游戏风格配色");
const app = document.querySelector<HTMLElement>("#app")!;
document.title = title + " · GameDev-AI";
app.innerHTML = siteHeader("palettes", lang) + framesSvg + seamsSvg;

const main = el("main", "palettes");
main.id = "main-content";
main.tabIndex = -1;
const heading = el("header", "palette-heading");
const intro = el("div");
const name = el("h1", "", title);
const count = el("span", "palette-count");
count.setAttribute("role", "status");
name.append(count);
intro.append(name, el("p", "", t("Select a swatch to copy its HEX code, or copy the full style prompt.", "点色块复制色号，也可以直接复制整段风格提示词。")));
const searchBox = el("label", "palette-search");
const search = el("input");
search.type = "search";
search.autocomplete = "off";
search.placeholder = t("Search games, styles or colors", "搜索游戏、风格或颜色");
search.setAttribute("aria-label", search.placeholder);
search.setAttribute("aria-keyshortcuts", "/");
searchBox.append(icon("search"), search);
const views = el("div", "palette-views");
const posterLabel = t("Posters", "海报");
const compactLabel = t("Quick view", "速览");
const posters = button("", posterLabel);
const compact = button("", compactLabel);
posters.append(el("i"), posterLabel);
compact.append(el("i"), compactLabel);
views.append(posters, compact);
heading.append(intro, searchBox, views);
const url = new URL(location.href);
function selector(label: string, all: string) {
  const wrapper = el("label", "palette-select");
  const select = el("select");
  select.setAttribute("aria-label", label);
  select.add(new Option(all, ""));
  wrapper.append(select, icon("chevron-left"));
  return { wrapper, select };
}
const byIssue = selector(t("Palette issue", "选题"), t("All issues", "全部选题"));
const byStyle = selector(t("Art style", "游戏风格"), t("All styles", "全部风格"));
for (const { number, topic } of issues) {
  byIssue.select.add(new Option(issueNumber(number) + " · " + text(issueTitle(topic)), String(number)));
}
const families = el("optgroup");
families.label = t("Style groups", "风格分类");
for (const group of styleGroups) {
  if (studies.some(study => group.pattern.test(study.style.join(" ")))) {
    families.append(new Option(text(group.name), group.id));
  }
}
const styles = el("optgroup");
styles.label = t("Individual styles", "具体风格");
const styleOptions = new Map(studies.map(study => [styleKey(study), text(study.style)]));
for (const [value, label] of styleOptions) styles.append(new Option(label, value));
if (families.childElementCount) byStyle.select.append(families);
byStyle.select.append(styles);

const filters = el("div", "palette-filters");
const hues = el("div", "palette-hues");
hues.setAttribute("role", "group");
hues.setAttribute("aria-label", t("Match all selected colors", "同时包含选中的色系"));
const activeHues = el("span", "palette-active-hues");
const selected = url.searchParams.get("colors")?.split(",") ?? [];
const hueButtons = Object.entries(colorFamilies).map(([value, family]) => {
  const label = text(family.name);
  const chip = button("palette-hue", label);
  chip.style.setProperty("--swatch", family.sample);
  chip.setAttribute("aria-pressed", String(selected.includes(value)));
  chip.onclick = () => {
    chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));
    update();
  };
  hues.append(chip);
  return { chip, value, label };
});
const resetLabel = t("Clear filters", "清空筛选");
const reset = button("palette-reset", resetLabel);
reset.append(icon("reset"), el("span", "", resetLabel));
const collection = el("div", "palette-collection");
const empty = el("div", "palette-empty");
const clear = el("button", "", resetLabel);
empty.append(el("p", "", t("No matching palettes", "没有匹配的配色")), clear);
const status = el("span", "gd-copy-announcement");
status.setAttribute("role", "status");
main.append(heading, filters, collection, empty, status);
app.append(main);

const tools = createPaletteTools(main, url, update, saveFilters);
filters.append(byIssue.wrapper, byStyle.wrapper, el("span", "palette-hue-label", t("Colors", "色系")), hues, activeHues, tools.find, reset);
const results = el("section", "palette-section palette-nearest");
const resultHead = el("header", "palette-topic");
const resultLabel = el("h2");
const targetChip = el("i");
const targetCode = el("code");
const resultSummary = el("span");
resultLabel.append(targetChip, targetCode, resultSummary);
const back = el("button", "palette-show-issue", t("Back to issues", "返回分期"));
back.onclick = () => {
  tools.clearNear();
  update();
  tools.find.focus({ preventScroll: true });
};
resultHead.append(resultLabel, back);
const resultGrid = el("div", "palette-grid");
results.append(resultHead, resultGrid);
collection.append(results);

const viewer = el("dialog", "palette-viewer");
const full = el("img");
const retry = el("button", "art-retry", retryLabel);
retry.hidden = true;
const caption = el("span");
caption.id = "art-caption";
caption.setAttribute("aria-live", "polite");
viewer.setAttribute("aria-labelledby", caption.id);
const previous = button("art-prev", t("Previous image", "上一张"));
const next = button("art-next", t("Next image", "下一张"));
const close = button("art-close", t("Close", "关闭"));
close.autofocus = true;
previous.append(icon("chevron-left"));
next.append(icon("chevron-left"));
close.append(icon("close"));
const toolbar = el("div");
toolbar.append(caption, previous, next, close);
viewer.append(full, retry, toolbar);
app.append(viewer);

type Artwork = { src: string; alt: string };
let frames: Artwork[];
let frame = 0;

function showFrame(index: number) {
  frame = (index + frames.length) % frames.length;
  const art = frames[frame];
  retry.hidden = true;
  full.hidden = false;
  full.alt = art.alt;
  full.src = art.src;
  previous.hidden = next.hidden = frames.length === 1;
  caption.textContent = frames.length === 1 ? art.alt : (frame + 1) + " / " + frames.length + "  ·  " + art.alt;
}
full.onerror = () => { full.hidden = true; retry.hidden = false; };
retry.onclick = () => showFrame(frame);
previous.onclick = () => showFrame(frame - 1);
next.onclick = () => showFrame(frame + 1);
close.onclick = () => viewer.close();
viewer.onkeydown = event => {
  if (frames.length === 1) return;
  if (event.key === "ArrowLeft") showFrame(frame - 1);
  if (event.key === "ArrowRight") showFrame(frame + 1);
};
viewer.onclick = event => {
  if (event.target === viewer) viewer.close();
};

function ornament(cls: string, id: string, viewBox: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", viewBox);
  const motif = document.createElementNS(ns, "use");
  motif.setAttribute("href", "#" + id);
  svg.append(motif);
  return svg;
}

function artwork(study: Study, index: number, total: number, latest: boolean) {
  const file = import.meta.env.BASE_URL + "game-palettes/" + study.id;
  const images: Artwork[] = [];
  const article = el("article", "palette");
  article.dataset.study = study.id;
  article.dataset.frame = study.frame;
  study.colors.forEach(([hex], i) => article.style.setProperty("--c" + (i + 1), hex));
  function picture(suffix: string, alt: string, cls: string) {
    // Reissued covers retain their issue IDs. Avoid a cached illustration behind new crop coordinates.
    const src = file + suffix + ".webp" + (study.reference ? "?v=" + study.colors.map(([hex]) => hex.slice(1)).join("") : "");
    const i = images.length;
    images.push({ src, alt });
    const control = button(cls, t("View image", "查看大图") + " · " + alt);
    const img = el("img");
    img.alt = alt;
    img.decoding = "async";
    img.loading = i === 0 && latest ? "eager" : "lazy";
    img.onerror = () => {
      control.dataset.error = retryLabel;
      control.setAttribute("aria-label", retryLabel);
    };
    img.onload = () => {
      delete control.dataset.error;
      control.setAttribute("aria-label", control.title);
      if (i === 0 && study.details) {
        article.style.setProperty("--shot-ratio", String(img.naturalWidth / img.naturalHeight));
        article.style.setProperty("--photo", 'url("' + img.src + '")');
      }
    };
    img.src = src;
    control.append(img);
    control.onclick = () => {
      if (control.dataset.error) {
        img.src = src;
        return;
      }
      frames = images;
      showFrame(i);
      viewer.showModal();
    };
    return control;
  }

  const cover = el("div", "palette-cover");
  const number = String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0");
  const folio = el("div", "palette-folio");
  folio.append(el("span", "", "Game Palettes"));
  const credit = el("div", "palette-credit");
  const logo = el("span", "palette-game", study.game);
  logo.lang = "en";
  logo.dataset.name = study.game;
  if (study.details && study.game === "Dead Cells") {
    logo.append(ornament("pixel-lettering", "pf-dead-cells", "0 0 300 52"));
  } else if (study.details && study.game === "Ori and the Will of the Wisps") {
    logo.replaceChildren(el("span", "", "Ori"), " and the Will of the Wisps");
  }
  logo.dataset.length = study.game.length > 21 ? "long" : study.game.length > 11 ? "medium" : "short";
  const link = el("a", "", (language === "zh" && study.chinese !== study.game ? study.chinese + " · " : "") + study.studio);
  link.href = study.source;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.append(icon("external"));
  credit.append(logo, link);
  if (study.reference) {
    cover.classList.add("palette-reference");
    if (study.heroFocus) {
      cover.classList.add("palette-focused");
      cover.style.setProperty("--hero-focus", study.heroFocus.map(value => value + "%").join(" "));
    }
    const label = study.referenceKind === "key_art" ? t("Official key art", "官方主视觉")
      : study.referenceKind === "cover" ? t("Cover art", "封面原画") : t("Game screenshot", "游戏实机");
    const source = el("a", "", label);
    source.href = study.reference;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.append(icon("external"));
    folio.append(source);
  }
  folio.append(el("span", "", number));
  cover.append(folio, picture("", text(study.subject), "palette-hero"));
  if (study.edition) {
    const { paper, ink, accent } = study.edition;
    article.style.setProperty("--paper", paper);
    article.style.setProperty("--ink", ink);
    article.style.setProperty("--key", accent);
  }
  article.append(cover);
  if (study.details && document.getElementById("ps-" + study.frame)) {
    article.append(ornament("palette-seam", "ps-" + study.frame, "0 0 360 54"));
  }
  article.append(credit);

  const body = el("div", "palette-body");
  const headline = el("div", "palette-headline");
  const style = el("h3", "", text(study.style));
  const manual = manualField();
  const prompt = stylePrompt(study, language);
  const copyLabel = t("Copy prompt", "复制提示词");
  const copyPrompt = button("palette-copy", copyLabel + " · " + text(study.style));
  copyPrompt.append(icon("copy"), copyLabel);
  copyPrompt.onclick = () => { manual.rows = 5; void copy(copyPrompt, prompt, manual, status); };
  headline.append(style, copyPrompt);

  const swatches = el("div", "palette-swatches");
  for (const [hex, en, zh] of study.colors) {
    const color = button("palette-color", t("Copy color", "复制色号") + " " + hex);
    const chip = el("i");
    chip.style.backgroundColor = hex;
    color.append(chip, el("span", "", t(en, zh)), el("code", "", hex));
    color.onclick = () => { manual.rows = 1; void copy(color, hex, manual, status); };
    swatches.append(color);
  }
  body.append(headline, manual);
  const paletteHeading = el("h4", "", t("Color palette", "配色方案"));
  if (study.details) {
    article.classList.add("palette-guide");
    const spread = el("div", "palette-spread");
    const bank = el("div", "palette-bank");
    bank.append(paletteHeading, swatches);
    const proof = el("div", "palette-proof");
    const pair = el("div", "palette-pair");
    for (const { box, label } of study.details) {
      const sample = el("figure");
      const window = el("div", "detail-window");
      for (const [i, name] of ["x", "y", "w", "h"].entries()) window.style.setProperty("--" + name, String(box[i]));
      sample.append(window, el("figcaption", "", text(label)));
      pair.append(sample);
    }
    proof.append(el("h4", "", t("Visual breakdown", "视觉拆解")), pair);
    spread.append(bank, proof);
    body.append(spread, tools.controls(study));
  } else {
    body.append(paletteHeading, swatches, tools.controls(study), el("p", "palette-note", text(study.note)));
  }
  article.append(body);
  if (study.reference === undefined) {
    const examples = el("details", "palette-examples");
    const scenes = el("div", "palette-scenes");
    study.scenes.forEach((scene, i) => {
      const sample = picture("-" + (i + 1), text(scene), "palette-scene");
      sample.append(el("span", "", text(scene)));
      scenes.append(sample);
    });
    examples.append(el("summary", "", t("Scene studies", "查看场景用色")), scenes,
      picture("-wide", text(study.style) + " · " + t("Panorama", "全景"), "palette-wide"));
    body.append(examples);
  }
  const promptText = el("p", "palette-prompt", prompt);
  promptText.lang = language;
  body.append(el("h4", "", t("Style prompt", "风格提示词")), promptText);
  if (study.genres) {
    const genres = el("div", "palette-genres");
    genres.append(el("strong", "", t("Best for", "适合品类")), ...study.genres.map(item => el("span", "", text(item))));
    body.append(genres);
  }
  article.append(ornament("palette-ending", "pf-" + study.frame, "0 0 360 88"));
  return article;
}

const groups = issues.map((issue, index) => {
  const section = el("section", "palette-section");
  section.dataset.issue = String(issue.number);
  const head = el("header", "palette-topic");
  const label = el("h2");
  label.id = "issue-" + issue.number;
  section.setAttribute("aria-labelledby", label.id);
  const topic = text(issueTitle(issue.topic));
  label.append(el("span", "", issueNumber(issue.number)), topic);
  const showAll = el("button", "palette-show-issue");
  showAll.onclick = () => {
    clearFilters(String(issue.number));
    byIssue.select.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  head.append(label, showAll);
  const grid = el("div", "palette-grid");
  section.append(head, grid);
  collection.append(section);
  const cards = issue.studies.map((study, position) => {
    const node = artwork(study, position, issue.studies.length, index === 0);
    const entry = indexStudy(issue, study, topic + " " + text(study.style));
    const swatches = node.querySelectorAll(".palette-color");
    grid.append(node);
    return { node, entry, swatches, study, series: node.querySelector<HTMLElement>(".palette-folio span")! };
  });
  return { section, showAll, cards, grid };
});

function setView(quick: boolean) {
  collection.classList.toggle("is-quick", quick);
  compact.setAttribute("aria-pressed", String(quick));
  posters.setAttribute("aria-pressed", String(!quick));
}

function update() {
  const active = hueButtons.filter(({ chip }) => chip.getAttribute("aria-pressed") === "true");
  const colors = active.map(({ value }) => value);
  const issue = byIssue.select.value;
  const style = byStyle.select.value;
  const words = searchWords(search.value);
  const criteria = { issue, style, colors, words };
  const { near } = tools;
  const candidates: (typeof groups)[number]["cards"] = [];
  let matches = 0, sections = 0;
  for (const { section, showAll, cards, grid } of groups) {
    let visible = 0;
    for (const [index, card] of cards.entries()) {
      const { node, entry, swatches, series } = card;
      const found = matchesStudy(entry, criteria);
      if (near && found) candidates.push(card);
      node.hidden = !!near || !found;
      // Reuse the same nodes, copy actions and image state in both views.
      if (!near && node.parentElement !== grid) {
        grid.insertBefore(node, grid.children[index] ?? null);
        series.textContent = "Game Palettes";
        swatches.forEach(swatch => swatch.classList.remove("is-nearest"));
      }
      if (!found || near) continue;
      visible++;
      swatches.forEach((swatch, i) => swatch.classList.toggle("is-match", colors.includes(entry.colors[i])));
    }
    section.hidden = visible === 0;
    if (!visible) continue;
    sections++;
    matches += visible;
    showAll.hidden = visible === cards.length;
    section.classList.toggle("is-partial", !showAll.hidden);
    section.style.setProperty("--matches", String(visible));
    showAll.textContent = visible + " / " + cards.length + " · " + t("View full issue", "查看整期");
  }
  results.hidden = !near;
  tools.find.classList.toggle("is-active", !!near);
  if (near) {
    const ranked = nearestPalettes(candidates, near);
    for (const { card, swatch } of ranked) {
      card.node.hidden = false;
      card.series.textContent = issueNumber(Number(card.entry.issue));
      card.swatches.forEach((item, i) => {
        item.classList.remove("is-match");
        item.classList.toggle("is-nearest", i === swatch);
      });
      resultGrid.append(card.node);
    }
    matches = ranked.length;
    targetChip.style.backgroundColor = near;
    targetCode.textContent = near;
    resultSummary.textContent = t("Closest colors first", "按颜色相近程度排序");
    count.textContent = message("Matches {n}", { n: matches }, "{n} 款相近配色");
  } else {
    count.textContent = message("Issues {issues} · Games {games}", { issues: sections, games: matches }, "{issues} 期 · {games} 款");
  }
  empty.hidden = matches > 0;
  activeHues.textContent = active.length ? active.map(({ label }) => label).join(" + ") : t("Multi-select", "可多选");
  reset.disabled = !issue && !style && !colors.length && !search.value && !near;
  for (const select of [byIssue.select, byStyle.select]) {
    select.title = select.selectedOptions[0].text;
    select.classList.toggle("is-active", !!select.value);
  }

  saveFilters();
}

function saveFilters() {
  const next = new URL(location.href);
  const colors = hueButtons.filter(({ chip }) => chip.getAttribute("aria-pressed") === "true").map(hue => hue.value);
  const issue = byIssue.select.value, style = byStyle.select.value;
  const view = collection.classList.contains("is-quick") ? "quick" : "";
  const params = { q: search.value, issue, style, colors: colors.join(","), view, near: tools.near.slice(1), compare: tools.compare };
  for (const [key, value] of Object.entries(params)) {
    if (value) next.searchParams.set(key, value);
    else next.searchParams.delete(key);
  }
  if (next.href !== location.href) history.replaceState(history.state, "", next);
}

function clearFilters(issue = "") {
  tools.clearNear();
  search.value = "";
  byIssue.select.value = issue;
  byStyle.select.value = "";
  for (const { chip } of hueButtons) chip.setAttribute("aria-pressed", "false");
  update();
}
search.value = url.searchParams.get("q") ?? "";
for (const [key, select] of [["issue", byIssue.select], ["style", byStyle.select]] as const) {
  const value = url.searchParams.get(key);
  if (value && Array.from(select.options).some(option => option.value === value)) select.value = value;
  select.onchange = update;
}
watchSearch(search, update);
reset.onclick = clear.onclick = () => { clearFilters(); search.focus({ preventScroll: true }); };
posters.onclick = () => { setView(false); saveFilters(); };
compact.onclick = () => { setView(true); saveFilters(); };
setView(url.searchParams.get("view") === "quick");
tools.syncComparison();
update();
