import { localized, translate as t } from "../language";
import { watchSearch } from "../search-input";
import { icon } from "../ui/action-icons";
import type { LibraryModel, Motion } from "../animation/types";
import { el, arrow } from "./view";
import thumbnails from "./thumbs.json";

type Label = Pick<Motion, "id" | "en" | "zh" | "aliases">;
const groups = {
  character: t("Characters", "角色"),
  weapon: t("Weapons", "武器"),
  shape: t("Primitives", "基础形体"),
  mesh: t("General models", "通用模型"),
};
const sections = {
  base: t("Basic", "基础动作"),
  skill: t("Skill actions", "技能动作"),
  field: t("Exploration", "漫游动作"),
};
const motionSection = (m: Motion) => !m.source ? "base" : m.source === "instanced-grass" ? "field" : "skill";
const solo = t("Model only", "仅看模型");
const match = (row: Label, query: string) => [
  row.id, row.en, row.zh, localized(row), ...(row.aliases?.zh ?? []), ...(row.aliases?.en ?? []),
].some(s => s.toLowerCase().includes(query));

function choice(key: string, name: string, active: boolean, choose: () => void) {
  const node = document.createElement("button");
  node.dataset.key = key;
  node.className = "choice";
  node.setAttribute("aria-pressed", String(active));
  const label = document.createElement("span");
  label.textContent = name;
  node.append(label);
  node.onclick = choose;
  return node;
}

function group(label: string, items: HTMLButtonElement[]) {
  const section = document.createElement("details");
  section.open = true;
  const heading = document.createElement("summary");
  heading.innerHTML = arrow;
  heading.append(label);
  section.append(heading, ...items);
  return section;
}

export function createLists(catalog: readonly LibraryModel[], select: (model: LibraryModel, motion?: Motion) => void) {
  const models = el("models"), motions = el("motions"), desk = models.parentElement!;
  const ml = el("models-list"), al = el("motions-list");
  const mq = el<HTMLInputElement>("models-query"), aq = el<HTMLInputElement>("motions-query");
  const dialog = el<HTMLDialogElement>("chooser");
  const active = (list: HTMLElement) => list.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
  let current: LibraryModel, playing: Motion | undefined;

  function pick(m: LibraryModel, a?: Motion) {
    if (dialog.open) dialog.close();
    select(m, a);
  }

  function renderModels() {
    const query = mq.value.trim().toLowerCase();
    ml.replaceChildren();
    for (const key of Object.keys(groups) as LibraryModel["group"][]) {
      const options = catalog.filter(m => m.group === key && match(m, query));
      if (!options.length) continue;
      ml.append(group(groups[key], options.map(m => {
        const row = choice(m.id, localized(m), m === current, () => {
          if (m === current) pick(m, playing);
          else pick(m, m.group === "character" ? m.motions.find(a => a.id === "idle") : undefined);
        });
        const thumb = document.createElement("i");
        thumb.className = "miniature";
        // The atlas is rendered from the public build. Never bake a private model into it.
        const index = thumbnails.indexOf(m.id);
        if (index !== -1) {
          thumb.classList.add("portrait");
          thumb.style.backgroundPosition = `${index % 8 * 100 / 7}% ${Math.floor(index / 8) * 100 / (Math.ceil(thumbnails.length / 8) - 1)}%`;
        } else {
          thumb.textContent = t("Local", "本机");
          thumb.title = t("Local model", "本机模型");
        }
        row.prepend(thumb);
        if (m.motions.length) {
          const count = document.createElement("small");
          count.append(icon("play"), String(m.motions.length));
          row.append(count);
        }
        return row;
      })));
    }
    if (!ml.childElementCount) ml.textContent = t("No matching models", "没有匹配的模型");
  }

  function renderMotions() {
    const query = aq.value.trim().toLowerCase();
    al.replaceChildren();
    if (!current) return;
    if (!query) {
      const button = choice("none", solo, !playing, () => pick(current));
      button.prepend(icon("scene"));
      al.append(button);
    }
    for (const key of Object.keys(sections) as (keyof typeof sections)[]) {
      const options = current.motions.filter(a => motionSection(a) === key && match(a, query));
      if (!options.length) continue;
      al.append(group(sections[key], options.map(a => {
        const row = choice(a.id, localized(a), a === playing, () => pick(current, a));
        row.prepend(icon("play"));
        return row;
      })));
    }
    if (!al.childElementCount) al.textContent = t("No matching animations", "没有匹配的动画");
  }

  function open(panel: HTMLElement) {
    dialog.setAttribute("aria-label", panel.getAttribute("aria-label")!);
    dialog.append(panel);
    dialog.showModal();
    active(panel)?.scrollIntoView({ block: "nearest" });
  }
  dialog.onclose = () => {
    if (dialog.contains(models)) desk.prepend(models);
    if (dialog.contains(motions)) desk.append(motions);
  };
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  for (const panel of [models, motions]) {
    el("pick-" + panel.id).onclick = () => open(panel);
    el(panel.id + "-close").onclick = () => dialog.close();
  }
  matchMedia("(max-width: 940px)").addEventListener("change", () => dialog.close());
  watchSearch(mq, renderModels);
  watchSearch(aq, renderMotions);
  el("models-count").textContent = String(catalog.length);
  renderModels();

  return (model: LibraryModel, motion?: Motion) => {
    const changed = model !== current;
    current = model;
    playing = motion;
    if (changed) {
      aq.value = "";
      renderMotions();
      el("motions-count").textContent = String(model.motions.length);
      el("main-content").classList.toggle("static", !model.motions.length);
    }
    for (const [list, key] of [[ml, model.id], [al, motion?.id ?? "none"]] as const) {
      const previous = active(list);
      const item = list.querySelector<HTMLButtonElement>(`[data-key="${CSS.escape(key)}"]`);
      if (previous !== item || changed) {
        previous?.setAttribute("aria-pressed", "false");
        item?.setAttribute("aria-pressed", "true");
        if (item?.parentElement instanceof HTMLDetailsElement) item.parentElement.open = true;
        if (item && list.clientHeight) {
          const offset = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
          if (offset < 0 || offset + item.offsetHeight > list.clientHeight) list.scrollTop += offset - list.clientHeight / 2;
        }
      }
    }
    el("pick-models").querySelector("span")!.textContent = localized(model);
    el("pick-motions").querySelector("span")!.textContent = motion ? localized(motion) : solo;
  };
}
