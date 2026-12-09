import english from "../skills/ink-slash/prompts/en.md?raw";
import chinese from "../skills/ink-slash/prompts/zh.md?raw";
import { copyStudioQuery, studioPromptSuffix } from "./catalog/studio-panel";
import { makeInkPrompt } from "./ink-prompt";
import { presets } from "../skills/ink-slash/src/presets";
import { copyText } from "./clipboard";
import { recordEffectCopy } from "./catalog/heat";
import { clearCopyFeedback, showCopyFeedback } from "./ui/feedback";

type Key = keyof typeof presets.ink;
const keys = Object.keys(presets.ink) as Key[];
const limits = { radius: [1, 3.4, .05], speed: [.4, 2, .01], dry: [0, 1, .01], count: [0, 180, 1] };
const isChinese = () => document.documentElement.lang.startsWith("zh");

export function bindInkResources() {
  const prompt = document.querySelector<HTMLElement>("#ink-prompt")!;
  const manual = document.querySelector<HTMLTextAreaElement>("#ink-manual")!;
  const status = document.querySelector<HTMLElement>("#ink-status")!;
  const copyButton = document.querySelector<HTMLButtonElement>("#ink-copy")!;
  const shareButton = document.querySelector<HTMLButtonElement>("#ink-share")!;
  const requested = new URLSearchParams(location.search);
  const input = (key: string) => document.getElementById(key) as HTMLInputElement | null;
  const controls = () => Array.from(document.querySelectorAll<HTMLInputElement>("#fields input[id], #advanced input[id]"));
  const presetId = requested.get("preset") || "";
  const fallbackPreset = presetId.replace(/Preset$/, "");
  const fallback = { ...(Object.hasOwn(presets, fallbackPreset) ? presets[fallbackPreset as keyof typeof presets] : presets.ink) };
  for (const key of keys) {
    const raw = requested.get(key);
    if (raw === null || !raw.trim()) continue;
    if (key === "color") {
      if (/^#[a-f\d]{6}$/i.test(raw)) fallback.color = raw;
    } else if (Number.isFinite(Number(raw))) {
      const [low, high, step] = limits[key];
      fallback[key] = Number(Math.min(high, Math.max(low, low + step * Math.round((Number(raw) - low) / step))).toFixed(4));
    }
  }
  const details = prompt.closest("details");
  const guide = document.getElementById("ink-guide")!;
  let promptDirty = true;
  function writePrompt() {
    if (!promptDirty) return;
    promptDirty = false;
    const template = isChinese() ? chinese : english;
    const combo = !!document.querySelector("#timeline");
    const settings = Object.fromEntries(keys.map(key => [key, input(key)?.value ?? fallback[key]]));
    const extra = controls().filter(field => !keys.includes(field.id as Key)).map(field => {
      const label = field.labels?.[0]?.querySelector("span")?.textContent || field.id;
      return label + " " + field.value;
    });
    prompt.textContent = makeInkPrompt(template, isChinese() ? "zh" : "en", settings, combo, extra) + studioPromptSuffix(isChinese() ? "zh" : "en");
  }
  function refresh() {
    promptDirty = true;
    if (!guide.hidden && details?.open) writePrompt();
    const brief = document.querySelector<HTMLElement>("#ink-brief");
    if (brief) {
      brief.dataset.t = "Copy the prompt with your current effect settings.|复制的提示词会包含当前效果参数。";
      const caption = isChinese() ? "复制的提示词会包含当前效果参数。" : "Copy the prompt with your current effect settings.";
      if (brief.textContent !== caption) brief.textContent = caption;
    }
    clearCopyFeedback(copyButton);
    clearCopyFeedback(shareButton);
    if (status.textContent) status.textContent = "";
    manual.hidden = true;
  }
  function ready() {
    Array.from(document.querySelectorAll<HTMLButtonElement>("#presets button")).find(button => button.id === presetId)?.click();
    for (const field of controls()) {
      const value = requested.get(field.id);
      if (!value?.trim()) continue;
      if (field.type === "color" ? !/^#[a-f\d]{6}$/i.test(value) : !Number.isFinite(Number(value))) continue;
      const previous = field.value;
      field.value = value;
      if (previous !== field.value) field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    refresh();
  }
  document.getElementById("scene-settings")?.addEventListener("studiosettingschange", refresh);
  function shareURL() {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("lang", isChinese() ? "zh" : "en");
    const selected = document.querySelector<HTMLButtonElement>('#presets button[aria-pressed="true"]');
    if (selected) url.searchParams.set("preset", selected.id);
    for (const key of keys) url.searchParams.set(key, String(input(key)?.value ?? fallback[key]));
    for (const field of controls()) url.searchParams.set(field.id, field.value);
    copyStudioQuery(url);
    return url.href;
  }
  async function copy(button: HTMLButtonElement, value: string) {
    if (!value.trim()) return;
    const ok = await copyText(value);
    if (ok && button === copyButton) recordEffectCopy("skills:ink-slash");
    status.classList.toggle("gd-copy-announcement", ok);
    showCopyFeedback(button, ok, status);
    manual.hidden = ok;
    if (!ok) { manual.value = value; manual.focus(); manual.select(); }
  }
  guide.addEventListener("panelopen", () => { if (details?.open) writePrompt(); });
  details?.addEventListener("toggle", () => { if (details.open) writePrompt(); });
  writePrompt();
  copyButton.addEventListener("click", () => { writePrompt(); void copy(copyButton, prompt.textContent || ""); });
  shareButton.addEventListener("click", () => copy(shareButton, shareURL()));
  document.querySelector("#stage")!.addEventListener("input", event => {
    if (event.target instanceof Element && event.target.closest("#fields, #advanced")) refresh();
  });
  document.querySelector("#stage")!.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("#presets button")) refresh();
  });
  return { ready, refresh };
}
