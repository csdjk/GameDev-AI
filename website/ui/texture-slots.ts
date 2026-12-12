import { translate, htmlLanguage, type Locale } from "../language";
import { icon, setIconAction } from "./action-icons";
import { createParameterModule } from "./parameter-modules";
import "./texture-slots.css";

export interface TextureSlotPreview {
  key: string;
  label: string;
  name: string;
  meta?: string;
  preview?: string;
  href?: string;
  replace?: (file: File) => Promise<void>;
  reset?: () => void;
  accept?: string;
  disabledReason?: string;
}

/** One stable, texture-first module per inspector scope. Refreshing its
 * contents never replaces the disclosure element or resets its open state. */
export function createTextureParameterGroup(scope: string, count: number) {
  const group = createParameterModule(scope + "-textures", { en: "Textures", zh: "贴图参数" }, { open: true, count });
  group.element.classList.add("texture-parameter-group");
  group.element.hidden = count === 0;
  return group;
}

export function renderTextureSlots(host: HTMLElement, slots: readonly TextureSlotPreview[], lang: Locale, material?: string) {
  host.hidden = !slots.length;
  if (!slots.length) {
    host.replaceChildren();
    return;
  }

  const t = (en: string, zh: string) => translate(en, zh, lang);
  const list = document.createElement("ul");
  list.className = "texture-slots";
  list.lang = htmlLanguage(lang);
  list.setAttribute("aria-label", material || t("Textures", "贴图"));
  const previous = host.querySelectorAll<HTMLElement>("[data-texture-slot]");
  const focused = [...previous].findIndex(row => row.contains(document.activeElement));
  const occurrences = new Map<string, number>();
  for (const [index, slot] of slots.entries()) {
    const row = document.createElement("li");
    row.dataset.textureSlot = slot.key;
    // Different samplers can share a translated label within one material.
    const order = (occurrences.get(slot.label) ?? 0) + 1;
    occurrences.set(slot.label, order);
    const title = order > 1 || slots.slice(index + 1).some(other => other.label === slot.label)
      ? slot.label + " " + order : slot.label;
    const caption = [material, title].filter(Boolean).join(" · ");
    row.title = [caption, slot.key, slot.name, slot.meta, slot.disabledReason].filter(Boolean).join("\n");
    const label = document.createElement("span");
    label.className = "texture-slot-label";
    label.textContent = title;
    if (material) {
      const source = document.createElement("small");
      source.textContent = material;
      label.append(source);
    }

    const field = document.createElement("div");
    field.className = "texture-slot-field";
    const thumb = document.createElement(slot.href ? "a" : "span");
    thumb.className = "texture-slot-thumb";
    if (thumb instanceof HTMLAnchorElement && slot.href) {
      thumb.href = slot.href;
      thumb.target = "_blank";
      thumb.rel = "noopener";
      thumb.title = t("Open texture", "打开贴图") + " · " + caption;
      thumb.setAttribute("aria-label", thumb.title);
    }
    if (slot.preview) {
      const image = document.createElement("img");
      image.loading = "lazy";
      image.decoding = "async";
      image.alt = "";
      image.src = slot.preview;
      image.onerror = () => image.remove();
      thumb.append(image);
    }

    const name = document.createElement("span");
    name.textContent = slot.name;
    const replace = slot.replace;
    const value = document.createElement(replace ? "button" : "span");
    value.className = "texture-slot-value";
    value.append(name, icon(replace ? "upload" : "lock"));
    value.setAttribute("aria-description", [slot.name, slot.meta, slot.disabledReason].filter(Boolean).join(" · "));
    if (!slot.href) value.prepend(thumb);
    else field.append(thumb);
    field.append(value);
    row.append(label, field);
    list.append(row);

    const error = document.createElement("span");
    error.className = "texture-slot-error";
    error.setAttribute("role", "alert");
    error.hidden = true;
    const fail = (message: string) => {
      error.textContent = message;
      error.hidden = false;
    };
    async function apply(file: File) {
      if (row.ariaBusy === "true") return;
      if (!replace) {
        fail(slot.disabledReason || t("Read-only texture", "该贴图只读"));
        return;
      }
      row.ariaBusy = "true";
      error.hidden = true;
      try {
        await replace(file);
      } catch (cause) {
        fail(cause instanceof Error && cause.message ? cause.message : t("Could not load texture", "无法读取贴图"));
      } finally {
        row.ariaBusy = null;
      }
    }

    if (replace && value instanceof HTMLButtonElement) {
      // Preserve the input on language changes, including a pending native file picker.
      const old = previous[index];
      const existing = old?.dataset.textureSlot === slot.key ? old.querySelector<HTMLInputElement>('input[type="file"]') : null;
      const input = existing ?? document.createElement("input");
      input.hidden = true;
      input.type = "file";
      input.accept = slot.accept ?? "image/*";
      value.type = "button";
      value.classList.add("texture-slot-upload");
      value.setAttribute("aria-label", t("Replace texture", "替换贴图") + " · " + caption);
      value.title = t("Choose a local image or drop it here", "选择本地图片，或将图片拖到这里") + "\n" + row.title;
      input.setAttribute("aria-label", value.getAttribute("aria-label")!);
      value.onclick = () => { if (row.ariaBusy !== "true") input.click(); };
      input.onchange = () => {
        const file = input.files?.[0];
        input.value = "";
        if (file) void apply(file);
      };
      field.append(input);
    } else value.title = t("Read-only texture", "该贴图只读") + "\n" + row.title;
    if (slot.reset) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "texture-slot-reset";
      setIconAction(reset, "reset", t("Restore original texture", "恢复原贴图") + " · " + caption);
      reset.onclick = slot.reset;
      field.append(reset);
    }
    row.append(error);
    row.ondragover = event => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = replace ? "copy" : "none";
      if (replace) row.classList.add("drag-over");
    };
    row.ondragleave = event => {
      if (!(event.relatedTarget instanceof Node) || !row.contains(event.relatedTarget)) row.classList.remove("drag-over");
    };
    row.ondrop = event => {
      row.classList.remove("drag-over");
      const files = event.dataTransfer?.files;
      if (!files?.length) return;
      event.preventDefault();
      if (files.length === 1) void apply(files[0]);
      else fail(t("Choose one image at a time", "一次请选择一张图片"));
    };
  }
  host.replaceChildren(list);
  if (focused >= 0) list.children[focused]?.querySelector<HTMLElement>(".texture-slot-upload")?.focus({ preventScroll: true });
}
