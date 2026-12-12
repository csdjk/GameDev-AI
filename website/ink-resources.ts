import { localLanguage, sourceLanguage, translate } from "./language";
import { savedPreviewQuery } from "./catalog/preview-default-state";
import { copyStudioQuery, studioPromptSuffix } from "./catalog/studio-panel";
import { localSource } from "./catalog/local-sources";
import { mountReproduction, replayPrompt, restoreTextures } from "./ui/reproduction";
import { makeInkPrompt } from "./ink-prompt";
import { preset, presets, styles, type Style } from "../skills/ink-slash/src/presets";
import { inkBrushRanges } from "./ink-slash/brush-ranges";
import { copyText, offerManualCopy } from "./clipboard";
import { recordEffectCopy } from "./catalog/heat";
import { clearCopyFeedback, showCopyFeedback } from "./ui/feedback";

const promptTemplates = import.meta.glob<string>("../skills/ink-slash/prompts/{en,zh}.md", {
  eager: true, query: "?raw", import: "default",
});

type Key = keyof typeof presets.ink;
const keys = Object.keys(presets.ink) as Key[];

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
  const isLegacy = fallbackPreset === "dry" || fallbackPreset === "red";
  const style = Object.hasOwn(styles, fallbackPreset) ? fallbackPreset as Style : "ink";
  const fallback = { ...(isLegacy ? presets[fallbackPreset] : preset(style)) };
  const limits = inkBrushRanges(matchMedia("(pointer:coarse), (max-width:700px)").matches);
  const range = document.createElement("input");
  range.type = "range";
  for (const key of keys) {
    const raw = requested.get(key);
    if (raw === null || !raw.trim()) continue;
    if (key === "color") {
      if (/^#[a-f\d]{6}$/i.test(raw)) fallback.color = raw.toLowerCase();
    } else if (Number.isFinite(Number(raw))) {
      const [low, high, step] = limits[key];
      Object.assign(range, { min: low, max: high, step, value: raw });
      fallback[key] = range.valueAsNumber;
    }
  }
  const details = prompt.closest("details");
  const guide = document.getElementById("ink-guide")!;
  let promptDirty = true;
  let playback: Awaited<ReturnType<typeof import("./demo").start>> | undefined;
  const source = guide.querySelector<HTMLAnchorElement>("[data-ink-source]")!;
  source.href = localSource("skills", "ink-slash");
  function delivery() {
    const lang = localLanguage();
    const template = promptTemplates[`../skills/ink-slash/prompts/${sourceLanguage(lang)}.md`];
    if (!template?.trim()) {
      prompt.textContent = "";
      return;
    }
    const combo = !!document.querySelector("#timeline");
    const settings = Object.fromEntries(keys.map(key => [key, input(key)?.value ?? fallback[key]]));
    const extra = controls().filter(field => !keys.includes(field.id as Key)).map(field => {
      const caption = field.labels?.[0]?.querySelector<HTMLElement>("[data-t]");
      const [en, zh] = caption?.dataset.t?.split("|") ?? [field.id, field.id];
      const label = translate(en, zh, lang);
      return label + " " + field.value;
    });
    const body = makeInkPrompt(template, lang, settings, combo, extra) + studioPromptSuffix(lang);
    return { body, state: {
      key: "skills:ink-slash", maps: playback?.maps, parameters: { ...settings, ...Object.fromEntries(controls().map(c => [c.id, c.value])) },
      url: new URL(shareURL()), keys: [...keys, ...controls().map(field => field.id)],
      sources: ["skills/ink-slash/src/index.ts", "website/demo.ts", "website/scene.ts"],
    } };
  }
  const kit = mountReproduction(guide, copyButton, localLanguage(), delivery);
  kit.refresh();
  function writePrompt(force = false) {
    if (!force && !promptDirty) return;
    const next = delivery();
    if (next) prompt.textContent = replayPrompt(next.body, next.state, localLanguage());
    promptDirty = false;
  }
  function refresh() {
    promptDirty = true;
    if (!guide.hidden && details?.open) writePrompt();
    clearCopyFeedback(copyButton);
    clearCopyFeedback(shareButton);
    if (status.textContent) status.textContent = "";
    manual.hidden = true;
  }
  async function ready(live: NonNullable<typeof playback>) {
    playback = live;
    const saved = savedPreviewQuery();
    if (saved.size) {
      const savedPreset = (saved.get("preset") ?? "ink").replace(/Preset$/, "");
      document.getElementById(savedPreset === "ink" || savedPreset === "moon" || savedPreset === "astral" ? savedPreset : "ink")?.click();
      for (const field of controls()) {
        const raw = saved.get(field.id);
        if (raw === null || !raw.trim() || (field.type === "color" ? !/^#[a-f\d]{6}$/i.test(raw) : !Number.isFinite(Number(raw)))) continue;
        field.value = raw;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      playback.captureDefaults();
    }
    const explicitPreset = document.getElementById(fallbackPreset);
    if (explicitPreset && (saved.get("preset") !== requested.get("preset") || !saved.size)) explicitPreset.click();
    for (const field of controls()) {
      const raw = requested.get(field.id);
      const valid = raw?.trim() && (field.type === "color" ? /^#[a-f\d]{6}$/i.test(raw) : Number.isFinite(Number(raw)));
      const value = valid ? raw : isLegacy && keys.includes(field.id as Key) ? String(fallback[field.id as Key]) : null;
      if (value === null) continue;
      const previous = field.value;
      field.value = value;
      if (previous !== field.value) field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    playback.restore(requested);
    playback.maps.subscribe(() => kit.refresh());
    await restoreTextures("skills:ink-slash", playback.maps);
    kit.refresh();
    shareButton.disabled = false;
    refresh();
  }
  document.getElementById("scene-settings")?.addEventListener("studiosettingschange", refresh);
  function shareURL() {
    const url = playback ? new URL(location.pathname, location.origin) : new URL(location.href);
    url.searchParams.set("lang", localLanguage());
    if (!playback) return url.href;
    const selected = document.querySelector<HTMLButtonElement>('#presets button[aria-pressed="true"]');
    if (selected) url.searchParams.set("preset", selected.id);
    for (const key of keys) url.searchParams.set(key, String(input(key)?.value ?? fallback[key]));
    for (const field of controls()) url.searchParams.set(field.id, field.value);
    copyStudioQuery(url);
    playback.write(url.searchParams);
    return url.href;
  }
  async function copy(button: HTMLButtonElement, value: string) {
    const ok = await copyText(value);
    if (ok && button === copyButton) recordEffectCopy("skills:ink-slash");
    status.classList.toggle("gd-copy-announcement", ok);
    showCopyFeedback(button, ok, status);
    offerManualCopy(manual, value, ok);
  }
  guide.addEventListener("panelopen", () => { if (details?.open) writePrompt(true); });
  details?.addEventListener("toggle", () => { if (details.open) writePrompt(); });
  writePrompt();
  copyButton.addEventListener("click", () => {
    writePrompt(true);
    if (prompt.textContent?.trim()) void copy(copyButton, prompt.textContent);
  });
  shareButton.addEventListener("click", () => copy(shareButton, shareURL()));
  document.addEventListener("beforelanguagechange", event => { event.detail.url = new URL(shareURL()); });
  document.querySelector("#stage")!.addEventListener("inkparameterschange", refresh);
  window.addEventListener("pagehide", event => { if (!event.persisted) kit.dispose(); });
  return { ready, refresh, shareURL, controlKeys: () => [...keys, ...controls().map(field => field.id)], unavailable() { shareButton.disabled = false; } };
}
