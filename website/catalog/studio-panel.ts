import { translate, localized, message, type Locale } from "../language";
import { previewModelOptions, previewModelQueryKey, previewModelFromQuery, isPreviewModelId, localPreviewModelOption, type PreviewModelId, type BuiltinPreviewModelId } from "./preview-model-options";
import { parameterText, parameterLanguage, parameterLocalizer } from "../ui/parameter-language";
import { previewEnvironmentPresets, defaultPreviewEnvironment, previewEnvironmentQueryKey as environmentQueryKey, isPreviewEnvironmentId, previewEnvironmentFromQuery, type PreviewEnvironmentId } from "./studio-environment-presets";
import { bindNumberEntry } from "../ui/number-entry";
import type { ParameterHistory } from "../ui/parameter-history";
import { mountPreviewModelToolbar } from "../ui/preview-model-toolbar";
import type { PreviewModelController } from "./preview-model";
import { createParameterModule } from "../ui/parameter-modules";
import { mountStudioLights, studioLightsFor, studioLightsKey } from "./studio-lights";
import "./studio-panel.css";
import { mountStudioPresets } from "./studio-presets";
import { savedPreviewQuery } from "./preview-default-state";

import { controls, postFeatures, postPrefix, replaceStudioState, readStudioState, type Caption, type Spec, type Key, type PostFeature } from "./studio-state";

type Binding = { initial: number; apply(value: number): void; options?: readonly number[]; sampleCount?(mode: number): number };
export type StudioEffectOverrides = Partial<Record<Key, number>>;
export type StudioBindings = Partial<Record<Key, Binding>>;
const bindings = new WeakMap<HTMLCanvasElement, StudioBindings>();
type PreviewModelBinding = { initial?: BuiltinPreviewModelId; controller?: PreviewModelController; knot?: boolean; apply(value: PreviewModelId): void };
const previewModels = new WeakMap<HTMLCanvasElement, PreviewModelBinding>();
const modelToolbarCleanup = new WeakMap<HTMLCanvasElement, () => void>();
export type StudioEnvironmentStatus = {
  status: "idle" | "loading" | "ready" | "error";
  id: PreviewEnvironmentId;
  activeId: PreviewEnvironmentId;
};
type EnvironmentBinding = { initial?: PreviewEnvironmentId; apply(value: PreviewEnvironmentId): void; retry?(): void };
const environments = new WeakMap<HTMLCanvasElement, EnvironmentBinding>();
const environmentPanelCleanup = new WeakMap<HTMLCanvasElement, () => void>();
const lightPanelCleanup = new WeakMap<HTMLCanvasElement, () => void>();


/** The selected request and the environment that finished loading stay distinct. */
export function registerStudioEnvironmentControl(canvas: HTMLCanvasElement, binding: EnvironmentBinding) {
  environments.set(canvas, binding);
  return () => {
    if (environments.get(canvas) !== binding) return;
    environments.delete(canvas);
    environmentPanelCleanup.get(canvas)?.();
    environmentPanelCleanup.delete(canvas);
  };
}

/** Register after the model is ready, before mounting the shared scene panel. */
export function registerPreviewModelControl(canvas: HTMLCanvasElement, binding: PreviewModelBinding) {
  previewModels.set(canvas, binding);
  return () => {
    if (previewModels.get(canvas) !== binding) return;
    previewModels.delete(canvas);
    modelToolbarCleanup.get(canvas)?.();
    modelToolbarCleanup.delete(canvas);
  };
}
const effectOverrides = new WeakMap<HTMLCanvasElement, StudioEffectOverrides>();
const updatePanel = new WeakMap<HTMLCanvasElement, () => void>();
const prefix = "studio.";
const keys = Object.keys(controls) as Key[];
const featureByKey = new Map<Key, PostFeature>(postFeatures.flatMap(f=>f.keys.map(k=>[k,f] as const)));
const groups: (Caption & { keys: Key[]; open?: boolean; feature?: PostFeature })[] = [
  { en: "Environment", zh: "环境反射", open: true, keys: ["environmentIntensity", "environmentRotation", "environmentBackground", "skyboxResolution", "skyboxBlur"] },
  { en: "Floor", zh: "地面", keys: ["key", "fill", "stageBrightness", "grid"] },
  { en: "Anti-aliasing", zh: "抗锯齿", keys: ["aa","quality"], open: true },
  { en: "Auto exposure", zh: "自动曝光", keys: ["autoExposure","adaptationSpeed"] },
  ...postFeatures.map(feature=>({...feature,feature})),
];

export function clearStudioCanvas(canvas: HTMLCanvasElement) {
  for (const callbacks of [modelToolbarCleanup, environmentPanelCleanup, lightPanelCleanup]) {
    callbacks.get(canvas)?.();
    callbacks.delete(canvas);
  }
  bindings.delete(canvas);
  effectOverrides.delete(canvas);
  updatePanel.delete(canvas);
  previewModels.delete(canvas);
  environments.delete(canvas);
}

export function registerStudioControls(canvas: HTMLCanvasElement, values: StudioBindings) {
  bindings.set(canvas, values);
  const overrides = effectOverrides.get(canvas);
  if (overrides) for (const key of keys) {
    const value = overrides[key];
    if (value !== undefined) values[key]?.apply(value);
  }
}

export function isStudioEffectOverride(canvas: HTMLCanvasElement, key: keyof StudioBindings) {
  return effectOverrides.get(canvas)?.[key] !== undefined;
}

export function studioSampleCount(canvas: HTMLCanvasElement, mode: number): number {
  return bindings.get(canvas)?.aa?.sampleCount?.(mode) ?? 0;
}

export function setStudioEffectOverrides(canvas: HTMLCanvasElement, values: StudioEffectOverrides): void {
  const old = effectOverrides.get(canvas) ?? {};
  if (keys.every(key => old[key] === values[key])) return;
  effectOverrides.set(canvas, { ...values });
  const update = updatePanel.get(canvas);
  if (update) update();
  else {
    const controls = bindings.get(canvas);
    for (const key of keys) {
      const binding = controls?.[key];
      if (binding && old[key] !== values[key]) binding.apply(values[key] ?? binding.initial);
    }
  }
}

function requestedValue(query: URLSearchParams, key: Key) {
  const current = query.get(prefix + key);
  if (key !== "aa" || current !== null) return current;
  const old = query.get(prefix + "msaa");
  return old === "0" ? "0" : old === "1" ? "2" : old === "2" ? "3" : null;
}

function valueFor(spec: Spec, raw: string | null, binding: Binding) {
  if (raw === null || !raw.trim() || !Number.isFinite(Number(raw))) return binding.initial;
  const { min, max, step } = spec;
  const value = Math.min(max, Math.max(min, Number(raw)));
  const snapped = Number((min + Math.round((value - min) / step) * step).toFixed(3));
  return binding.options && !binding.options.includes(snapped) ? binding.initial : snapped;
}

export function copyStudioQuery(target: URL) {
  const source = new URL(location.href);
  replaceStudioState(target.searchParams, source.searchParams);
}

function translated<K extends keyof HTMLElementTagNameMap>(tag: K, caption: Caption) {
  const node = document.createElement(tag);
  parameterText(node, caption.en, caption.zh);
  return node;
}

type PanelOptions = {
  embedded?: boolean;
  history?: ParameterHistory;
  extraSettings?: { canReset(): boolean; reset(): void };
};

export function mountStudioPanel(host: HTMLElement, canvas: HTMLCanvasElement | null, options: PanelOptions = {}) {
  if (canvas) {
    environmentPanelCleanup.get(canvas)?.();
    lightPanelCleanup.get(canvas)?.();lightPanelCleanup.delete(canvas);
    modelToolbarCleanup.get(canvas)?.();
    modelToolbarCleanup.delete(canvas);
  }
  host.replaceChildren();
  const available = (canvas && bindings.get(canvas)) ?? {};
  const modelBinding = canvas && previewModels.get(canvas);
  const environmentBinding = canvas && environments.get(canvas);
  const lightRig = canvas ? studioLightsFor(canvas) : undefined;
  if (!canvas || (!Object.keys(available).length && !modelBinding && !environmentBinding && !lightRig)) return;
  const targetCanvas = canvas;
  const panel = document.createElement(options.embedded ? "div" : "details");
  panel.className = options.embedded ? "studio-adjustments studio-embedded" : "studio-adjustments";
  if (!options.embedded) panel.append(translated("summary", { en: "Scene settings", zh: "场景设置" }));
  const body = document.createElement("div");
  body.className = "studio-control-body";
  panel.append(body);
  const fields = new Map<Key, { row: HTMLElement; initial: number; read(): number; set(value: number): void }>();
  const initialQuery = new URL(location.href).searchParams;
  const savedQuery = savedPreviewQuery();
  type PostMode = "auto"|"on"|"off";
  const postModes = new Map<string,PostMode>();
  const defaultPostModes = new Map<string,PostMode>();
  const featureSwitches = new Map<string,HTMLInputElement>();
  for (const feature of postFeatures) {
    const raw=initialQuery.get(postPrefix+feature.id);
    postModes.set(feature.id,raw==="0"?"off":raw==="1"?"on":"auto");
    const saved = savedQuery.get(postPrefix+feature.id);
    defaultPostModes.set(feature.id,saved==="0"?"off":saved==="1"?"on":"auto");
  }
  let lightPanel: ReturnType<typeof mountStudioLights>|undefined;
  function effective(key:Key,value:number) {
    const owned=overridden(key);
    if(owned!==undefined)return owned;
    const f=featureByKey.get(key);
    return f&&postModes.get(f.id)==="off"&&f.neutral[key]!==undefined ? f.neutral[key]! : value;
  }
  function featureActive(f:PostFeature){
    const mode=postModes.get(f.id);
    return mode==="on"||(mode!=="off"&&Object.entries(f.neutral).some(([key,neutral])=>{
      const k=key as Key;
      const value=overridden(k)??fields.get(k)?.read()??available[k]?.initial;
      return value!==undefined&&value!==neutral;
    }));
  }
  let modelField: { initial: PreviewModelId; read(): PreviewModelId; set(value: PreviewModelId): void } | undefined;
  let environmentField: { initial: PreviewEnvironmentId; read(): PreviewEnvironmentId; set(value: PreviewEnvironmentId): void } | undefined;
  const syncOverrides: Array<() => void> = [];
  const modules: { module: ReturnType<typeof createParameterModule>; keys: Key[]; environment: boolean }[] = [];
  const dependencies = {
    focusDistance: { source: "dof", en: "Enable depth of field to adjust focus.", zh: "开启景深后可调节对焦距离。" },
    adaptationSpeed: { source: "autoExposure", en: "Enable auto exposure to adjust adaptation.", zh: "开启自动曝光后可调节适应速度。" },
    lutStrength: { source: "lut", en: "Choose a color LUT to adjust its strength.", zh: "选择调色 LUT 后可调节强度。" },
  } as const;
  const overridden = (key: Key) => effectOverrides.get(targetCanvas)?.[key];
  const parameterEdits = options.history;
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "studio-reset";
  parameterText(reset, "Reset scene settings", "重置场景设置");
  function updateReset() {
    const unchanged = !lightPanel?.canReset() && ![...featureSwitches.keys()].some(id=>postModes.get(id)!==defaultPostModes.get(id)) && !options.extraSettings?.canReset() &&
      (!modelField || modelField.read() === modelField.initial) &&
      (!environmentField || environmentField.read() === environmentField.initial) &&
      ![...fields].some(([key, field]) => overridden(key) === undefined && field.read() !== field.initial);
    if (reset.disabled !== unchanged) reset.disabled = unchanged;
  }
  const url = new URL(location.href);
  const fire = () => host.dispatchEvent(new CustomEvent("studiosettingschange", { bubbles: true }));
  if(lightRig){
    lightPanel=mountStudioLights(lightRig,parameterEdits,()=>{updateReset();fire();},savedQuery.get(studioLightsKey));
    body.append(lightPanel.element);lightPanelCleanup.set(targetCanvas,lightPanel.dispose);
  }
  function applyPostMode(f:PostFeature,mode:PostMode){
    postModes.set(f.id,mode);
    for(const key of f.keys){const field=fields.get(key),binding=available[key];if(field&&binding)binding.apply(effective(key,field.read()));}
    const current=new URL(location.href);
    if(mode==="auto" && !savedQuery.has(postPrefix+f.id))current.searchParams.delete(postPrefix+f.id);
    else current.searchParams.set(postPrefix+f.id,mode==="auto"?"auto":mode==="on"?"1":"0");
    if(current.href!==location.href)history.replaceState(history.state,"",current);
    refreshVisibility();updateReset();fire();
  }
  function editPostMode(f:PostFeature,next:PostMode,seed=false){
    const before=postModes.get(f.id)??"auto";
    if(before===next)return;
    const work=()=>{
      if(seed&&next==="on"&&before==="auto"&&!featureActive(f)){
        for(const [key,value] of Object.entries(f.seed??{}))fields.get(key as Key)?.set(value);
      }
      applyPostMode(f,next);
      parameterEdits?.record(featureSwitches.get(f.id)??f,before,next,v=>applyPostMode(f,v));
    };
    if(parameterEdits)parameterEdits.batch(work);else work();
  }
  if (modelBinding) {
    const binding = modelBinding;
    const authored = binding.initial ?? "quinn";
    const savedModel = previewModelFromQuery(savedQuery, authored);
    const initial = savedModel === "custom" ? authored : savedModel;
    const requested = previewModelFromQuery(url.searchParams, initial);
    const missingLocal = requested === "custom" && !binding.controller?.hasLocalModel;
    let value: PreviewModelId = missingLocal ? initial : requested;
    if (missingLocal) {
      url.searchParams.delete(previewModelQueryKey);
      history.replaceState(history.state, "", url);
    }
    const row = document.createElement("div");
    row.className = "studio-adjustment studio-select-row";
    const label = translated("label", { en: "Model", zh: "模型" });
    label.htmlFor = "studio-model";
    const select = document.createElement("select");
    select.id = label.htmlFor;
    select.className = "parameter-select";
    select.dataset.previewModel = "true";
    select.dataset.initial = initial;
    const vessel = authored === "vessel" || initial === "vessel" || requested === "vessel";
    const knot = binding.knot || initial === "knot" || requested === "knot";
    const choices = previewModelOptions.filter(o => (o.id !== "vessel" || vessel) && (o.id !== "knot" || knot));
    for (const option of [...choices, ...(binding.controller ? [localPreviewModelOption] : [])]) {
      const node = translated("option", option);
      node.value = option.id;
      select.add(node);
    }
    let toolbar: ReturnType<typeof mountPreviewModelToolbar> | undefined;
    function reflect() {
      const custom = select.querySelector<HTMLOptionElement>('option[value="custom"]');
      if (custom) custom.hidden = custom.disabled = !binding.controller?.hasLocalModel;
      select.value = value;
      targetCanvas.dataset.previewModel = value;
      toolbar?.reflect();
    }
    function applyValue(next: PreviewModelId) {
      if (next === "custom" && !binding.controller?.hasLocalModel) return;
      binding.apply(next);
      value = next;
      reflect();
      const current = new URL(location.href);
      if (value === authored && !savedQuery.has(previewModelQueryKey)) current.searchParams.delete(previewModelQueryKey);
      else current.searchParams.set(previewModelQueryKey, value);
      if (current.href !== location.href) history.replaceState(history.state, "", current);
      updateReset();
      fire();
    }
    let selectionRevision=0;
    function edit(next: PreviewModelId) {
      const revision=++selectionRevision;
      if (value === next) { reflect(); return; }
      const finish=()=>{
        if(revision!==selectionRevision||!targetCanvas.isConnected)return;
        const before=value;
        applyValue(next);
        parameterEdits?.record(row,before,next,applyValue);
      };
      const ready=binding.controller?.prepareModel(next)??true;
      if(ready===true){finish();return;}
      if(ready===false){reflect();return;}
      targetCanvas.dataset.modelLoading=next;reflect();
      void ready.then(ok=>{if(ok)finish();}).catch(error=>{
        if(revision===selectionRevision){
          reflect();
          targetCanvas.dispatchEvent(new CustomEvent("previewmodelloaderror",{detail:String(error)}));
        }
      }).finally(()=>{if(revision===selectionRevision)delete targetCanvas.dataset.modelLoading;});
    }
    select.onchange = () => { if (isPreviewModelId(select.value)) edit(select.value); };
    reflect();
    if (value !== authored) binding.apply(value);
    modelField = { initial, read: () => value, set: edit };
    row.append(label, select);
    const toolbarHost = targetCanvas.closest(".preview-main, #live-frame")?.querySelector<HTMLElement>(".preview-model-tools");
    if (toolbarHost) {
      toolbar = mountPreviewModelToolbar(toolbarHost, {
        read: () => value, select: edit, missingLocal, choices,
        hasLocal: () => !!binding.controller?.hasLocalModel,
        importFiles: binding.controller ? async files => {
          ++selectionRevision; delete targetCanvas.dataset.modelLoading;
          if (!await binding.controller!.importLocalModel(files)) return false;
          const before = value;
          applyValue("custom");
          if (before !== "custom") parameterEdits?.record(row, before, "custom" as PreviewModelId, applyValue);
          return true;
        } : undefined,
      });
      modelToolbarCleanup.set(targetCanvas, toolbar.dispose);
      // Retain the same field for prompts, history and pages without a viewport toolbar.
      row.hidden = true;
    }
    body.append(row);
  }
  function mountEnvironment(binding: EnvironmentBinding) {
    const authored = binding.initial ?? defaultPreviewEnvironment;
    const initial = savedQuery.has(environmentQueryKey) ? previewEnvironmentFromQuery(savedQuery) : authored;
    let value = url.searchParams.has(environmentQueryKey) ? previewEnvironmentFromQuery(url.searchParams) : initial;
    const row = document.createElement("div");
    row.className = "studio-adjustment studio-environment-row";
    const picker = document.createElement("div");
    picker.className = "studio-environment-picker";
    picker.setAttribute("role", "radiogroup");
    picker.setAttribute("aria-labelledby", "studio-environment-label");
    const description = translated("span", { en: "Environment", zh: "环境反射" });
    description.id = "studio-environment-label";
    description.className = "studio-visually-hidden";
    const cards = new Map<PreviewEnvironmentId, { card: HTMLLabelElement; input: HTMLInputElement }>();
    for (const preset of previewEnvironmentPresets) {
      const card = document.createElement("label");
      card.className = "studio-environment-card";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "studio-environment";
      radio.value = preset.id;
      radio.dataset.environmentPreset = preset.id;
      radio.dataset.initial = initial;
      const image = document.createElement("img");
      image.src = preset.thumbnail;
      image.alt = "";
      image.width = 256;
      image.height = 128;
      image.loading = "lazy";
      image.decoding = "async";
      const caption = translated("span", preset);
      caption.className = "studio-environment-caption";
      radio.onchange = () => { if (radio.checked) edit(preset.id); };
      card.append(radio, image, caption);
      picker.append(card);
      cards.set(preset.id, { card, input: radio });
    }
    const status = document.createElement("div");
    status.className = "studio-environment-status";
    status.id = "studio-environment-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    picker.setAttribute("aria-describedby", status.id);
    const statusText = document.createElement("span");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "studio-environment-retry";
    retry.onclick = () => binding.retry ? binding.retry() : binding.apply(value);
    status.append(statusText, retry);
    let state: StudioEnvironmentStatus;
    function readStatus(): StudioEnvironmentStatus {
      const raw = targetCanvas.dataset.environmentState;
      return {
        status: raw === "loading" || raw === "ready" || raw === "error" ? raw : "idle",
        id: isPreviewEnvironmentId(targetCanvas.dataset.environmentRequested) ? targetCanvas.dataset.environmentRequested : value,
        activeId: isPreviewEnvironmentId(targetCanvas.dataset.environmentActive) ? targetCanvas.dataset.environmentActive : initial,
      };
    }
    function reflectStatus(lang = parameterLanguage()) {
      const active = previewEnvironmentPresets.find(preset => preset.id === state.activeId)!;
      const activeName = localized(active, lang);
      picker.dataset.environmentActive = state.activeId;
      picker.dataset.environmentState = state.status;
      picker.setAttribute("aria-busy", String(state.status === "loading"));
      const skyState = targetCanvas.dataset.skyboxState;
      const width = Number(targetCanvas.dataset.skyboxResolution);
      const actual = width > 0 ? width + " × " + width / 2 : translate("Procedural", "程序化", lang);
      const desired = Number(targetCanvas.dataset.skyboxDesired) / 1024;
      status.hidden = state.status !== "loading" && state.status !== "error" &&
        (!skyState || skyState === "hidden");
      retry.hidden = state.status !== "error" && skyState !== "error";
      retry.textContent = translate("Retry", "重试", lang);
      statusText.textContent = state.status === "error"
        ? message("Environment unavailable. Using {name}.", { name: activeName }, "环境加载失败，继续使用{name}。", lang)
        : state.status === "loading"
          ? message("Loading environment… Using {name}.", { name: activeName }, "正在加载环境… 当前使用{name}。", lang)
          : skyState === "loading" ? message("Loading {quality}K skybox…", { quality: desired }, "正在加载 {quality}K 天空盒…", lang)
          : skyState === "error" ? message("Skybox unavailable. Using {resolution}.", { resolution: actual }, "高清天空盒加载失败，当前使用 {resolution}。", lang)
          : message("Skybox: {resolution}", { resolution: actual }, "天空盒：{resolution}", lang);
      for (const [id, { card }] of cards) {
        card.classList.toggle("is-active", id === state.activeId);
        card.classList.toggle("is-error", id === value && state.status === "error");
      }
    }
    function reflect() {
      for (const [id, { input }] of cards) input.checked = id === value;
      picker.dataset.environmentRequested = value;
      reflectStatus();
    }
    function applyValue(next: PreviewEnvironmentId) {
      value = next;
      reflect();
      binding.apply(next);
      const current = new URL(location.href);
      if (value === authored && !savedQuery.has(environmentQueryKey)) current.searchParams.delete(environmentQueryKey);
      else current.searchParams.set(environmentQueryKey, value);
      if (current.href !== location.href) history.replaceState(history.state, "", current);
      updateReset();
      fire();
    }
    function edit(next: PreviewEnvironmentId) {
      if (value === next) return;
      const before = value;
      applyValue(next);
      parameterEdits?.record(row, before, next, applyValue);
    }
    function environmentChanged() {
      state = readStatus();
      reflectStatus();
      fire();
    }
    state = readStatus();
    parameterLocalizer(status, reflectStatus);
    targetCanvas.addEventListener("studioenvironmentchange", environmentChanged);
    const skyChanged = () => reflectStatus();
    targetCanvas.addEventListener("studioskyboxchange", skyChanged);
    environmentPanelCleanup.set(targetCanvas, () => {
      targetCanvas.removeEventListener("studioenvironmentchange", environmentChanged);
      targetCanvas.removeEventListener("studioskyboxchange", skyChanged);
    });
    reflect();
    // Reconcile the actual selected environment, even when it equals the
    // authored default. The studio coalesces requests that are already active.
    binding.apply(value);
    environmentField = { initial, read: () => value, set: edit };
    row.append(description, picker, status);
    return row;
  }
  function mountField(key: Key, binding: Binding) {
    const spec: Spec = controls[key];
    const row = document.createElement("div");
    row.className = "studio-adjustment";
    const label = document.createElement("label");
    label.htmlFor = "studio-" + key;
    label.id = label.htmlFor + "-label";
    label.append(translated("span", spec));
    if (spec.unit) label.append(" (" + spec.unit + ")");
    row.append(label);
    let value = valueFor(spec, requestedValue(url.searchParams, key), binding);
    let reflect: () => void;
    function applyValue(next: number, persist: boolean) {
      value = next;
      if (overridden(key) === undefined) binding.apply(effective(key,next));
      reflect();
      if (persist) writeURL();
      refreshVisibility();
      updateReset();
      fire();
    }
    function edit(next: number, persist = true) {
      if (value === next || overridden(key) !== undefined) return;
      const before = value;
      applyValue(next, persist);
      parameterEdits?.record(row, before, next, restored => applyValue(restored, true));
    }
    function writeURL() {
      const current = new URL(location.href);
      if (key === "aa") current.searchParams.delete(prefix + "msaa");
      if (value === binding.initial && !savedQuery.has(prefix + key)) current.searchParams.delete(prefix + key);
      else current.searchParams.set(prefix + key, String(value));
      if (current.href !== location.href) history.replaceState(history.state, "", current);
    }
    let input: HTMLSelectElement | HTMLInputElement;
    if (key==="environmentBackground"||key==="autoExposure"){
      const toggle=document.createElement("input");toggle.type="checkbox";toggle.className="studio-toggle";toggle.setAttribute("role","switch");
      reflect=()=>{toggle.checked=value===1;toggle.value=String(value);};
      toggle.onchange=()=>edit(toggle.checked?1:0);
      row.classList.add("studio-feature-switch");row.append(toggle);input=toggle;
    } else if (spec.choices) {
      const select = document.createElement("select");
      select.className = "parameter-select";
      spec.choices.forEach((caption, index) => {
        if (binding.options && !binding.options.includes(index)) return;
        const option = translated("option", caption);
        option.value = String(index);
        select.add(option);
      });
      reflect = () => { select.value = String(value); };
      if (key === "aa" && binding.sampleCount) {
        const sampleCount = binding.sampleCount;
        const status = document.createElement("small");
        status.id = "studio-sample-status";
        status.className = "studio-sample-status";
        status.setAttribute("role", "status");
        select.setAttribute("aria-describedby", status.id);
        row.append(status);
        reflect = () => {
          select.value = String(value);
          const actual = sampleCount(value);
          const requested = [0, 0, 2, 4, 8][value] ?? 0;
          const imageOnly = binding.options && !binding.options.includes(4);
          status.hidden = !requested && !imageOnly;
          if (imageOnly) parameterText(status, "Image-space AA for this composited pass", "此合成通道使用图像抗锯齿");
          else if (requested) parameterText(status, `Device: ${actual > 0 ? actual + "× MSAA" : "no multisampling"}`,
            `设备实际采样：${actual > 0 ? actual + "× MSAA" : "无多重采样"}`);
        };
      }
      select.onchange = () => edit(Number(select.value));
      row.classList.add("studio-select-row");
      row.append(select);
      input = select;
    } else {
      const slider = document.createElement("input");
      slider.type = "range";
      Object.assign(slider, { min: spec.min, max: spec.max, step: spec.step });
      const number = document.createElement("input");
      number.className = "studio-number";
      number.setAttribute("aria-labelledby", label.id);
      const syncNumber = bindNumberEntry(number, slider, spec, () => value, next => edit(next), true);
      reflect = () => { slider.value = String(value); syncNumber(); };
      slider.oninput = () => edit(slider.valueAsNumber, false);
      slider.onchange = () => { writeURL(); fire(); };
      row.classList.add("parameter-slider-row");
      row.append(slider, number);
      input = slider;
    }
    input.id = label.htmlFor;
    input.dataset.studioKey = key;
    input.dataset.initial = String(binding.initial);
    if (key in dependencies) {
      const dependency = dependencies[key as keyof typeof dependencies];
      const hint = translated("small", dependency);
      hint.className = "studio-field-hint";
      hint.id = input.id + "-hint";
      hint.hidden = true;
      row.append(hint);
      input.setAttribute("aria-describedby", hint.id);
      row.querySelector(".studio-number")?.setAttribute("aria-describedby", hint.id);
    }
    reflect();
    // A lesson can own a setting (e.g. MSAA On/Off) without overwriting the user's scene settings.
    let currentOverride = overridden(key);
    row.hidden = currentOverride !== undefined;
    const initial = effective(key,value);
    if (initial !== binding.initial) binding.apply(initial);
    syncOverrides.push(() => {
      const next = overridden(key);
      if (next !== currentOverride) {
        currentOverride = next;
        row.hidden = next !== undefined;
        binding.apply(effective(key,value));
      }
    });
    fields.set(key, {
      row, initial: valueFor(spec, requestedValue(savedQuery, key), binding), read: () => value,
      set: edit,
    });
    return row;
  }
  for (const group of groups) {
    const module = createParameterModule("studio-" + group.keys[0], group, {
      open: group.open || group.keys.some(key => url.searchParams.has(prefix + key)) || Boolean(group.feature && url.searchParams.has(postPrefix+group.feature.id)) ||
        Boolean(environmentBinding && group.keys.includes("environmentIntensity") && url.searchParams.has(environmentQueryKey)),
    });
    const section = module.body;
    section.classList.add("studio-group");
    const hasEnvironment = Boolean(environmentBinding && group.keys.includes("environmentIntensity"));
    if (hasEnvironment) section.append(mountEnvironment(environmentBinding!));
    for (const key of group.keys) {
      const binding = available[key];
      if (binding && !(lightRig && (key==="key"||key==="fill"))) section.append(mountField(key, binding));
    }
    if (!section.childElementCount) continue;
    if(group.feature){
      const f=group.feature,switcher=document.createElement("input");
      switcher.type="checkbox";switcher.className="studio-toggle studio-post-toggle";switcher.setAttribute("role","switch");
      switcher.dataset.postFeature=f.id;
      parameterLocalizer(switcher,l=>switcher.setAttribute("aria-label",localized(f,l)));
      switcher.setAttribute("aria-label",localized(f,parameterLanguage()));
      switcher.onclick=e=>e.stopPropagation();
      switcher.onchange=()=>editPostMode(f,switcher.checked?"on":"off",true);
      module.element.querySelector("summary")!.append(switcher);
      featureSwitches.set(f.id,switcher);
    }
    if (group.keys.includes("aa")) {
      const workflow = document.createElement("div");
      workflow.className = "studio-workflow";
      workflow.append(translated("span", { en: "Color workflow", zh: "颜色管线" }));
      const path = document.createElement("span");
      path.textContent = "Linear sRGB → sRGB";
      workflow.append(path);
      if (targetCanvas.dataset.studioSourceColor === "gamma") {
        workflow.append(translated("small", { en: "Unity source project: Gamma", zh: "Unity 源工程：Gamma" }));
      }
      section.append(workflow);
    }
    body.append(module.element);
    modules.push({ module, keys: group.keys, environment: hasEnvironment });
  }
  function capturePreset(){
    const query=new URLSearchParams();
    for(const [key,field] of fields)if(overridden(key)===undefined)query.set(prefix+key,String(field.read()));
    for(const f of postFeatures)if(featureSwitches.has(f.id)){
      const mode=postModes.get(f.id);if(mode!=="auto")query.set(postPrefix+f.id,mode==="on"?"1":"0");
    }
    if(environmentField)query.set(environmentQueryKey,environmentField.read());
    if(lightPanel)query.set(studioLightsKey,lightPanel.read());
    return readStudioState(query,true).values;
  }
  function applyPreset(values:Record<string,string>){
    const work=()=>{
      if(lightPanel){const raw=values[studioLightsKey];if(raw)lightPanel.apply(raw);else lightPanel.reset();}
      for(const f of postFeatures)if(featureSwitches.has(f.id)&&!f.keys.some(k=>overridden(k)!==undefined)){
        const raw=values[postPrefix+f.id];editPostMode(f,raw==="0"?"off":raw==="1"?"on":"auto");
      }
      for(const [key,field] of fields){
        const binding=available[key];
        if(binding&&overridden(key)===undefined)field.set(valueFor(controls[key],values[prefix+key]??null,binding));
      }
      if(environmentField){
        const id=values[environmentQueryKey];
        environmentField.set(isPreviewEnvironmentId(id)?id:environmentField.initial);
      }
      refreshVisibility();updateReset();fire();
    };
    if(parameterEdits)parameterEdits.batch(work);else work();
  }
  body.prepend(mountStudioPresets({read:capturePreset,apply:applyPreset,reset:()=>applyPreset(readStudioState(savedQuery,true).values)}));
  reset.onclick = () => {
    function resetSettings() {
      lightPanel?.reset();
      for(const f of postFeatures)if(featureSwitches.has(f.id))editPostMode(f,defaultPostModes.get(f.id)??"auto");
      for (const [key, field] of fields) {
        if (overridden(key) === undefined) field.set(field.initial);
      }
      modelField?.set(modelField.initial);
      environmentField?.set(environmentField.initial);
      options.extraSettings?.reset();
      updateReset();
    }
    if (parameterEdits) parameterEdits.batch(resetSettings);
    else resetSettings();
  };
  function refreshVisibility() {
    for(const f of postFeatures){
      const toggle=featureSwitches.get(f.id);if(!toggle)continue;
      const owned=f.keys.some(k=>overridden(k)!==undefined);
      toggle.hidden=owned;toggle.disabled=owned;
      toggle.checked=featureActive(f);
      toggle.closest("details")!.setAttribute("data-post-inactive",String(!toggle.checked));
      for(const key of f.keys){const field=fields.get(key);if(field){field.row.classList.add("studio-feature-row");field.row.dataset.postInactive=String(!toggle.checked);}}
    }
    for (const [key, dependency] of Object.entries(dependencies)) {
      const field = fields.get(key as Key);
      if (!field) continue;
      const inactive = !effective(dependency.source,fields.get(dependency.source)?.read()??0);
      // Inactive features remain discoverable; their parent switch explains how to enable them.
      field.row.hidden = overridden(key as Key) !== undefined;
      field.row.dataset.inactive = String(inactive);
      for (const input of field.row.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select"))
        input.disabled = inactive;
      const hint = field.row.querySelector<HTMLElement>(".studio-field-hint");
      if (hint) hint.hidden = !inactive;
    }
    for (const { module, keys: memberKeys, environment } of modules) {
      const count = memberKeys.filter(key => fields.has(key) && !fields.get(key)!.row.hidden).length + Number(environment);
      module.setCount(count);
      module.element.hidden = count === 0;
    }
  }
  function refreshOverrides() {
    for (const sync of syncOverrides) sync();
    refreshVisibility();
    updateReset();
  }
  updatePanel.set(targetCanvas, refreshOverrides);
  refreshOverrides();
  if (options.extraSettings) parameterEdits?.subscribe(updateReset);
  body.append(reset);
  host.append(panel);
  if (keys.some(key => url.searchParams.has(prefix + key)) || [...url.searchParams.keys()].some(key=>key===studioLightsKey||key.startsWith(postPrefix)) || modelBinding && url.searchParams.has(previewModelQueryKey) || environmentBinding && url.searchParams.has(environmentQueryKey)) fire();
}

export function studioPromptSuffix(lang: Locale) {
  const changed: string[] = [];
  const preset = document.querySelector<HTMLSelectElement>("[data-surface-preset]");
  if (preset?.selectedOptions[0] && !preset.parentElement?.hidden) changed.push(translate("Surface preset", "材质预设", lang) + " " + preset.selectedOptions[0].textContent);
  const selectedModel = document.querySelector<HTMLSelectElement>("select[data-preview-model]")?.value;
  const model = [...previewModelOptions, localPreviewModelOption].find(option => option.id === selectedModel);
  if (model) changed.push(translate("Model", "模型", lang) + " " + localized(model, lang));
  const activeEnvironment = document.querySelector<HTMLElement>(".studio-environment-picker")?.dataset.environmentActive;
  const environment = previewEnvironmentPresets.find(preset => preset.id === activeEnvironment);
  if (environment && environment.id !== defaultPreviewEnvironment)
    changed.push(translate("Environment", "环境反射", lang) + " " + localized(environment, lang));
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-studio-key]")) {
    if (field.disabled || field.closest(".studio-adjustment[hidden]") || Number(field.value) === Number(field.dataset.initial)) continue;
    const spec: Spec = controls[field.dataset.studioKey as Key];
    const choice = spec.choices?.[Number(field.value)];
    const label = choice ? localized(choice, lang) : field.value + (spec.unit ? " " + spec.unit : "");
    changed.push(localized(spec, lang) + " " + label);
  }
  const query=new URL(location.href).searchParams;
  for(const f of postFeatures){const mode=query.get(postPrefix+f.id);if(mode==="0"||mode==="1")changed.push(localized(f,lang)+": "+translate(mode==="1"?"Enabled":"Disabled",mode==="1"?"开启":"关闭",lang));}
  const lights=query.get(studioLightsKey);
  if(lights)changed.push(translate("Studio lights (local coordinates; complete JSON configuration)", "场景灯光（摄影棚局部坐标，完整 JSON 配置）",lang)+": "+lights);
  if (!changed.length) return "";
  return lang === "zh" ? "\n\n预览场景设置：" + changed.join("，") + "。" : "\n\n" + translate("Preview scene settings", "预览场景设置", lang) + ": " + changed.join(", ") + ".";
}
