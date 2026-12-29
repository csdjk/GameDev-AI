import * as T from "three";
import { observeQuinnStyle } from "../../skills/instanced-grass/src/quinn-style";
import type { EffectLifecycle } from "../rendering/effect";
import { releaseAll } from "../rendering/resources";
import { presentationKind } from "../rendering/layout";
import { studyUniforms } from "./study-uniforms";
import { lodStudy, cornellStudy } from "./scene-studies";
import { slider } from "./behaviors/types";
import { mountImageComparison } from "../ui/image-comparison";
import { acquirePreviewRuntime, releaseIdlePreviewRuntime } from "../ui/preview-runtime";
export { releaseIdlePreviewRuntime };
import { createStudio, configureStudioOrbit, focusStudioOrbit } from "../catalog/studio";
import { preparePostReferenceImage, createPostReferenceImage } from "../catalog/post-reference-image";
import { usesUnityImageReference } from "./reference-input";
import { createMaterialPreview, usesAnimatedGeometryCharacter } from "./geometry-character";
import { registerPreviewModelControl } from "../catalog/studio-panel";
import type { PreviewModelController } from "../catalog/preview-model";
import { createSurfacePresets, type SurfacePresetController } from "../catalog/surface-presets";
import { createGlazePresets } from "./thin-film-preview";
import { bloomStandardId, bloomMobileId } from "../catalog/bloom";
import { cardThumbnailURL } from "../catalog/card-media";
import { uvProgramSubject, isUvProgram } from "./uv-program";
import { filmSampleManifest, programSubject, needsScene } from "./program-stage";
import { tonalRanges } from "../catalog/tonal-ranges";
import { fieldControls } from "../../skills/instanced-grass/src/field-controls";
import { bindDrawnInputs, type Edit, type MaterialInputs } from "./material-inputs";
export type { Edit } from "./material-inputs";
export { unityTexturePreviews } from "./material-textures";
import { drawnTextureGroups, type UnityTextureBinding } from "./material-textures";
import { shaderToyDisplay, shaderToyProgram } from "./shader-toy";
import { imageProgram, addImageSubjects, outlinePreview } from "./program-image";
import { framePencilSketch, preparePostSubjects } from "./post-subjects";
import { journalTurn } from "./journal-turn";
import { addScanCity } from "./scan-city";
import { prepareSubjects, studyFrame, studySubjectCenter, animatedStudyDistance } from "./study-stage";
import { createWaterShowcase } from "./pool-showcase";
import { withPoolFoamTextures } from "./pool-inputs";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mountOrbitFly } from "../ui/fly-camera";
import { mountModelRotation } from "../ui/model-rotation";
import { loadUnityScene } from "../unity-assets/loader";
import { prepareByteEnvironments } from "./byte-environment";
import type { UnitySceneManifest } from "../unity-assets/types";
import {
  createUnityShaderMaterial,
  lookupUnityShader,
  prepareShaderBundles,
  installUnityPasses,
} from "./shaders";
import { installCameraEffects } from "./camera-effects";
import { installMotion } from "./motion";
import { prepareEffectSample } from "./effect-samples";
import { installCanvas } from "./canvas";
import { installGeometryLesson } from "./geometry-lessons";
import { installScreen } from "./behaviors/screen";
import type { ParameterHistory } from "../ui/parameter-history-core";
import { installEditor } from "./editors";
import { installUnityBehavior, type UnityBehavior } from "./behaviors";
import type { Item, Program, Study } from "./index-types";

// The HDR studio replaces the archive sky before the first draw. Keep
// authored cubemaps, material inputs, and baked reflection probes intact.
function studioManifest(archive: UnitySceneManifest, replacesSky: boolean) {
  archive = withPoolFoamTextures(archive);
  prepareShaderBundles(archive.materials);
  const sky = archive.environment.skyTexture;
  if (!replacesSky || !sky?.startsWith("generated_") ||
      sky === archive.environment.reflection ||
      archive.materials.some(m => m.textures.some(t => t.id === sky)) ||
      archive.nodes.some(n => n.reflectionProbe?.texture === sky)) return archive;
  return { ...archive, textures: archive.textures.filter(t => t.id !== sky) };
}

export interface View {
  isContextLost(): boolean;
  playable: boolean;
  referenceImage?: boolean;
  modelCreditURL?: string;
  previewModel?: PreviewModelController;
  modelRotation?: Pick<ReturnType<typeof mountModelRotation>, "snapshot" | "restore">;
  interactionState?: { snapshot():string; restore(value:string):void };
  surfacePresets?: SurfacePresetController;
  interactionHint?: { en: string; zh: string };
  walkerNavigation?: boolean;
  manualEdit(field: Edit): boolean;
  clearEdit(field: Edit): void;
  onOrbitPause(listener: () => void): void;
  onParameterChange(listener: (field: Edit) => void, commit: (field: Edit, before: number) => void): void;
  cameraState(): string;
  restoreCamera(value: string | null): void;
  finishInitialFrame(): Promise<void>;
  pausedTime(): number | null;
  /** Interactive page turns can arrive at different angles at the same time. */
  pausedPose?: Edit;
  pageSpread?: Edit;
  writeComparison?: (query: URLSearchParams) => void;
  flatOutput(): boolean;
  focusSubject(): void;
  dropCloth?(): void;
  reset(): void;
  pause(value: boolean): void;
  dispose(): void;
  outputs?: string[];
  setOutput?(name: string | null): void;
  notes: string[];
  behaviors: string[];
  parameters: Map<string, Edit[]>;
  textureGroups: Map<string, UnityTextureBinding[]>;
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
  parameterEdits?: ParameterHistory,
): Promise<View> {
  const runtime = acquirePreviewRuntime({
    reuse: true,
    alpha: false,
    powerPreference: "high-performance",
    stencil: true,
  });
  const renderer = runtime.renderer;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const localDisposals: (() => void)[] = [];
  let data: SceneResources | undefined;
  let controls: OrbitControls | undefined;
  const notes: string[] = [],
    parameters = new Map<string, Edit[]>(),
    boundMaterials: MaterialInputs[] = [];
  let standalone: MaterialInputs | undefined;
  let disposed = false;
  const dispose = (reusable = true) => {
    if (disposed) return;
    disposed = true;
    runtime.stop();
    const clean = releaseAll([
      () => controls?.dispose(), ...localDisposals.splice(0), () => data?.dispose(),
    ]);
    runtime.dispose(reusable && clean);
  };
  try {
    let scene: T.Scene, manifest: UnitySceneManifest | undefined;
    const byPath = new Map([...programs.values()].map((p) => [p.path, p]));
    const toyProgram = shaderToyProgram(item, programs);
    // Even in standalone mode the solar disk needs its two authored texture inputs.
    const filmSample = item.kind === "shader" && item.group === "FilmInterference" ? item : undefined;
    const scanCity = item.name === "DepthScan";
    const assetScene = scanCity ? undefined : filmSample?.scenes[0] ?? study?.id ?? toyProgram?.scenes[0];
    const referenceImage = usesUnityImageReference(item);
    const glassDemo = item.kind === "scene" && item.name === "_BlurryRefraction"
      ? await import("./glass-subject") : undefined;
    const motionDemo = item.kind === "scene" && item.name === "MotionBlur"
      ? await import("./motion-drone") : undefined;
    if (assetScene) {
      data = await loadUnityScene(assetScene, {
        baseUrl,
        studioLights: true,
        replayOneShots: true,
        selectManifest: archive => filmSample ? filmSampleManifest(archive, filmSample) :
          studioManifest(glassDemo?.glassManifest(archive) ?? motionDemo?.motionManifest(archive) ?? archive,
            !referenceImage && !usesAnimatedGeometryCharacter(item) && renderer.extensions.has("EXT_color_buffer_float")),
        materialFactory: filmSample ? undefined : async (d, textures) => {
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

    const isolated = !!toyProgram || !!filmSample || (item.kind === "shader" && (!data || !needsScene(item, data)));
    const contextData = isolated ? undefined : data;
    const sample = !toyProgram && isolated && item.kind === "shader"
      ? isUvProgram(item.name) ? await uvProgramSubject(renderer,item) : await programSubject(item,data)
      : null;
    const toy = toyProgram && await shaderToyDisplay(toyProgram, data);
    if (item.name==="ScreenCapture" && contextData) {
      const sheet=boundMaterials.find(m=>m.program?.name==="screenCaptrue")?.material;
      if (sheet instanceof T.ShaderMaterial)
        parameters.set("ScreenCapture",studyUniforms(sheet,item.name));
    }
    if (toy && toyProgram) {
      if (toy.controls.length) parameters.set(toyProgram.name,toy.controls);
      scene = new T.Scene();
      scene.add(toy.subject);
      const group = toy.source ? toy.source.name + " · " + toy.source.id.slice(0, 6) : toyProgram.name;
      standalone = {name:group, program:toyProgram, material:toy.material};
      localDisposals.push(() => toy.dispose());
    } else if (sample) {
      scene = new T.Scene();
      if (sample.image) {
        if (!referenceImage && !scanCity) localDisposals.push(addImageSubjects(scene, item.name));
      } else scene.add(sample.subject);
      standalone = {name:item.name, program:item as Program, material:sample.material};
      localDisposals.push(() => sample.dispose());
      if (sample.generatedMaps) notes.push("Procedural studio textures supply missing inputs for this program.");
    } else if (data && !usesAnimatedGeometryCharacter(item)) localDisposals.push(await prepareSubjects(data, item, notes));
    else if (!data && item.kind === "shader") notes.push(lookupUnityShader(item.path)?.passes.find((p) => p.reason)?.reason ?? "No standalone WebGL material");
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
    if (scanCity) localDisposals.push(addScanCity(scene));
    const poolShowcase = contextData && createWaterShowcase(contextData);
    if (poolShowcase) {
      localDisposals.push(() => poolShowcase.dispose());
      await poolShowcase.mountCharacter();
    }
    const animatedGeometry = await createMaterialPreview(scene, item,
      sample ? [sample.material] : contextData?.materials.values() ?? []);
    const exhibit = prepareEffectSample(scene,item,contextData,sample?.material);
    if (exhibit) localDisposals.push(exhibit.dispose);
    if (exhibit?.controls) parameters.set(document.documentElement.lang.startsWith("zh") ? "能量分层" : "Energy layers",exhibit.controls);
    const glassSubject = contextData && glassDemo ? await glassDemo.mountGlassSubject(contextData) : undefined;
    if (glassSubject) localDisposals.push(glassSubject.dispose);
    if (motionDemo) localDisposals.push(motionDemo.mountDrone(scene).dispose);
    const postSubjects = await preparePostSubjects(scene, item, contextData?.camera,sample?.material);
    if (postSubjects) localDisposals.push(postSubjects.dispose);
    if (postSubjects && "controls" in postSubjects) {
      const zh=document.documentElement.lang.startsWith("zh");
      const group="lights" in postSubjects ? (zh?"演示灯光":"Light sources") : (zh?"模板":"Stencil");
      parameters.set(group,postSubjects.controls);
    }
    if (animatedGeometry) localDisposals.push(() => animatedGeometry.dispose());
    if (animatedGeometry?.cloud) {
      parameters.set("Point cloud", animatedGeometry.cloud.controls);
      host.toggleAttribute("data-surface-cloud", true);
      localDisposals.push(() => host.removeAttribute("data-surface-cloud"));
    }
    if (contextData && !renderer.extensions.has("EXT_color_buffer_float") &&
        !renderer.extensions.has("EXT_color_buffer_half_float"))
      localDisposals.push(prepareByteEnvironments(renderer, scene));
    const sceneManifest = contextData?.manifest;
    const passes = await installUnityPasses(scene, sample?.maps ?? contextData?.textures ?? new Map());
    animatedGeometry?.prepareFraming();
    // Pass installation replaces the source mesh with an empty geometry.
    // Restore it before a standalone lesson disposes the geometry it owns.
    localDisposals.unshift(() => passes.dispose());
    const aspect = host.clientWidth && host.clientHeight ? host.clientWidth / host.clientHeight : 16 / 9;
    // Fit the submerged shore and log together with the surface. Framing only the flat
    // water mesh would place the studio display floor in front of the original basin.
    const frameItem = study && (poolShowcase || item.name === "CartoonWater" || item.name === "BrushShader") ? study : item;
    const authoredCamera = animatedGeometry ? undefined : postSubjects?.camera ?? contextData?.camera;
    const studyView = (ratio:number,bearing?:T.Vector3)=>{
      const view=studyFrame(scene,frameItem,authoredCamera,ratio,bearing);
      if (item.name==="PencilSketch") framePencilSketch(view);
      return view;
    };
    const first = studyView(aspect);
    const camera = first.camera;
    const orbit = new OrbitControls(camera, renderer.domElement);
    controls = orbit;
    orbit.target.copy(first.target);
    orbit.update();
    host.append(renderer.domElement);
    const imageView = new T.Vector3(0, 0, 1);
    let redraw = true;
    let cameraColor: T.Texture | undefined, cameraDepth: T.Texture | undefined, displayEncoded = false;
    const ctx = {
      imageView,
      galleryPreview: true,
      onCameraCapture(color: T.Texture, depth: T.DepthTexture | null, encoded: boolean) {
        cameraColor = color;
        cameraDepth = depth ?? undefined;
        displayEncoded = encoded;
      },
      invalidateHistory: () => studio.resetHistory(),
      requestDraw: () => { redraw = true; },
      id: contextData ? study!.id : item.id,
      sourcePath: contextData ? study!.path : item.path,
      scene,
      camera,
      orbit,
      renderer,
      manifest: sceneManifest,
      element: renderer.domElement,
      materials: contextData?.materials,
      textures: contextData?.textures,
      nodes: contextData?.nodes,
      geometries: contextData?.geometries,
    };
    if (exhibit?.bind) localDisposals.unshift(exhibit.bind(ctx));
    const editor = contextData && installEditor(contextData, renderer, camera, host, true, item.name === "BrushShader", parameterEdits);
    if (editor) localDisposals.push(() => editor.dispose());
    const effects = contextData && installCameraEffects(contextData, renderer, camera);
    if (effects) localDisposals.push(() => effects.dispose());
    const motion = exhibit?.gestures?.(host, camera) ?? (contextData && installMotion(contextData, host, camera, true));
    if (motion) localDisposals.push(() => motion.dispose());
    if (motion?.controls.length) {
      const zh = document.documentElement.lang.startsWith("zh");
      parameters.set(exhibit?.gestures ? (zh ? "运动" : "Motion") : (zh ? "弹簧动力学" : "Spring dynamics"), motion.controls);
    }
    const overlay = installCanvas(item.group === "Shader2D" ? data : contextData, renderer, { scene, item, sample: sample?.material });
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
    const geometryLesson = contextData && installGeometryLesson(contextData, host, camera, parameterEdits);
    if (geometryLesson) localDisposals.push(() => geometryLesson.dispose());
    if (behavior) {
      localDisposals.unshift(() => behavior.dispose());
      if (behavior.controls?.length) {
        const language = document.documentElement.lang.startsWith("zh") ? "zh" : "en";
        const label = behavior.controlsLabel?.[language] ?? (language === "zh" ? "相机效果" : "Camera effect");
        parameters.set(label, behavior.controls);
      }
    }
    // Some simulations create their geometry at start-up. Fit only after those systems are mounted.
    behavior?.update?.(0, 0);
    function frameSubject(ratio: number, bearing?: T.Vector3) {
      const view = studyView(ratio, bearing);
      if (behavior?.mountWalker) {
        // Orbit about the walker, not the projected center of the snow plane.
        view.camera.position.sub(view.target);
        view.target.set(0, 1.05, 0);
        view.camera.position.add(view.target);
        view.camera.updateMatrixWorld();
      }
      return view;
    }
    let framing = frameSubject(aspect);
    first.camera.copy(framing.camera);
    const waterDepth = item.name === "CartoonWater" || item.name === "StylizedWater" ||
      (!!contextData && boundMaterials.some(({ material }) =>
        material instanceof T.ShaderMaterial && material.uniforms._CameraDepthTexture && material.uniforms._DepthMaxDistance));
    if (waterDepth || (sample && /^FastVolumeLight(?:-(ObjectSpace|WorldSpace))?$/.test(item.name))) {
      // Neither water shader can compute thickness from the neutral texture. Unity's
      // forward renderer also supplies scene depth through its shadow/depth prepass.
      const node = camera.userData.unity;
      camera.userData.unity = { ...node, camera: { ...node?.camera, depthTextureMode: "Depth" } };
    }
    if (sample && "mountBrush" in sample && sample.mountBrush) localDisposals.push(sample.mountBrush(renderer,first.camera));
    const orbitDistance = framing.distance;
    configureStudioOrbit(orbit, Math.max(.003, orbitDistance * .08), orbitDistance * 12);
    orbit.enabled = !referenceImage;
    const openingAngle = new T.Spherical().setFromVector3(camera.position.clone().sub(framing.target)).phi;
    orbit.minPolarAngle = Math.min(orbit.minPolarAngle, openingAngle);
    orbit.maxPolarAngle = Math.max(orbit.maxPolarAngle, openingAngle);
    orbit.target.copy(framing.target);
    orbit.update();
    orbit.saveState();
    const imageCenter = new T.Vector3();
    const imageDistance = camera.position.distanceTo(orbit.target);
    const flatOutput = () => !!(toy || overlay || behavior?.flatOutput?.());
    const leftButton = orbit.mouseButtons.LEFT, oneFinger = orbit.touches.ONE, twoFingers = orbit.touches.TWO;
    function updateImageNavigation() {
      const flat = flatOutput();
      orbit.mouseButtons.LEFT = flat ? T.MOUSE.PAN : leftButton;
      orbit.touches.ONE = flat ? T.TOUCH.PAN : oneFinger;
      orbit.touches.TWO = flat ? T.TOUCH.DOLLY_PAN : twoFingers;
      if (!flat) imageView.set(0, 0, 1);
    }
    updateImageNavigation();
    const authoredRender = toy ? () => toy.render(renderer) : effects?.render ?? behavior?.render;
    if (effects?.render) scene.userData.studioGeometryTarget = effects.geometryTarget;
    renderer.domElement.dataset.studioSourceColor = manifest?.colorSpace === "Linear" ? "linear" : "gamma";
    if (referenceImage) preparePostReferenceImage(scene);
    // The standalone blur and glass shaders share the scene archive but have their own subjects.
    const stageName = isolated && study?.name === "_BlurryRefraction" ? item.name : study?.name ?? item.name;
    const studio = createStudio(renderer, scene, first.camera, stageName,
      !authoredRender && !overlay, !!filmSample, behavior?.studioShadow, item.name);
    studio.setLightOrbit(orbit);
    studio.attachSubject(framing.objects, framing.bounds, glassSubject?.groundY);
    localDisposals.unshift(() => studio.dispose());
    const walker = await behavior?.mountWalker?.(orbit, studio.shadowLight);
    if (referenceImage) {
      const reference = await createPostReferenceImage(renderer, scene);
      localDisposals.push(() => reference.dispose());
    }
    let playback: Pick<UnityBehavior, "playbackField" | "resumePlayback"> | undefined = behavior ?? undefined;
    let imageTime = false;
    let bloomPresets: SurfacePresetController | undefined;
    let interactionHint = behavior?.interactionHint ?? motion?.interactionHint ?? geometryLesson?.interactionHint;
    if (sample && "mountBrush" in sample && sample.mountBrush)
      interactionHint = { zh: "点按或拖动画面中的绘图板涂色", en: "Tap or drag on the drawing surface to paint" };
    if (sample?.image && item.kind === "shader") {
      const pass = await imageProgram(renderer, first.camera, scene, item, sample.material, sample.maps);
      imageTime = pass.timeDependent;
      if (pass.playbackField) playback = pass;
      const cameraGroup = document.documentElement.lang.startsWith("zh") ? "相机效果" : "Camera effect";
      if (pass.controls?.length) parameters.set(cameraGroup, pass.controls);
      interactionHint = pass.interactionHint ?? interactionHint;
      localDisposals.push(() => pass.dispose());
      if (item.id === bloomStandardId) {
        const mobile = programs.get(bloomMobileId);
        if (!mobile) throw Error("Missing mobile Bloom program");
        const alternate = await programSubject(mobile);
        if (!alternate) throw Error("Cannot load mobile Bloom");
        localDisposals.push(() => alternate.dispose());
        const lightweight = await imageProgram(renderer, first.camera, scene, mobile, alternate.material, alternate.maps);
        localDisposals.push(() => lightweight.dispose());
        if (!pass.controls?.length || !lightweight.controls?.length) throw Error("Missing Bloom controls");
        parameters.set("Mobile Bloom", lightweight.controls);
        const modes = [
          { id: "standard", en: "Standard", zh: "标准泛光", group: cameraGroup, thumbnail: cardThumbnailURL("unity:" + item.id) },
          { id: "mobile", en: "Lightweight", zh: "轻量泛光", group: "Mobile Bloom", thumbnail: cardThumbnailURL("unity:" + mobile.id) },
        ];
        let active = pass;
        bloomPresets = createSurfacePresets(modes, index => {
          active = index === 1 ? lightweight : pass;
          studio.resetHistory();
          requestDraw();
        }, false);
        studio.setPostEffect((...args) => active.render(...args));
      } else studio.setPostEffect(pass.render);
    }
    host.dataset.program = item.kind === "shader" ? ((sample || toy) ? item.id : "context") : item.id;
    host.dataset.studio = "gallery";
    host.dataset.subjects = String(referenceImage ? 0 : framing.objects.length);
    renderer.domElement.addEventListener("webglcontextrestored", () => {
      studio.resetHistory();
      redraw = true;
    }, { signal: runtime.signal });
    const requestDraw = (event?: {type: string}) => {
      if (event instanceof PointerEvent && event.type === "pointermove" &&
          (!event.buttons || event.target !== renderer.domElement)) return;
      if (event?.type === "previewimagechange" || event?.type === "studiosettingschange" || event?.type === "parameterreplay" || event?.type === "input" ||
          (event instanceof PointerEvent && event.type === "pointerdown" && event.target === renderer.domElement))
        studio.resetHistory();
      redraw = true;
    };
    localDisposals.unshift(observeQuinnStyle((_textured, available) => {
      if (available && !disposed) { studio.resetHistory(); requestDraw(); }
    }));
    bloomPresets?.selectRequested();
    const glazePresets = filmSample?.name === "SimpleColorRamp" && sample
      ? createGlazePresets(sample.material) : undefined;
    const events = [
      "previewimagechange",
      "studiosettingschange",
      "studiolightchange",
      "parameterreplay",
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
    const pointDissolve = item.name === "DissolveEdgeColorBlendFromPoint";
    if (animatedGeometry) localDisposals.push(registerPreviewModelControl(renderer.domElement, {
      initial: animatedGeometry.model.defaultModel,
      knot: pointDissolve,
      controller: animatedGeometry.model,
      apply(value) { animatedGeometry.setModel(value); requestDraw(); },
    }));
    let renderWidth = 0, renderHeight = 0;
    let framingAspect = aspect;
    let framingVersion = animatedGeometry?.framingVersion;
    let modelRotation: ReturnType<typeof mountModelRotation> | undefined;
    function measureFrame(nextAspect: number, bearing?: T.Vector3) {
      const read = () => frameSubject(nextAspect,bearing);
      return modelRotation ? modelRotation.measure(read) : read();
    }
    // Use the animated mesh plus shader displacement only for an explicit
    // focus request. A material edit must not move an authored camera.
    function displacedFocus(bounds: T.Box3) {
      const extra = animatedGeometry?.focusPadding;
      if (!extra) return;
      const radius = bounds.getBoundingSphere(new T.Sphere()).radius + extra;
      const halfAngle = Math.atan(Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() / 2)) *
        Math.min(1, camera.aspect));
      const distance = radius / Math.sin(halfAngle);
      // Also allow the resulting shared camera to be restored on a narrow screen.
      orbit.maxDistance = Math.max(orbit.maxDistance, distance * 1.05);
      camera.far = Math.max(camera.far, distance * 1.05 + radius);
      return { radius, distance };
    }
    function refreshAnimatedFraming(nextAspect: number) {
      if (!animatedGeometry) return;
      // Settle drag inertia before changing the reference frame. Keep the user's
      // bearing, pan and zoom relative to the previous clip's safe envelope.
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      orbit.enableDamping = damping;
      const bearing = camera.position.clone().sub(orbit.target);
      const reference = animatedStudyDistance(framing.bounds, bearing, framingAspect, camera.fov);
      const relativeZoom = bearing.length() / Math.max(.0001, reference);
      const pan = orbit.target.clone().sub(framing.target);
      animatedGeometry.prepareFraming();
      const next = measureFrame(nextAspect, bearing);
      camera.aspect = nextAspect;
      camera.near = next.camera.near;
      camera.far = next.camera.far;
      orbit.target.copy(next.target).add(pan);
      camera.position.copy(orbit.target).addScaledVector(bearing.normalize(), next.distance * relativeZoom);
      orbit.minDistance = Math.max(.003, next.distance * .08);
      orbit.maxDistance = next.distance * 12;
      displacedFocus(next.bounds);
      orbit.update();
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // Reset always returns to the selected clip's opening view at this size,
      // even after a portrait fullscreen or a change to a wider motion.
      const opening = measureFrame(nextAspect);
      orbit.target0.copy(opening.target);
      orbit.position0.copy(opening.camera.position);
      orbit.zoom0 = opening.camera.zoom;
      framing = next;
      framingAspect = nextAspect;
      framingVersion = animatedGeometry.framingVersion;
      studio.attachSubject(framing.objects, framing.bounds);
      studio.resetHistory();
    }
    function refreshSubjectFraming(nextAspect: number) {
      if (Math.abs(nextAspect - framingAspect) < 1e-6) return;
      // Fullscreen and responsive panels must fit the subject again. Keep the
      // user's orbit direction, pan and zoom relative to the previous opening.
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      const offset = camera.position.clone().sub(orbit.target);
      const relativeZoom = offset.length() / Math.max(.0001, framing.distance);
      const pan = orbit.target.clone().sub(framing.target);
      const tolerance = Math.max(1e-12, framing.distance * framing.distance * 1e-10);
      const openingView = pan.lengthSq() < tolerance &&
        camera.position.distanceToSquared(framing.camera.position) < tolerance;
      const next = measureFrame(nextAspect);
      camera.aspect = nextAspect;
      camera.fov = next.camera.fov;
      camera.near = next.camera.near;
      camera.far = next.camera.far;
      orbit.target.copy(next.target).add(pan);
      if (openingView) camera.position.copy(next.camera.position);
      else camera.position.copy(orbit.target).addScaledVector(offset.normalize(), next.distance * relativeZoom);
      orbit.minDistance = Math.max(.003, next.distance * .08);
      orbit.maxDistance = next.distance * 12;
      orbit.target0.copy(next.target);
      orbit.position0.copy(next.camera.position);
      orbit.zoom0 = next.camera.zoom;
      orbit.update();
      orbit.enableDamping = damping;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      framing = next;
      framingAspect = nextAspect;
      studio.resetHistory();
    }
    function resize() {
      const width = host.clientWidth, height = host.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (width < 1 || height < 1 || (width === renderWidth && height === renderHeight && ratio === renderer.getPixelRatio())) return;
      renderWidth = width;
      renderHeight = height;
      requestDraw();
      renderer.setDrawingBufferSize(width, height, ratio);
      if (animatedGeometry) refreshAnimatedFraming(width / height);
      else if (!referenceImage && !flatOutput()) refreshSubjectFraming(width / height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      studio.resize(width, height);
      behavior?.resize?.(width, height);
      overlay?.resize(width, height);
      effects?.resize(width, height);
    }
    resize();
    runtime.observeSize(host, resize);
    const frozen = new URL(location.href).searchParams.get("t");
    // The explosion atlas includes fully transparent frames between bursts.
    // Enter its visible phase in the gallery; an explicit timestamp is exact.
    const openingTime = (item.id === "39f7d96091b10e646a4cbcefae891adc" ||
      item.id === "1511fa07529edf4429aebb8355aed49b") ? 1.54 : scanCity ? 1.45 : item.name==="Cloth" ? .49 : 0;
    let time = frozen === null ? openingTime : Number.isFinite(Number(frozen)) ? Math.max(0, Number(frozen)) : 0,
      paused = frozen !== null,
      started = false;
    orbit.addEventListener("start", () => {
      started = true;
    });
    if (paused && item.name !== "Cloth" && time > 0 && time <= 2) {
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
    let journal: ReturnType<typeof journalTurn> | undefined;
    let phase = 0, phaseTime = 0;
    // Keep a readable silhouette throughout the automatic demonstration.
    // Direct edits and frozen snapshots still have the full parameter range.
    const [autoMin,autoMax]=/^Dissolve/.test(item.name)
      ? pointDissolve ? [.08,.73] : item.kind==="scene"?[.26,.53]:[.28,.66]
      : item.name==="UI-Disolve" ? [.34,.8] : [0,1];
    function playbackPhase(field:Edit) {
      return T.MathUtils.clamp(((field.value-field.min)/(field.max-field.min)-autoMin)/(autoMax-autoMin),0,1);
    }
    let manualThreshold = false;
    let notify: ((field: Edit) => void) | undefined;
    let turntable = false;
    let orbitPaused: (() => void) | undefined;
    const stopTurntable = (event: PointerEvent) => {
      if (event.target !== renderer.domElement || !turntable || paused || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      paused = true;
      orbitPaused?.();
    };
    // Observe the press before surface tools claim it in the canvas capture phase.
    document.addEventListener("pointerdown", stopTurntable, true);
    localDisposals.push(() => document.removeEventListener("pointerdown", stopTurntable, true));
    // Unity draws screen-space UI after the source camera. Grade the completed image.
    const composedRender = overlay ? () => {
      if (authoredRender) authoredRender();
      else renderer.render(scene, camera);
      overlay.render(time, imageView);
    } : authoredRender;
    const drawOriginal = effects?.render ? effects.drawOriginal : behavior?.drawOriginal;
    const originalWithOverlays = drawOriginal && (() => {
      drawOriginal();
      overlay?.render(time, imageView);
    });
    let commitField: ((field: Edit, before: number) => void) | undefined;
    const meadow = scene.userData.meadowView;
    const climateFields = meadow ? fieldControls.map<Edit>(([key,en,zh,,min,max,step]) => ({
      label: document.documentElement.lang.startsWith("zh") ? zh : en, value: meadow.initial[key], min, max, step,
      set(next) { this.value = next; meadow.configure(key, next); requestDraw(); },
    })) : [];
    const roam = meadow
      ? await (await import("../catalog/meadow")).explore(
          meadow, orbit, renderer.domElement, requestDraw, next => {
            const change = () => climateFields.forEach((field,i) => {
              const before = field.value, value = next[fieldControls[i][0]];
              if (before === value) return;
              field.set(value);
              commitField?.(field,before);
              notify?.(field);
            });
            if (parameterEdits) parameterEdits.batch(change);
            else change();
          })
      : undefined;
    if (roam) localDisposals.unshift(roam.dispose);
    const flight = roam || behavior?.mountWalker ? undefined : mountOrbitFly(renderer.domElement, orbit, () => !referenceImage && !flatOutput(), () => {
      started = true;
      if (turntable && !paused) {
        paused = true;
        orbitPaused?.();
      }
    }, requestDraw);
    if (flight) localDisposals.unshift(flight.dispose);
    // A scene file can also present a single actor (Dissolve) or paintable mesh.
    // Keep comparisons, multi-object studies and tools with their own gestures intact.
    const single = framing.objects.length === 1 ? framing.objects[0] : undefined;
    const imported = single && (single.userData.galleryCharacter || editor?.name.startsWith("TexturePainter"))
      ? single : undefined;
    const isolatedMesh = sample && !sample.image && !("uvControls" in sample) &&
      !("mountBrush" in sample && sample.mountBrush) && !(sample.subject instanceof T.InstancedMesh) &&
      !sample.subject.children.length ? sample.subject : undefined;
    const rotationTarget = animatedGeometry ? animatedGeometry.rotationTarget : isolatedMesh ?? imported;
    if (rotationTarget && !roam && !referenceImage && !poolShowcase) {
      modelRotation = mountModelRotation(renderer.domElement, orbit, rotationTarget, {
        center: rotationTarget === imported ? framing.target : undefined,
        enabled: () => !flatOutput() && (!editor || editor.inspecting),
        invalidate() { studio.resetHistory(); requestDraw(); },
      });
      localDisposals.unshift(modelRotation.dispose);
    }
    const panel = overlay || toy;
    const monitor = runtime.performance({
      scene: panel?.scene ?? scene, camera: panel?.camera ?? camera, focus: orbit.target, invalidate: requestDraw,
      geometry: !!panel || (!referenceImage && !flatOutput()),
      buffers() {
        const buffers = studio.diagnosticBuffers();
        if (toy) return { ...buffers, color: toy.color };
        if (cameraColor) return { ...buffers, color: cameraColor, depth: cameraDepth, displayEncoded };
        const target = effects?.geometryTarget;
        return target ? { ...buffers, color: target.texture, displayEncoded: target.texture.colorSpace === T.SRGBColorSpace } : buffers;
      },
    });
    const axis = new T.Vector3(0, 1, 0);
    let playbackRate = 1;
    let initial = true, initialFrameReady = false, modelOnlyMotion = false;
    renderer.domElement.dataset.effectLayout = presentationKind(item.name, {
      fullscreen: !!referenceImage || !!toy || !!overlay,
      independent: !!meadow || !!scanCity || !!poolShowcase,
      surface: !!editor || waterDepth,
    });
    const lesson: EffectLifecycle<Edit, boolean> = {
      set(field) {
        studio.resetHistory();
        requestDraw();
        if (field.read) overrides.set(field, field.value);
        if (field === playback?.playbackField) { paused = true; return true; }
        const controlsTime = field === driver || field === journal?.spread;
        if (!controlsTime && !turntable) return false;
        if (controlsTime) manualThreshold = true;
        paused = true;
        return true;
      },
      update(time, dt = 0) {
        if (!paused || initial || behavior?.timeDependent === false) behavior?.update?.(time, paused ? 0 : dt);
        poolShowcase?.update(time);
        glassSubject?.update(time);
        if (!paused || initial || exhibit?.interactionState) motion?.update(time, paused ? 0 : item.name === "Cloth" ? dt * playbackRate : dt);
        exhibit?.update?.(time);
        effects?.update();
        initial = false;
        scene.userData.updateMirrorCamera?.(camera);
        contextData?.update(time, renderer);
        animatedGeometry?.update(time);
        if (animatedGeometry && animatedGeometry.framingVersion !== framingVersion)
          refreshAnimatedFraming(camera.aspect);
      },
      dispose,
    };
    const frame = (elapsed: number) => {
      const dt = initial || !initialFrameReady ? 0 : Math.min(0.1, elapsed);
      // A swappable rig can play even when its current surface is a static
      // primitive. Preserve playback state while letting the GPU sleep.
      const still = paused || (modelOnlyMotion && !animatedGeometry?.model.animated && !studio.hasTemporalEffects());
      if (!still) time += dt * playbackRate;
      scene.userData.unityTime = time;
      const flew = flight?.update(dt);
      modelRotation?.update();
      if (!paused && turntable && dt) {
        const yaw = item.name === "Mirror" ? .32 * (Math.sin(time*.56) - Math.sin((time-dt*playbackRate)*.56)) : dt * .16;
        camera.position.sub(orbit.target).applyAxisAngle(axis, yaw).add(orbit.target);
        orbit.update();
      } else if (started && !flew) orbit.update();
      if (still && !initial && !redraw && !studio.needsSamples()) return;
      const reflectionDirty = redraw;
      redraw = false;
      monitor.render(() => {
        lesson.update(time, dt);
        if (journal && !paused) journal.advance(time);
        else if (driver && !paused) {
          const x = (phase + (time - phaseTime) * (book ? .32 : .285)) % 2;
          const fraction = T.MathUtils.lerp(autoMin,autoMax,1-Math.abs(1-x));
          const next = Math.round((driver.min + fraction * (driver.max - driver.min)) / driver.step) * driver.step;
          if (next !== driver.value) { driver.set(next); notify?.(driver); }
        }
        for (const [field, value] of overrides)
          if (Math.abs((field.read?.() ?? value) - value) > 1e-6) field.set(value);
        journal?.draw();
        passes.update(camera, renderer);
        scene.userData.studioPaused = still;
        if (flatOutput()) {
          camera.updateMatrixWorld();
          imageCenter.copy(orbit.target0).project(camera);
          const scale = imageDistance / Math.max(1e-6, camera.position.distanceTo(orbit.target)) * camera.zoom;
          imageView.set(imageCenter.x * .5, imageCenter.y * .5, scale);
        }
        toy?.update(camera, renderer, time, imageView);
        roam?.update(dt, still);
        behavior?.prepareRender?.(time, reflectionDirty, paused);
        cameraColor = cameraDepth = undefined;
        studio.render(composedRender);
      });
      for (const fields of parameters.values()) {
        for (const field of fields) {
          const live = field.read?.();
          if (live !== undefined && Number.isFinite(live) && Math.abs(live - field.value) > 1e-6) {
            field.value = live;
            notify?.(field);
          }
        }
      }
    };
    const book = /^flipBook$/i.test(item.name);
    try {
      frame(0);
      // The discovery draw is internal; do not start playback before the panel
      // has restored the saved state and the selected environment has settled.
    } finally {
      renderer.renderBufferDirect = draw;
    }
    if (!overlay) studio.bindVisibleControls(active);
    // The brush pass renders offscreen as input arrives, outside this frame inventory.
    if (sample && "mountBrush" in sample && sample.mountBrush) active.add(sample.material);
    // Some particle streams are empty until their first scheduled emission.
    for (const material of contextData?.particleMaterials ?? []) active.add(material);
    if (waterDepth)
      boundMaterials.sort((a, b) => Number(b.program?.name === item.name) - Number(a.program?.name === item.name));
    // Authored presets remain editable, even while not the active draw.
    for (const material of animatedGeometry?.presetMaterials ?? []) active.add(material);
    const { activeMaterials, shaderTime } = bindDrawnInputs(
      renderer, active, byPath, boundMaterials, standalone, parameters, contextData?.manifest,
      !composedRender,
    );
    if (meadow) parameters.set(document.documentElement.lang.startsWith("zh") ? "草海" : "Meadow", climateFields);
    if (!cover && (book || /diss?olv|disolv|burn/i.test(item.name))) {
      const drivingField = book ? /^_Angle(?: · |$)/ : /^_(Threshold|BurnAmount|DissolveThreshold|DissolveAmount)(?: · |$)/i;
      for (const fields of parameters.values()) {
        driver = fields.find((field) => drivingField.test(field.label));
        if (!driver) continue;
        if (pointDissolve && animatedGeometry?.pickOrigin) {
          driver.step = .001;
          const axes = ["x","y","z"].map(axis => {
            const field = fields.find(f => f.label === "_StartPoint."+axis);
            if (!field) throw Error("Missing dissolve origin axis " + axis);
            return field;
          });
          interactionHint = {zh:"点按模型设置溶解起点，左右拖动旋转模型",en:"Tap the model to start the dissolve there, drag sideways to turn it"};
          localDisposals.unshift(animatedGeometry.pickOrigin(renderer.domElement,camera,point=>{
            const change = () => axes.forEach((field,i)=>{
              const before = field.value;
              const value = T.MathUtils.clamp(Math.round(point.getComponent(i)*1000)/1000,field.min,field.max);
              if (before === value) return;
              field.set(value);
              commitField?.(field,before);
              notify?.(field);
            });
            if (parameterEdits) parameterEdits.batch(change);
            else change();
            requestDraw();
          }));
        }
        fields.splice(fields.indexOf(driver), 1);
        fields.unshift(driver);
        phase = playbackPhase(driver);
        if (book && exhibit?.journalPose) {
          const angle=driver;
          angle.step=.1;
          angle.label="_Angle · Page angle";
          journal=journalTurn(ctx,angle,exhibit.journalPose,(before,spreadChanged)=>{
            if (overrides.has(angle)) overrides.set(angle,angle.value);
            if (before) {
              const commit=()=>journal?.pose.forEach((field,i)=>{
                commitField?.(field,before[i]);
              });
              if (parameterEdits) parameterEdits.batch(commit);
              else commit();
            }
            notify?.(angle);
            if (spreadChanged && journal) notify?.(journal.spread);
          });
          fields.splice(1,0,journal.spread);
          localDisposals.unshift(journal.dispose);
        }
        if(item.name==="UI-Disolve")phase=2-phase;
        break;
      }
    }
    const sourceMotion = contextData && (contextData.animatedControllers > 0 ||
      contextData.manifest.nodes.some((node) => node.active && node.particles?.stream && node.particles.settings.playOnAwake));
    const timeBased = !!(imageTime || driver || animatedGeometry?.cover?.moving || motion || exhibit?.update || sourceMotion || shaderTime || (behavior?.timeDependent ?? behavior?.update));
    modelOnlyMotion = !!animatedGeometry && !animatedGeometry.cloud && !timeBased && !authoredRender && !toy && !editor && !overlay;
    const size = framing.bounds.getSize(new T.Vector3());
    turntable = !timeBased && !animatedGeometry && !editor && !sample?.image && !toy &&
      !effects?.implemented.length && !geometryLesson && !overlay && framing.objects.length > 0 &&
      Math.min(size.x, size.y, size.z) > .06 * Math.max(size.x, size.y, size.z) &&
      /^(OtherShader|PBR|Character|Anisotropy|FilmInterference|Lighting|Matcap|LearnShader|Reflections|Shader|SubsurfaceScattering|ToonShading|ParallaxMapping|OutLine)$/i.test(item.group);
    const playable = timeBased || !!animatedGeometry || turntable;
    const zh = document.documentElement.lang.startsWith("zh");
    if (sample && "uvControls" in sample) parameters.set(zh ? "UV 烘焙" : "UV bake", sample.uvControls);
    if (item.name === "cloth" && sample?.material instanceof T.ShaderMaterial) {
      const u = sample.material.uniforms;
      parameters.set(zh ? "织物" : "Fabric", [
        slider("Hem width","包边宽度",.038,0,.12,.001,v=>{u.hemWidth.value=v;requestDraw();}),
        slider("Weave density","织纹密度",1,.25,2,.01,v=>{u.weaveScale.value=v;requestDraw();}),
        slider("Fiber roughness","纤维粗糙度",.63,.12,1,.01,v=>{u.fiberRoughness.value=v;requestDraw();}),
        slider("Fabric sheen","绒面光泽",1,0,2,.01,v=>{u.clothSheen.value=v;requestDraw();}),
      ]);
    }
    if (item.name === "mipmap_ddxddy" || item.name.toLowerCase() === "cloth") {
      const scales = [...active].flatMap(mat =>
        mat instanceof T.ShaderMaterial && mat.uniforms._MainTex_ST ? [mat.uniforms._MainTex_ST] : []);
      const initial = scales.map(u => Array.from<number>(u.value));
      if (scales.length) parameters.set(zh ? "纹理采样" : "Texture sampling", [{
        label: zh ? "纹理平铺倍数" : "Texture tiling", value: 1, min: .25, max: 16, step: .25,
        set(next) {
          this.value = next;
          scales.forEach((u, i) => {
            u.value[0] = initial[i][0] * next;
            u.value[1] = initial[i][1] * next;
          });
          requestDraw();
        },
      }]);
    }
    const standaloneOutline=sample && (item.name === "OutLine_c" || item.name === "OutLine");
    if (standaloneOutline) {
      const outline = await outlinePreview(renderer, scene, camera, item.name, sample.material);
      studio.setPostEffect(outline.render);
      localDisposals.push(outline.dispose);
      parameters.set(zh ? "屏幕描边" : "Screen outline", outline.controls);
    }
    const toolbar = document.getElementById("tools");
    let comparison: ReturnType<typeof mountImageComparison> | undefined;
    if (toolbar && (drawOriginal || studio.hasPostEffect())) {
      // The midpoint divider would cover the beacon and hide half of its wave.
      const compareByDefault = !(scanCity && item.kind === "scene") && !standaloneOutline && !/^(ShieldOutline|Bloom|BloomMobile)$/.test(item.name);
      comparison = mountImageComparison(host, toolbar, split => {
        studio.setComparison(split, originalWithOverlays);
        requestDraw();
      }, { imageReference: referenceImage, compareByDefault, initialPosition: item.name === "GaussianBlur_qianmo" ? 78 : 50,
        shareSplit: item.kind === "scene" && item.name === "MotionBlur" });
      localDisposals.push(comparison.dispose);
    }
    if (animatedGeometry?.cover) {
      const wall=animatedGeometry.cover;
      parameters.set(zh ? "遮挡关系" : "Occlusion",[
        slider("Occluder height","遮挡高度",1,.15,2,.05,v=>{wall.setHeight(v);requestDraw();}),
        slider("Occluder offset","遮挡偏移",0,-1.5,1.5,.05,v=>{wall.setOffset(v);requestDraw();}),
      ]);
    }
    if (sample?.subject instanceof T.InstancedMesh && item.name === "GpuInstanceExample3") {
      const batch=sample.subject, count=batch.count;
      parameters.set(zh ? "实例绘制" : "Instancing", [{
        label:zh ? "实例数量" : "Instance count", min:1,max:count,step:1,value:count,
        set(next){this.value=batch.count=Math.round(next);requestDraw();},
      }]);
    }
    if (item.kind === "scene" && (item.name === "CornellBox" || item.name === "lod")) {
      const study = item.name === "lod" ? lodStudy(scene, requestDraw) : cornellStudy(scene, framing.bounds, requestDraw);
      localDisposals.unshift(study.dispose);
      parameters.set(item.name === "lod" ? (zh ? "细节层级" : "Detail level") : (zh ? "箱内照明" : "Box lighting"), study.controls);
      parameters.set(zh ? "观察" : "View", [{
        label: zh ? "垂直视角 (°)" : "Field of view (°)", value: camera.fov, min: 10, max: 110, step: .5,
        set(next) { camera.fov = this.value = next; camera.updateProjectionMatrix(); requestDraw(); },
      }]);
    }
    if (timeBased && !meadow) {
      parameters.set(zh ? "播放" : "Playback", [{
        label: zh ? "播放速度" : "Playback speed", value: 1, min: .1, max: 2, step: .05,
        set(next) { playbackRate = this.value = next; requestDraw(); },
      }]);
    }
    parameters.set(zh ? "明暗层次" : "Tonal range", tonalRanges.map<Edit>(([,en,cn],i) => ({
      label: zh ? cn : en, value: 0, min: -1, max: 1, step: .01,
      set(next) { studio.tonalRanges.setComponent(i,next); this.value = next; requestDraw(); },
    })));
    const sampleId = (sample || toy || undefined)?.source?.id;
    if (!playable) paused = true;
    behavior?.setPaused?.(paused);
    return {
      playable,
      isContextLost: () => renderer.getContext().isContextLost(),
      async finishInitialFrame() {
        await studio.settleEnvironment();
        if (disposed) return;
        // Replay with the shared slider values applied. Bound work for old timestamps.
        if (item.name === "Cloth" && time > 0) motion?.update(time, Math.min(time, 5));
        requestDraw();
        frame(0);
        initialFrameReady = true;
        runtime.startFrames((_now, elapsed) => frame(elapsed));
      },
      referenceImage,
      modelCreditURL: animatedGeometry?.creditURL ?? (scene.userData.gallerySceneCharacters || glassSubject || walker ? import.meta.env.BASE_URL + "models/Quinn-SOURCE.md" : undefined),
      walkerNavigation: !!walker || !!roam,
      previewModel: animatedGeometry?.model,
      modelRotation,
      surfacePresets: bloomPresets ?? glazePresets ?? animatedGeometry?.presets,
      interactionHint: pointDissolve ? interactionHint : roam?.interactionHint ?? (modelRotation && matchMedia("(any-pointer: fine)").matches
        ? editor ? { zh: "绘制时拖动上色，切到「观察」后左右拖动旋转模型", en: "Drag to paint. In Orbit mode, drag horizontally to turn the model" }
          : { zh: "按住左键左右拖动旋转模型", en: "Drag left or right to turn the model" }
        : editor ? editor.interactionHint : referenceImage || behavior?.mountWalker ? interactionHint : interactionHint && {
        en: interactionHint.en + " · Drag empty space to orbit",
        zh: interactionHint.zh + " · 拖动空白处环绕",
      }),
      activeMaterials: contextData ? activeMaterials : new Set(sampleId ? [sampleId] : []),
      onOrbitPause(listener) { orbitPaused = listener; },
      onParameterChange(listener, commit) { notify = listener; commitField = commit; },
      manualEdit: lesson.set,
      clearEdit(field) {
        overrides.delete(field);
        // Undo can restore the spread before the angle. Rebase the book clock
        // only when playback resumes, after both fields have been restored.
        if (field === driver || field === journal?.spread) manualThreshold = !!journal;
        studio.resetHistory();
        requestDraw();
      },
      pausedTime() { return paused ? Number(time.toFixed(4)) : null; },
      interactionState: exhibit?.interactionState,
      pausedPose: journal ? driver : undefined,
      pageSpread: journal?.spread,
      writeComparison: comparison?.write,
      cameraState() {
        return [...camera.position.toArray(), ...orbit.target.toArray(), camera.zoom, ...camera.quaternion.toArray()]
          .map(n => Number(n.toPrecision(10))).join(",");
      },
      restoreCamera(value) {
        if (!value) return;
        const parts = value.split(",");
        if (parts.length !== 11 || parts.some(part => !part.trim())) return;
        const coords = parts.map(Number);
        if (coords.some(n => !Number.isFinite(n) || Math.abs(n) > 1e8) || coords[6] <= 0) return;
        const position = new T.Vector3().fromArray(coords);
        const target = new T.Vector3().fromArray(coords, 3);
        const rotation = new T.Quaternion().fromArray(coords, 7);
        if (position.distanceToSquared(target) < 1e-12 || Math.abs(rotation.lengthSq() - 1) > .001) return;
        // Shared model/action settings may change the safe envelope before the first frame.
        // Establish that frame before applying an absolute saved camera.
        if (animatedGeometry && animatedGeometry.framingVersion !== framingVersion)
          refreshAnimatedFraming(camera.aspect);
        orbit.target.copy(target);
        camera.position.copy(position);
        camera.zoom = T.MathUtils.clamp(coords[6], .0001, 10000);
        displacedFocus(framing.bounds);
        camera.updateProjectionMatrix();
        orbit.update();
        camera.updateMatrixWorld();
        studio.resetHistory();
        requestDraw();
      },
      flatOutput,
      focusSubject() {
        focusStudioOrbit(orbit, flatOutput() ? orbit.target0 : walker ? framing.target.clone().add(walker).setY(framing.target.y) :
          roam?.center ?? (framing.focusBounds ? framing.target : studySubjectCenter(framing.objects, framing.bounds)));
        const fit = displacedFocus(framing.bounds);
        if (fit && camera.position.distanceTo(orbit.target) <= fit.radius) {
          camera.position.sub(orbit.target).setLength(fit.distance).add(orbit.target);
          orbit.update();
        }
        if (fit) camera.updateProjectionMatrix();
        studio.resetHistory();
        requestDraw();
      },
      dropCloth: item.name === "Cloth" && motion && "reset" in motion ? () => {
        time = 0;
        motion.reset();
        studio.resetHistory();
        requestDraw();
      } : undefined,
      reset() {
        modelRotation?.restore(null);
        behavior?.reset?.();
        exhibit?.reset?.();
        if (exhibit?.interactionState) time = 0;
        if (glassDemo) {
          time = openingTime;
          behavior?.update?.(time, 0);
        }
        roam?.reset();
        if (animatedGeometry) { time = 0; animatedGeometry.reset(); }
        studio.resetHistory();
        requestDraw();
        // Drain a drag already in motion before restoring the saved camera.
        const damping = orbit.enableDamping;
        orbit.enableDamping = false;
        orbit.update();
        orbit.reset();
        if (walker) {
          const offset = walker.clone().setY(0);
          orbit.target.add(offset);
          camera.position.add(offset);
        }
        orbit.enableDamping = damping;
        started = false;
        orbit.update();
        camera.updateMatrixWorld();
      },
      pause(v) {
        if (!v && driver && manualThreshold) {
          // Resume from the edited threshold instead of snapping back to the old clock.
          phase = playbackPhase(driver);
          phaseTime = time;
          journal?.sync();
          overrides.delete(driver);
          manualThreshold = false;
        }
        if (!v && playback?.playbackField) {
          overrides.delete(playback.playbackField);
          playback.resumePlayback?.();
        }
        paused = v;
        // A pointer may be released between the toolbar click and the next draw.
        scene.userData.studioPaused = v;
        behavior?.setPaused?.(v);
        studio.resetHistory();
        requestDraw();
      },
      dispose: lesson.dispose,
      manifest,
      outputs: behavior?.outputs,
      setOutput: behavior?.setOutput && (name => {
        behavior.setOutput!(name);
        updateImageNavigation();
        studio.resetHistory();
        requestDraw();
      }),
      behaviors: [
        ...(behavior?.implemented ?? []),
        ...(geometryLesson ? [geometryLesson.name] : []),
        ...(effects?.implemented ?? []),
        ...(motion?.implemented ?? []),
        ...(overlay ? ["UnityEngine.UI.Image"] : []),
        ...(editor ? [editor.name] : []),
      ],
      notes: [...new Set(notes)],
      parameters,
      textureGroups: drawnTextureGroups(active, standalone, byPath, sample?.maps ?? data?.textures),
    };
  } catch (err) {
    dispose(false);
    throw err;
  }
}
