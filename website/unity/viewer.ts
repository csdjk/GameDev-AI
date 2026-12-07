import * as T from "three";
import { createStudio, configureStudioOrbit } from "../catalog/studio";
import { uvProgramSubject, isUvProgram } from "./uv-program";
import { programSubject, needsScene } from "./program-stage";
import { shaderToyDisplay, shaderToyProgram } from "./shader-toy";
import { imageProgram, addImageSubjects } from "./program-image";
import { prepareSubjects, studyFrame } from "./study-stage";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadUnityScene } from "../unity-assets/loader";
import type { UnityMaterial, UnitySceneManifest } from "../unity-assets/types";
import {
  createUnityShaderMaterial,
  lookupUnityShader,
  installUnityPasses,
} from "./shaders";
import { installCameraEffects } from "./camera-effects";
import { installMotion } from "./motion";
import { installCanvas } from "./canvas";
import { installGeometryLesson } from "./geometry-lessons";
import { installScreen } from "./behaviors/screen";
import { installEditor } from "./editors";
import { installUnityBehavior } from "./behaviors";
import type { Item, Program, Study } from "./index-types";

export interface Edit {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  set(value: number): void;
}
export interface View {
  reset(): void;
  pause(value: boolean): void;
  dispose(): void;
  outputs?: string[];
  setOutput?(name: string | null): void;
  reference?: UnitySceneManifest["reference"];
  notes: string[];
  behaviors: string[];
  parameters: Map<string, Edit[]>;
  manifest?: UnitySceneManifest;
}
function editFields(
  program: Program | undefined,
  material: T.Material,
  d?: UnityMaterial,
): Edit[] {
  if (!(material instanceof T.ShaderMaterial) || !program) return [];
  if (material.userData.studioBrush) return material.userData.studioBrush;
  if (material.userData.previewPass) return [{
    label:"Forward / LitTest1", value:0, min:0, max:1, step:1,
    set(next) { material.userData.previewPass(next); this.value=next; }
  }];
  return program.properties.flatMap((p) => {
    const uniform = material.uniforms[p.key];
    if (material.userData.stencilLesson && p.key==="_MaskID" && uniform) return [{
      label:"_MaskID", value:1,min:0,max:3,step:1,
      set(next:number){ uniform.value=material.stencilRef=next;this.value=next; }
    }];
    const modes: Record<string, number> = { _TYPE:3, _ColorSpace:2, _SWITCH:1, _SrcBlend:10, _DstBlend:10, _CullMode:2,
      _ZTestMode:8, _ZWriteMode:1, _StencilComp:8, _Stencil:255, _StencilReadMask:255, _StencilWriteMask:255 };
    const mode = material.userData.studioProperty ? modes[p.key] : undefined;
    if (material.userData.studioProperty && mode === undefined && !/^FastVolumeLight$/.test(program.name)) return [];
    if (mode !== undefined && uniform) return [{
      label: p.key === "_ColorSpace" ? "_ColorSpace · 0 / Gamma / Linear" : p.key,
      min:0, max:mode, step:1, value:Number(uniform.value),
      set(next:number) { uniform.value=next; material.userData.studioProperty(p.key,next); this.value=next; }
    }];
    if (uniform && /^(Color|Vector)$/i.test(p.type)) {
      const value = uniform.value;
      const parts =
        Array.isArray(value) || ArrayBuffer.isView(value)
          ? Array.from(value as ArrayLike<number>)
          : value?.toArray?.();
      if (!parts || parts.length < 2 || parts.length > 4) return [];
      return (parts as number[]).map((v, axis) => {
        const isColor = p.type.toLowerCase() === "color",
          component = (isColor ? "rgba" : "xyzw")[axis];
        const min = isColor ? Math.min(0, v) : Math.min(-1, -2 * Math.abs(v));
        const max = Math.max(1, Math.abs(v) * (isColor ? 1 : 2));
        return {
          label: p.key + "." + component,
          min,
          max,
          step: (max - min) / 200,
          value: v,
          set(next: number) {
            const current = uniform.value;
            if (Array.isArray(current) || current instanceof Float32Array)
              current[axis] = next;
            else if (current?.setComponent) current.setComponent(axis, next);
            else if (current?.isColor) current[component] = next;
            this.value = next;
          },
        };
      });
    }
    if (
      !uniform ||
      typeof uniform.value !== "number" ||
      !/^(?:Range|Float|Int)/i.test(p.type)
    )
      return [];
    const limits = p.type.match(/Range\(\s*([-+.\d]+)\s*,\s*([-+.\d]+)\s*\)/i);
    const value =
      d?.floats.find((f) => f.name === p.key)?.value ?? uniform.value;
    const min = limits ? Number(limits[1]) : Math.min(0, -2 * Math.abs(value));
    const max = limits ? Number(limits[2]) : Math.max(1, 2 * Math.abs(value));
    if (!Number.isFinite(min + max + value) || max <= min) return [];
    return [
      {
        label: p.key + (p.label && p.label !== p.key ? " · " + p.label : ""),
        min,
        max,
        step: p.type === "Int" ? 1 : (max - min) / 200,
        value,
        set(next: number) {
          uniform.value = next;
          this.value = next;
        },
      },
    ];
  });
}
export type SceneResources = Awaited<ReturnType<typeof loadUnityScene>>;
export async function startView(
  host: HTMLElement,
  item: Item,
  study: Study | undefined,
  programs: Map<string, Program>,
  baseUrl: string,
): Promise<View> {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    stencil: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const localDisposals: (() => void)[] = [];
  let data: SceneResources | undefined,
    animation = 0,
    observer: ResizeObserver | undefined;
  let controls: OrbitControls | undefined;
  const notes: string[] = [],
    parameters = new Map<string, Edit[]>();
  const dispose = () => {
    cancelAnimationFrame(animation);
    observer?.disconnect();
    controls?.dispose();
    for (const fn of localDisposals.splice(0)) fn();
    data?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  try {
    let scene: T.Scene, manifest: UnitySceneManifest | undefined;
    const byPath = new Map([...programs.values()].map((p) => [p.path, p]));
    const toyProgram = shaderToyProgram(item, programs);
    // Even in standalone mode the solar disk needs its two authored texture inputs.
    const assetScene = study?.id ?? toyProgram?.scenes[0];
    if (assetScene) {
      data = await loadUnityScene(assetScene, {
        baseUrl,
        materialFactory: async (d, textures) => {
          const material = await createUnityShaderMaterial(d, textures);
          if (!material && d.shaderPath.startsWith("Assets/"))
            notes.push(
              d.shader +
                " · " +
                (lookupUnityShader(d.shaderPath)?.passes.find((p) => p.reason)
                  ?.reason ?? "standard material fallback"),
            );
          if (material) {
            const edits = editFields(byPath.get(d.shaderPath), material, d);
            if (edits.length)
              parameters.set(d.name + " · " + d.id.slice(0, 6), edits);
          }
          return material;
        },
      });
      scene = data.scene;
      manifest = data.manifest;
      notes.push(...manifest.issues, ...data.warnings);
      for (const f of manifest.withheld ?? []) notes.push(f.source + " · " + f.reason);
    } else scene = new T.Scene();

    const explicit = new URL(location.href).searchParams.get("scene");
    const isolated = !!toyProgram || (item.kind === "shader" && (!data || (!explicit && !needsScene(item))));
    const contextData = isolated ? undefined : data;
    const sample = !toyProgram && isolated && item.kind === "shader"
      ? isUvProgram(item.name) ? await uvProgramSubject(renderer,item) : await programSubject(item,data)
      : null;
    const toy = toyProgram && await shaderToyDisplay(toyProgram, data);
    if (toy && toyProgram) {
      scene = new T.Scene();
      scene.add(toy.subject);
      parameters.clear();
      const group = toy.source ? toy.source.name + " · " + toy.source.id.slice(0, 6) : toyProgram.name;
      parameters.set(group, editFields(toyProgram, toy.material, toy.source));
      localDisposals.push(() => toy.dispose());
    } else if (sample) {
      scene = new T.Scene();
      if (sample.image) localDisposals.push(addImageSubjects(scene));
      else scene.add(sample.subject);
      parameters.clear();
      parameters.set(item.name, editFields(item as Program, sample.material, sample.source));
      localDisposals.push(() => sample.dispose());
      if (sample.generatedMaps) notes.push("Procedural studio textures supply missing inputs for this program.");
    } else if (data) localDisposals.push(prepareSubjects(data, item, notes));
    else if (item.kind === "shader") notes.push(lookupUnityShader(item.path)?.passes.find((p) => p.reason)?.reason ?? "No standalone WebGL material");
    if (item.kind === "scene" && item.name === "DrawCall" && !manifest?.nodes.length) {
      // The upstream study is an empty scene. Show the actual batching operation on equivalent geometry.
      const geometry = new T.IcosahedronGeometry(.13, 1);
      const material = new T.MeshStandardMaterial({ color:0x78bdb5, roughness:.41, metalness:.24 });
      const count = 42, single = new T.Group(), batched = new T.InstancedMesh(geometry, material, count);
      for (let i=0; i<count; i++) {
        const mesh = new T.Mesh(geometry,material);
        mesh.position.set((i%7-3)*.32,.14+.06*Math.sin(i*.9),(Math.floor(i/7)-2.5)*.32);
        mesh.updateMatrix(); single.add(mesh); batched.setMatrixAt(i, mesh.matrix);
      }
      single.visible=false; scene.add(single, batched);
      const zh = document.documentElement.lang.startsWith("zh");
      parameters.set(zh ? "提交批次" : "Draw submission", [{
        label: zh ? "实例化（关：42 次提交；开：1 次提交）" : "Instancing (off: 42 draws, on: 1 draw)",
        value:1,min:0,max:1,step:1,set(v) { this.value=v; batched.visible=v>=.5; single.visible=!batched.visible; },
      }]);
      notes.push("The original scene is empty. This interactive draw-call study submits the same 42 objects separately or in one instanced draw.");
      localDisposals.push(()=>{batched.dispose(); material.dispose(); geometry.dispose();});
    }
    const sceneManifest = contextData?.manifest;
    const passes = await installUnityPasses(scene, sample?.maps ?? contextData?.textures ?? new Map());
    localDisposals.push(() => passes.dispose());
    const first = studyFrame(scene, item, contextData?.camera);
    const camera = first.camera;
    const orbit = new OrbitControls(camera, renderer.domElement);
    controls = orbit;
    orbit.target.copy(first.target);
    orbit.update();
    host.append(renderer.domElement);
    const ctx = {
      id: contextData ? study!.id : item.id,
      sourcePath: contextData ? study!.path : item.path,
      scene,
      camera,
      renderer,
      manifest: sceneManifest,
      element: renderer.domElement,
      materials: contextData?.materials,
      textures: contextData?.textures,
      nodes: contextData?.nodes,
      geometries: contextData?.geometries,
    };
    const editor = contextData && installEditor(contextData, renderer, camera, orbit, host);
    if (editor) localDisposals.push(() => editor.dispose());
    const effects = contextData && installCameraEffects(contextData, renderer, camera);
    if (effects) localDisposals.push(() => effects.dispose());
    const motion = contextData && installMotion(contextData, host);
    if (motion) localDisposals.push(() => motion.dispose());
    const overlay = contextData && installCanvas(contextData, renderer);
    if (overlay) localDisposals.push(() => overlay.dispose());
    const cover = sceneManifest?.nodes
      .flatMap((n) => n.behaviours)
      .find((b) => b.enabled && b.type === "CoverDissolve");
    const behavior =
      (cover
        ? installScreen(ctx, "Mask", {
            script: cover.source,
            node: "",
            enabled: true,
            values: Object.fromEntries(
              cover.properties.map((p) => [p.name, p.value]),
            ),
          })
        : null) ?? installUnityBehavior(ctx);
    const geometryLesson = contextData && installGeometryLesson(contextData, host, camera);
    if (geometryLesson) localDisposals.push(() => geometryLesson.dispose());
    if (behavior) localDisposals.unshift(() => behavior.dispose());
    // Some simulations create their geometry at start-up. Fit only after those systems are mounted.
    behavior?.update?.(0, 0);
    const framing = studyFrame(scene, item, contextData?.camera);
    camera.copy(framing.camera);
    if (sample && /^FastVolumeLight(?:-(ObjectSpace|WorldSpace))?$/.test(item.name)) {
      camera.userData.unity = {camera:{depthTextureMode:"Depth"}};
    }
    if (sample && "mountBrush" in sample && sample.mountBrush) localDisposals.push(sample.mountBrush(renderer,camera));
    configureStudioOrbit(orbit, Math.max(.003, framing.distance * .08), framing.distance * 12);
    orbit.target.copy(framing.target);
    orbit.update();
    orbit.saveState();
    const studio = createStudio(renderer, scene, camera, study?.name ?? item.name);
    studio.attachSubject(framing.objects, framing.bounds);
    localDisposals.unshift(() => studio.dispose());
    if (sample?.image && item.kind === "shader") {
      const pass = await imageProgram(renderer, camera, scene, item, sample.material, sample.maps);
      studio.setPostEffect(pass.render);
      localDisposals.push(() => pass.dispose());
    }
    host.dataset.program = item.kind === "shader" ? ((sample || toy) ? item.id : "context") : item.id;
    host.dataset.studio = "gallery";
    host.dataset.subjects = String(framing.objects.length);
    let redraw = true;
    const requestDraw = () => {
      redraw = true;
    };
    const events = [
      "input",
      "change",
      "click",
      "pointerdown",
      "pointermove",
      "pointerup",
      "wheel",
    ];
    for (const event of events)
      document.addEventListener(event, requestDraw, {
        capture: true,
        passive: true,
      });
    orbit.addEventListener("change", requestDraw);
    localDisposals.push(() => {
      for (const event of events)
        document.removeEventListener(event, requestDraw, true);
      orbit.removeEventListener("change", requestDraw);
    });
    function resize() {
      requestDraw();
      const width = host.clientWidth,
        height = host.clientHeight;
      if (width < 1 || height < 1) return;
      renderer.setSize(width, height, false);
      if (camera instanceof T.PerspectiveCamera) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      studio.resize(width, height);
      behavior?.resize?.(width, height);
      overlay?.resize(width, height);
      effects?.resize(width, height);
    }
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(host);
    const frozen = new URL(location.href).searchParams.get("t");
    let time = frozen === null ? 0 : Math.max(0, Number(frozen) || 0),
      last = performance.now(),
      paused = frozen !== null,
      started = false;
    orbit.addEventListener("start", () => {
      started = true;
    });
    if (paused && time > 0 && time <= 2) {
      for (let t = 0; t < time;) {
        const dt = Math.min(1 / 30, time - t);
        t += dt;
        scene.userData.unityTime = t;
        behavior?.update?.(t, dt);
        motion?.update(t, dt);
      }
    }
    let initial = true;
    const frame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!paused) time += dt;
      scene.userData.unityTime = time;
      if (started) orbit.update();
      if (paused && !initial && !redraw) {
        animation = requestAnimationFrame(frame);
        return;
      }
      redraw = false;
      if (!paused || initial) behavior?.update?.(time, paused ? 0 : dt);
      if (!paused || initial) motion?.update(time, paused ? 0 : dt);
      effects?.update();
      initial = false;
      contextData?.update(time, renderer);
      passes.update(camera, renderer);
      toy?.update(camera, renderer, time);
      if (effects?.render) effects.render();
      else if (behavior?.render) behavior.render();
      else studio.render();
      overlay?.render(time);
      animation = requestAnimationFrame(frame);
    };
    frame(performance.now());
    return {
      reset() {
        requestDraw();
        orbit.reset();
        started = false;
        orbit.update();
        camera.updateMatrixWorld();
      },
      pause(v) {
        paused = v;
        requestDraw();
      },
      dispose,
      manifest,
      outputs: behavior?.outputs,
      setOutput: behavior?.setOutput,
      behaviors: [
        ...(behavior?.implemented ?? []),
        ...(geometryLesson ? [geometryLesson.name] : []),
        ...(effects?.implemented ?? []),
        ...(motion?.implemented ?? []),
        ...(overlay ? ["UnityEngine.UI.Image"] : []),
        ...(editor ? [editor.name] : []),
      ],
      reference: manifest?.reference,
      notes: [...new Set(notes)],
      parameters,
    };
  } catch (err) {
    dispose();
    throw err;
  }
}
