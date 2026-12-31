import { localized, translate, type Locale } from "../language";
import type { TextureReplacements, TextureReplacementFile } from "./texture-replacements";
import type { PreviewModelController } from "../catalog/preview-model";
import "./reproduction.css";
import { controls, isPreviewStateKey, readStudioState } from "../catalog/studio-state";
import { previewEnvironmentPresets } from "../catalog/studio-environment-presets";
import { bladeShots, bladeStudio } from "../catalog/blade-shots";

type PromptState = {
  key: string;
  url: URL;
  defaultPreview?: boolean;
  verticalFov?: number;
  scene?: string;
  maps?: TextureReplacements;
  model?: PreviewModelController;
  parameters?: Record<string, unknown>;
  keys?: string[];
};
interface LocalImage extends Omit<TextureReplacementFile, "file"> {
  path: string; name: string; type: string;
}
type LocalModel = { path: "replacements/model.bin"; format: "gd-mesh-v1" };
declare const __GD_REPLAY__: null | { key: string; textures: LocalImage[]; model?: LocalModel };

export async function restoreLocalModel(key: string, model?: PreviewModelController) {
  if (__GD_REPLAY__?.key !== key || !__GD_REPLAY__.model) return;
  const source = __GD_REPLAY__.model;
  if (!model || source.path !== "replacements/model.bin" || source.format !== "gd-mesh-v1") throw Error("Invalid local model recipe");
  const response = await fetch(import.meta.env.BASE_URL + source.path);
  if (!response.ok) throw Error("Missing local model geometry");
  await model.restoreLocalModel(await response.blob());
}

export async function restoreTextures(key: string, maps: TextureReplacements) {
  if (__GD_REPLAY__?.key !== key) return;
  for (const image of __GD_REPLAY__.textures) {
    if (!/^replacements\/\d+\.[a-z0-9]+$/.test(image.path)) throw Error("Invalid texture path");
    const response = await fetch(import.meta.env.BASE_URL + image.path);
    if (!response.ok) throw Error("Missing texture " + image.path);
    await maps.restore(image.id, new File([await response.blob()], image.name, { type: image.type }));
  }
}

function snapshot(state: PromptState, files: TextureReplacementFile[]) {
  const [collection, id] = state.key.split(":");
  const path = collection === "skills" ? id + "/" : "effects/";
  const query = new URLSearchParams();
  if (collection !== "skills") {
    query.set("collection", collection);
    query.set("case", id);
  }
  // Do not include analytics, tokens, editor flags, hashes or arbitrary URL parameters.
  const keys = new Set(["lang", "camera", "orbit", "focus", "pan", "output", "edit", "t", "time",
    "paused", "mode", "preset", "auto", "angle", "slow", ...(state.keys ?? [])]);
  for (const [key, value] of state.url.searchParams) {
    if (keys.has(key) || isPreviewStateKey(key)) query.append(key, value);
  }
  if (collection === "skills" && bladeShots.has(id)) {
    if (!query.has("studio.environment")) query.set("studio.environment", bladeStudio.environment);
    if (!query.has("studio.grid")) query.set("studio.grid", String(bladeStudio.grid));
  }
  const textures = files.map(({ id, material, key, colorSpace, flipY }) =>
    ({ id, material, key, colorSpace, flipY }));
  const canvas = state.defaultPreview ? null : document.querySelector<HTMLCanvasElement>("#stage canvas, #preview-stage canvas, .preview-workspace canvas");
  const studio = Object.fromEntries((state.defaultPreview ? [] : [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-studio-key]")])
    .filter(el => !el.disabled).map(el => [el.dataset.studioKey!, el.value]));
  const recipe = {
    version: 1, key: state.key, route: path + "?" + query,
    scene: state.scene,
    viewport: canvas ? [canvas.clientWidth, canvas.clientHeight] : undefined,
    parameters: state.parameters, studio, studioConfig: readStudioState(query), textures,
    model: state.model?.localModelFile ? "custom" : undefined,
  };
  return { recipe, query, defaultPreview: state.defaultPreview, verticalFov: state.verticalFov };
}

// The clipboard must work in an empty project. Only the downloadable kit
// needs the source tree, binary inputs and the origin used to collect them.
function describe(body: string, lang: Locale, { recipe, query, defaultPreview, verticalFov }: ReturnType<typeof snapshot>) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const settings: string[] = [];
  if (recipe.viewport) settings.push(t("Viewport", "画幅") + " " + recipe.viewport.join(" × ") + " px");
  const coordinates = (name: string) => query.get(name)?.split(",").map(Number) ?? [];
  const camera = coordinates("camera");
  const position = camera.length === 11 ? camera.slice(0, 3) : coordinates("orbit");
  const focus = camera.length === 11 ? camera.slice(3, 6) : coordinates("focus");
  if (position.length === 3 && position.every(Number.isFinite))
    settings.push(t("Camera position", "相机位置") + " (" + position.join(", ") + ")");
  if (focus.length === 3 && focus.every(Number.isFinite))
    settings.push(t("Look at", "注视点") + " (" + focus.join(", ") + ")");
  if (verticalFov) settings.push(t("Vertical FOV", "垂直视场角") + " " + verticalFov + "°");
  if (camera.length === 11) settings.push(t("Zoom", "缩放") + " " + camera[6] + "×");
  if (recipe.key === "skills:ink-slash" && camera.length === 8) {
    const [yaw, pitch, zoom, ratio, follow, ...pivot] = camera;
    settings.push(t("Yaw and pitch", "偏航角和俯仰角") + " (" + yaw + ", " + pitch + ") rad",
      t("Camera distance multiplier", "镜头距离倍率") + " " + Number((zoom * ratio).toFixed(5)),
      follow ? t("Track the subject", "跟随主体") : t("Look at", "注视点") + " (" + pivot.join(", ") + ")");
  }
  const time = query.get("t") ?? query.get("time");
  if (time !== null && Number.isFinite(Number(time)))
    settings.push(t("Start time", "起始时间") + " " + Number(time) + " s");
  if (query.has("t") || query.get("paused") === "1") settings.push(t("Start paused", "初始暂停"));

  // Card copy has no mounted studio controls. Read its published overrides.
  if (defaultPreview) {
    const env = previewEnvironmentPresets.find(row => row.id === query.get("studio.environment"));
    if (env) settings.push(t("Environment", "环境反射") + " " + localized(env, lang));
    for (const [key, spec] of Object.entries(controls)) {
      const value = query.get("studio." + key);
      if (value === null || !Number.isFinite(Number(value))) continue;
      const choice = "choices" in spec && spec.choices[Number(value)];
      settings.push(localized(spec, lang) + " " + (choice ? localized(choice, lang) : value + spec.unit));
    }
  } else {
    for (const key of ["aa", "toneMapping"] as const) {
      const choice = controls[key].choices[Number(recipe.studio[key])];
      if (choice) settings.push(localized(controls[key], lang) + " " + localized(choice, lang));
    }
  }

  return [
    t("Build and run this interactive effect in a clean TypeScript, Three.js and Vite project. Use the specification below as your starting point.",
      "请在空白的 TypeScript、Three.js 和 Vite 项目中实现以下实时交互效果，运行并验证。"),
    "",
    body.trim(),
    "",
    defaultPreview ? t("## Reproduce the default preview", "## 按默认预览复现") : t("## Reproduce the current preview", "## 按当前预览复现"),
    ...settings.map(setting => "- " + setting),
    "",
    t("Use the JSON below as initial settings. Wire controls to the live effect, support reset and verify each acceptance check. Render the scene directly without screenshots, video or an iframe.",
      "按下方 JSON 设置初始值。将控件绑定到实际渲染或交互，支持复位，逐项验证验收标准。使用实时渲染，禁止用截图、视频或嵌入网页代替。"),
    t("If an asset is unavailable, generate it procedurally or include a redistributable equivalent. Keep the demo runnable and document visible differences.",
      "缺少原始素材时，用程序生成或选用可分发的替代素材，确保示例可以运行，并说明视觉差异。"),
    ...(recipe.textures.length ? [t("Match texture overrides by slot, including colorSpace and flipY. The image bytes are separate from this text.",
      "按材质槽应用自定义贴图，保留 colorSpace 和 flipY。文本中不含图片本身。")] : []),
    ...(recipe.model ? [t("Apply the material to the custom static mesh if supplied. Otherwise generate a UV-mapped test mesh with normals.",
      "有自定义静态网格时，将当前材质应用到该网格。未提供时，生成带 UV 和法线的测试网格。")] : []),
    "", "```json", JSON.stringify(recipe).replaceAll("`", "\\u0060"), "```",
  ].join("\n");
}

export function replayPrompt(body: string, state: PromptState, lang: Locale) {
  return describe(body, lang, snapshot(state, state.maps?.files() ?? []));
}

// The potentially large project archive and compression library stay off the
// preview loading path. All image bytes stay in the user's browser.
export function mountReproduction(panel: HTMLElement, copy: HTMLElement, lang: Locale,
    read: () => { body: string; state: PromptState; sources: string[] } | undefined) {
  const zh = lang === "zh";
  const row = document.createElement("div");
  row.className = "replay-download";
  const button = document.createElement("button");
  button.type = "button";
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const quick = document.createElement("button");
  quick.type = "button";
  quick.className = "replay-quick";
  quick.hidden = true;
  quick.textContent = zh ? "复现包" : "Kit";
  quick.title = zh ? "下载含本地资源的复现包" : "Download kit with local assets";
  quick.setAttribute("aria-label", quick.title);
  row.append(button, status);
  panel.prepend(row);
  copy.after(quick);
  let worker: Worker | undefined;
  function refresh() {
    const next = read();
    const count = next?.state.maps?.files().length ?? 0;
    const localModel = Boolean(next?.state.model?.localModelFile);
    quick.hidden = !count && !localModel;
    button.disabled = quick.disabled = !!worker || !next;
    const label = zh ? "下载复现包" : "Download replay kit";
    button.textContent = worker ? (zh ? "正在打包…" : "Packaging…") : label;
    quick.textContent = worker ? "…" : zh ? "复现包" : "Kit";
    const localAssets = [
      count ? (zh ? count + " 张本地原图及其元数据" : count + " original image(s) with metadata") : "",
      localModel ? (zh ? "1 个本地静态模型" : "1 local static model") : "",
    ].filter(Boolean);
    status.textContent = localAssets.length ? (zh ? "含 " + localAssets.join("、") + "，请随提示词提供。" :
      localAssets.join(", ") + ". Attach this kit to the prompt.") :
      (zh ? "源码、场景资源与当前设置" : "Source, scene assets and current settings");
  }
  function download() {
    const next = read();
    if (!next || worker) return;
    if (!window.isSecureContext && next.state.scene) {
      status.textContent = zh ? "请使用 HTTPS 或 localhost 导出带校验的场景资源。" : "Use HTTPS or localhost to export verified scene assets.";
      quick.title = status.textContent;
      return;
    }
    const { state, body } = next;
    const files = state.maps?.files() ?? [];
    const preview = snapshot(state, files);
    const textures: LocalImage[] = files.map(({ file }, i) => {
      const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || "png";
      const name = i + "." + ext;
      return { ...preview.recipe.textures[i], name, type: file.type, path: "replacements/" + name };
    });
    const model: LocalModel | undefined = preview.recipe.model
      ? { path: "replacements/model.bin", format: "gd-mesh-v1" } : undefined;
    const data = {
      recipe: { ...preview.recipe, textures, model, sources: [...new Set(next.sources)] },
      prompt: describe(body, lang, preview),
      files: files.map(f => f.file),
      modelFile: state.model?.localModelFile,
    };
    const done = (error?: string) => {
      worker?.terminate();
      worker = undefined;
      refresh();
      if (error) {
        status.textContent = (zh ? "打包失败，请重试。" : "Package failed. Retry. ") + error;
        quick.textContent = zh ? "重试" : "Retry";
      } else status.textContent = zh ? "已生成复现包" : "Replay kit ready";
    };
    worker = new Worker(new URL("./reproduction-worker.ts", import.meta.url), { type: "module" });
    worker.onerror = event => done(event.message || "Worker error");
    worker.onmessage = ({ data: result }) => {
      if (result.error) return done(result.error);
      const url = URL.createObjectURL(new Blob([result.zip], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "GameDev-AI-" + data.recipe.key.replace(":", "-") + ".zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      done();
    };
    worker.postMessage(data);
    refresh();
  }
  button.onclick = quick.onclick = download;
  return { refresh, dispose() { worker?.terminate(); row.remove(); quick.remove(); } };
}
