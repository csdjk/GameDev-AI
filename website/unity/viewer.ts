import * as T from "three";
import { createStudio, configureStudioOrbit } from "../catalog/studio";
import { uvProgramSubject, isUvProgram } from "./uv-program";
import { programSubject, needsScene } from "./program-stage";
import { bindDrawnInputs, type Edit, type MaterialInputs } from "./material-inputs";
export type { Edit } from "./material-inputs";
import { shaderToyDisplay, shaderToyProgram } from "./shader-toy";
import { imageProgram, addImageSubjects } from "./program-image";
import { prepareSubjects, studyFrame } from "./study-stage";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadUnityScene } from "../unity-assets/loader";
import type { UnitySceneManifest } from "../unity-assets/types";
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

export interface View {
  playable: boolean;
  manualEdit(field: Edit): boolean;
  onOrbitPause(listener: () => void): void;
  onParameterChange(listener: (field: Edit) => void): void;
  reset(): void;
  pause(value: boolean): void;
  dispose(): void;
  outputs?: string[];
  setOutput?(name: string | null): void;
  reference?: UnitySceneManifest["reference"];
  notes: string[];
  behaviors: string[];
  parameters: Map<string, Edit[]>;
  activeMaterials?: Set<string>;
  manifest?: UnitySceneManifest;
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
    parameters = new Map<string, Edit[]>(),
    boundMaterials: MaterialInputs[] = [];
  let standalone: MaterialInputs | undefined;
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
          if (material) boundMaterials.push({
            name: d.name + " · " + d.id.slice(0, 6), program: byPath.get(d.shaderPath), material,
          });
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
      const group = toy.source ? toy.source.name + " · " + toy.source.id.slice(0, 6) : toyProgram.name;
      standalone = {name:group, program:toyProgram, material:toy.material};
      localDisposals.push(() => toy.dispose());
    } else if (sample) {
      scene = new T.Scene();
      if (sample.image) localDisposals.push(addImageSubjects(scene));
      else scene.add(sample.subject);
      standalone = {name:item.name, program:item as Program, material:sample.material};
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
    const aspect = host.clientWidth && host.clientHeight ? host.clientWidth / host.clientHeight : 16 / 9;
    const first = studyFrame(scene, item, contextData?.camera, aspect);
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
    const framing = studyFrame(scene, item, contextData?.camera, aspect);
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
    const overrides = new Map<Edit, number>();
    const active = new Set<T.Material>();
    const draw = renderer.renderBufferDirect;
    // Include off-screen command buffers and auxiliary passes in the first-render inventory.
    renderer.renderBufferDirect = function (...args) {
      active.add(args[3]);
      return draw.apply(this, args);
    };
    let driver: Edit | undefined;
    let phase = 0, phaseTime = 0;
    let manualThreshold = false;
    let notify: ((field: Edit) => void) | undefined;
    let turntable = false;
    let orbitPaused: (() => void) | undefined;
    const stopTurntable = () => {
      if (!turntable || paused) return;
      paused = true;
      orbitPaused?.();
    };
    orbit.addEventListener("start", stopTurntable);
    localDisposals.push(() => orbit.removeEventListener("start", stopTurntable));
    const axis = new T.Vector3(0, 1, 0);
    let initial = true;
    const frame = (now: number) => {
      const dt = initial ? 0 : Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!paused) time += dt;
      scene.userData.unityTime = time;
      if (!paused && turntable && dt) {
        camera.position.sub(orbit.target).applyAxisAngle(axis, dt * 0.16).add(orbit.target);
        orbit.update();
      } else if (started) orbit.update();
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
      if (driver && !paused) {
        const x = (phase + (time - phaseTime) * .40) % 2;
        const fraction = 1 - Math.abs(1 - x);
        const next = Math.round((driver.min + fraction * (driver.max - driver.min)) / driver.step) * driver.step;
        if (next !== driver.value) { driver.set(next); notify?.(driver); }
      }
      for (const [field, value] of overrides)
        if (Math.abs((field.read?.() ?? value) - value) > 1e-6) field.set(value);
      passes.update(camera, renderer);
      toy?.update(camera, renderer, time);
      if (effects?.render) effects.render();
      else if (behavior?.render) behavior.render();
      else studio.render();
      overlay?.render(time);
      for (const fields of parameters.values()) {
        for (const field of fields) {
          const live = field.read?.();
          if (live !== undefined && Number.isFinite(live) && Math.abs(live - field.value) > 1e-6) {
            field.value = live;
            notify?.(field);
          }
        }
      }
      animation = requestAnimationFrame(frame);
    };
    try {
      frame(performance.now());
    } finally {
      renderer.renderBufferDirect = draw;
    }
    const { activeMaterials, shaderTime } = bindDrawnInputs(
      renderer, active, byPath, boundMaterials, standalone, parameters,
    );
    if (!cover && /diss?olv|disolv|burn/i.test(item.name)) {
      for (const fields of parameters.values()) {
        driver = fields.find((field) => /^_(Threshold|BurnAmount|DissolveThreshold|DissolveAmount)(?: · |$)/i.test(field.label));
        if (!driver) continue;
        fields.splice(fields.indexOf(driver), 1);
        fields.unshift(driver);
        phase = T.MathUtils.clamp((driver.value - driver.min) / (driver.max - driver.min), 0, 1);
        break;
      }
    }
    const sourceMotion = contextData && (contextData.animatedControllers > 0 ||
      contextData.manifest.nodes.some((node) => node.active && node.particles?.stream && node.particles.settings.playOnAwake));
    const timeBased = !!(driver || motion || sourceMotion || shaderTime || behavior?.update);
    const size = framing.bounds.getSize(new T.Vector3());
    turntable = !timeBased && !editor && !sample?.image && !toy &&
      !effects?.implemented.length && !geometryLesson && !overlay && framing.objects.length > 0 &&
      Math.min(size.x, size.y, size.z) > .06 * Math.max(size.x, size.y, size.z) &&
      /^(OtherShader|PBR|Character|Anisotropy|FilmInterference|Lighting|Matcap|LearnShader|Reflections|Shader|SubsurfaceScattering|ToonShading|ParallaxMapping|OutLine)$/i.test(item.group);
    const playable = timeBased || turntable;
    const sampleId = (sample || toy || undefined)?.source?.id;
    if (!playable) paused = true;
    return {
      playable,
      activeMaterials: contextData ? activeMaterials : new Set(sampleId ? [sampleId] : []),
      onOrbitPause(listener) { orbitPaused = listener; },
      onParameterChange(listener) { notify = listener; },
      manualEdit(field) {
        requestDraw();
        if (field.read) overrides.set(field, field.value);
        if (field !== driver && !turntable) return false;
        if (field === driver) manualThreshold = true;
        paused = true;
        return true;
      },
      reset() {
        requestDraw();
        orbit.reset();
        started = false;
        orbit.update();
        camera.updateMatrixWorld();
      },
      pause(v) {
        if (!v && driver && manualThreshold) {
          // Resume from the edited threshold instead of snapping back to the old clock.
          phase = (driver.value - driver.min) / (driver.max - driver.min);
          phaseTime = time;
          overrides.delete(driver);
          manualThreshold = false;
        }
        paused = v;
        last = performance.now();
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
