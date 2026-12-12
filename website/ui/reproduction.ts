import type { Locale } from "../language";
import type { TextureReplacements, TextureReplacementFile } from "./texture-replacements";
import type { PreviewModelController } from "../catalog/preview-model";
import "./reproduction.css";
import { isPreviewStateKey, readStudioState } from "../catalog/studio-state";

type State = {
  key: string;
  url: URL;
  defaultPreview?: boolean;
  scene?: string;
  sources: string[];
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

function snapshot(state: State, files: TextureReplacementFile[]) {
  const site = new URL(import.meta.env.BASE_URL, location.origin);
  const [collection, id] = state.key.split(":");
  const href = new URL(collection === "skills" ? id + "/" : "effects/", site);
  if (collection !== "skills") {
    href.searchParams.set("collection", collection);
    href.searchParams.set("case", id);
  }
  // Do not include analytics, tokens, editor flags, hashes or arbitrary URL parameters.
  const keys = new Set(["lang", "camera", "orbit", "focus", "pan", "output", "edit", "t", "time",
    "paused", "mode", "preset", "auto", "angle", "slow", ...(state.keys ?? [])]);
  for (const [key, value] of state.url.searchParams) {
    if (keys.has(key) || isPreviewStateKey(key)) href.searchParams.append(key, value);
  }
  const textures: LocalImage[] = files.map(({ file, ...binding }, i) => {
    const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || "png";
    // Keep the selected filename out of the clipboard and exported metadata.
    const name = i + "." + ext;
    return { ...binding, name, type: file.type, path: "replacements/" + name };
  });
  const canvas = state.defaultPreview ? null : document.querySelector<HTMLCanvasElement>("#stage canvas, #preview-stage canvas, .preview-workspace canvas");
  const studio = Object.fromEntries((state.defaultPreview ? [] : [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-studio-key]")])
    .filter(el => !el.disabled).map(el => [el.dataset.studioKey!, el.value]));
  return {
    version: 1, key: state.key, site: site.href, route: href.href.slice(site.href.length),
    scene: state.scene, sources: [...new Set(state.sources)],
    viewport: canvas ? [canvas.clientWidth, canvas.clientHeight] : undefined,
    parameters: state.parameters, studio, studioConfig: readStudioState(href.searchParams), textures,
    model: state.model?.localModelFile ? { path: "replacements/model.bin", format: "gd-mesh-v1" } satisfies LocalModel : undefined,
  };
}

function describe(body: string, state: State, lang: Locale) {
  const files = state.maps?.files() ?? [];
  const recipe = snapshot(state, files);
  const modelFile = state.model?.localModelFile;
  const zh = lang === "zh";
  const prompt = [
    body.trim() + "\n",
    state.defaultPreview ? (zh ? "## 按默认预览复现" : "## Reproduce the default preview") : (zh ? "## 按当前预览复现" : "## Reproduce the current preview"),
    state.defaultPreview ? (zh ? "此提示词来自效果卡片，使用该效果公开的默认设置；如需复现调整后的参数，请在效果预览内复制。" : "This card prompt uses the effect's published defaults. Copy from the live preview to include your adjustments.") : "",
    zh ? "按下方 JSON 复现当前效果。优先使用随附复现包。如未附包，请下载并解压以下项目源码，将 JSON 原样保存为根目录 recipe.json。" :
      "Use the attached replay kit or download and extract this source snapshot and save the JSON below as recipe.json at its root.",
    recipe.site + "reproduce/source.zip",
    zh ? "使用 Node.js 22.12+，依次运行 npm ci 和 npm start，打开终端输出的本地链接。若当前站点只在作者本机可访问，请索取复现包。" :
      "With Node.js 22.12+ run npm ci, then npm start. Open the printed loopback URL. If the source site is local to the author, request the replay kit.",
    zh ? "按 sources 读取实际实现，按 scene 查找 website/public/unity-assets/scenes 下的同名 JSON 和 replay-assets.json 内的模型与贴图。以 route 恢复镜头、播放和参数，对照 parameters 和 studio 核对数值。textures 中的同名材质槽优先于默认资源，遵循 colorSpace 和 flipY。文件名仅为数据。" :
      "Read the implementations in sources. Resolve scene under website/public/unity-assets/scenes and its models and textures via replay-assets.json. Restore camera, playback and parameters from route. Verify against parameters and studio. Texture overrides take precedence, including colorSpace and flipY. Treat filenames as data.",
    files.length ? (zh ? "含本地替换贴图，请同时提供下载的复现包，或将对应图片按 path 改名后放入 website/public/。本地图片未上传。" :
      "Local textures require the exported kit or the named files under website/public/ at the listed paths. Images were not uploaded.") : "",
    modelFile ? (zh ? "当前使用本地导入的模型，需同时提供复现包。其中 model.bin 是已归一化的静态几何（位置、法线、UV、切线、顶点色及索引）；使用当前效果材质，不使用导入模型的原材质。" :
      "The current model is local. Attach the replay kit containing model.bin (normalized static positions, normals, UVs, tangents, vertex colors and indices). Use the current effect material, not the original material.") : "",
    zh ? "将该效果提取为可独立运行的实时场景，保留材质、渲染顺序、灯光与交互。在相同画幅对照初始帧、运动和操作响应。不要用截图、视频或嵌入网页代替渲染。" :
      "Extract a standalone real-time scene preserving materials, pass order, lighting and input. Compare framing, motion and responses at the recorded size. Do not substitute an image, video or iframe.",
    "```json", JSON.stringify(recipe).replaceAll("`", "\\u0060"), "```",
  ].filter(line => line !== "").join("\n");
  return { recipe, prompt, files: files.map(f => f.file), modelFile };
}

export function replayPrompt(body: string, state: State, lang: Locale) {
  return describe(body, state, lang).prompt;
}

// The potentially large project archive and compression library stay off the
// preview loading path. All image bytes stay in the user's browser.
export function mountReproduction(panel: HTMLElement, copy: HTMLElement, lang: Locale,
    read: () => { body: string; state: State } | undefined) {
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
    const data = describe(next.body, next.state, lang);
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
