import { localGalleryEditor } from "../ui/navigation";
import { translate, type Locale } from "../language";
import { isPreviewStateKey } from "./studio-state";
import "./preview-defaults.css";
import { savedPreviewQuery, setSavedPreviewDefaults, mergePreviewDefaults, type PreviewDefaultPair } from "./preview-default-state";
export { savedPreviewQuery, hasSavedPreviewDefaults, mergePreviewDefaults } from "./preview-default-state";

type Pair = PreviewDefaultPair;
type Registry = { version: 1; defaults: Record<string, Pair[]> };
const base = import.meta.env.BASE_URL;
const endpoint = base + "__admin/preview-defaults";
const cameraKeys = new Set(["camera", "orbit", "focus", "pan", "mode", "output", "preset", "angle", "auto", "slow"]);
let currentKey = "", currentPairs: Pair[] | null = null;
let generation = 0;
let registry: Promise<Registry> | undefined;

function loadRegistry() {
  return fetch(base + "preview-defaults.json", { cache: import.meta.env.DEV ? "no-store" : "default" })
    .then(res => { if (!res.ok) throw Error("Defaults unavailable"); return res.json() as Promise<Registry>; })
    .then(data => { if (data.version !== 1 || !data.defaults) throw Error("Invalid defaults"); return data; });
}

/** Seed the existing share-link readers before any scene, material or model mounts. */
export async function preparePreviewDefaults(key: string, supports?: (name: string) => boolean) {
  const ticket = ++generation;
  currentKey = key; currentPairs = null; setSavedPreviewDefaults(null);
  const href = location.href;
  try {
    const data = await (import.meta.env.DEV ? loadRegistry() : registry ??= loadRegistry());
    if (ticket !== generation || location.href !== href) return false;
    currentPairs = data.defaults[key] ?? null;
    // Keep the complete revision for the editor's optimistic write check.
    // An explicitly selected alternate renderer can replay only its own defaults.
    const applicable = currentPairs && supports ? currentPairs.filter(([name]) => supports(name)) : currentPairs;
    setSavedPreviewDefaults(applicable);
    if (applicable) {
      const url = new URL(href);
      mergePreviewDefaults(url.searchParams, applicable);
      if (url.href !== href) history.replaceState(history.state, "", url);
    }
  } catch (error) {
    if (ticket === generation) console.warn("Preview defaults unavailable", error);
  }
  return ticket === generation;
}

// An opt-in renderer only applies settings that it supports. Portable replays
// use the full studio. Keep its other settings in both the kit and the editor
// snapshot without putting them back in the live node-renderer URL.
export function completePreviewSnapshot(key: string, query: URLSearchParams) {
  if (key !== currentKey || !currentPairs) return;
  const active = savedPreviewQuery();
  mergePreviewDefaults(query, currentPairs.filter(([name]) => !active.has(name)));
}

export function snapshotPreviewDefaults(url: URL, keys: Iterable<string> = []): Pair[] {
  const controlKeys = new Set(keys);
  return [...url.searchParams].filter(([key]) =>
    key !== "preview.phase" && (key === "edit" || isPreviewStateKey(key) || cameraKeys.has(key) || controlKeys.has(key)));
}

function cleanURL(keys: Iterable<string>) {
  const url = new URL(location.href);
  for (const [key] of snapshotPreviewDefaults(url, keys)) url.searchParams.delete(key);
  for (const key of ["t", "time", "paused"]) url.searchParams.delete(key);
  return url;
}

/** The local server, not a URL flag or localStorage, authorizes writes. */
export function mountPreviewDefaultsAdmin(host: HTMLElement, key: string, lang: Locale,
  capture: () => URL, keys: Iterable<string> = [], unsupported?: () => boolean) {
  if (!localGalleryEditor || currentKey !== key) return () => {};
  const controlKeys = [...keys];
  const events = new AbortController();
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const section = document.createElement("div");
  section.className = "preview-defaults-admin";
  const save = document.createElement("button"), reset = document.createElement("button");
  save.type = reset.type = "button";
  save.dataset.previewDefaults = "save"; reset.dataset.previewDefaults = "restore";
  save.textContent = t("Save as default", "保存为默认值");
  reset.textContent = t("Restore original", "恢复原始默认值");
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.className = "preview-defaults-status";
  section.append(save, reset, status);
  let expected = currentPairs;
  function reflect() {
    reset.disabled = expected === null;
    status.textContent = expected === null ? t("Original defaults", "当前使用原始默认值") : t("Saved defaults", "已保存默认配置");
  }
  async function submit(restore: boolean) {
    if (restore && !confirm(t("Restore the original defaults for this effect?", "确定恢复此效果的原始默认值？"))) return;
    if (!restore && unsupported?.()) {
      status.textContent = t("Remove local uploads or custom models before saving public defaults.", "请先移除本地上传资源或自定义模型，再保存公开默认值。");
      return;
    }
    let values: Pair[] | null = null;
    if (!restore) {
      try { values = snapshotPreviewDefaults(capture(), controlKeys); }
      catch { status.textContent = t("Could not capture preview settings.", "无法获取当前预览参数。"); return; }
      if (values.some(([key, value]) => key === "studio.model" && value === "custom")) {
        status.textContent = t("Custom local models are not publishable.", "本地自定义模型不能作为公开默认值。"); return;
      }
    }
    save.disabled = reset.disabled = true;
    status.textContent = t("Saving…", "正在保存…");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, expected, values }), signal: events.signal,
      });
      if (!response.ok) {
        if (response.status === 409) throw Error(t("Defaults changed in another tab. Reload before saving.", "其他页面已修改默认值，请刷新后再保存。"));
        throw Error(t("Could not save defaults.", "保存默认值失败。"));
      }
      const result = await response.json();
      expected = result.values; currentPairs = expected; setSavedPreviewDefaults(expected);
      status.textContent = t("Saved to the project.", "已保存到项目。");
      location.replace(cleanURL(controlKeys).href);
    } catch (error) {
      if (!events.signal.aborted) {
        save.disabled = false; reset.disabled = expected === null;
        status.textContent = error instanceof Error ? error.message : t("Save failed", "保存失败");
      }
    }
  }
  save.onclick = () => void submit(false); reset.onclick = () => void submit(true);
  void fetch(endpoint, { cache: "no-store", signal: events.signal }).then(async response => {
    if (!response.ok || events.signal.aborted || currentKey !== key || !host.isConnected) return;
    const data: Registry = await response.json();
    // Keep the revision loaded with this preview, never silently overwrite a newer edit.
    if (data.version !== 1 || !data.defaults || events.signal.aborted) return;
    reflect();
    const heading = host.querySelector(".inspector-heading-row");
    if (heading) heading.after(section); else host.prepend(section);
  }).catch(() => {});
  return () => { events.abort(); section.remove(); };
}
