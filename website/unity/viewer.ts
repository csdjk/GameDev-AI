import * as T from "three";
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
function fittedCamera(scene: T.Scene) {
  const box = new T.Box3().setFromObject(scene);
  const radius = box.isEmpty()
    ? 1
    : Math.max(0.3, box.getSize(new T.Vector3()).length() / 2);
  const target = box.isEmpty()
    ? new T.Vector3()
    : box.getCenter(new T.Vector3());
  const camera = new T.PerspectiveCamera(
    60,
    16 / 9,
    Math.max(0.01, radius / 2000),
    Math.max(100, radius * 20),
  );
  camera.position
    .copy(target)
    .addScaledVector(new T.Vector3(0.6, 0.45, 1).normalize(), radius * 2.4);
  camera.lookAt(target);
  camera.layers.enableAll();
  camera.updateMatrixWorld();
  return camera;
}
function freeCamera(cam: T.Camera) {
  const copy = cam.clone();
  copy.clear();
  cam.updateWorldMatrix(true, false);
  cam.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
  copy.updateMatrixWorld();
  return copy;
}
function editFields(
  program: Program | undefined,
  material: T.Material,
  d?: UnityMaterial,
): Edit[] {
  if (!(material instanceof T.ShaderMaterial) || !program) return [];
  return program.properties.flatMap((p) => {
    const uniform = material.uniforms[p.key];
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
    let scene: T.Scene, cam: T.Camera, manifest: UnitySceneManifest | undefined;
    const byPath = new Map([...programs.values()].map((p) => [p.path, p]));
    if (study) {
      data = await loadUnityScene(study.id, {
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
      cam = data.camera ? freeCamera(data.camera) : fittedCamera(scene);
      notes.push(...manifest.issues, ...data.warnings);
      for (const f of manifest.withheld ?? [])
        notes.push(f.source + " · " + f.reason);
    } else {
      scene = new T.Scene();
      scene.background = new T.Color(0x303436);
      cam = new T.PerspectiveCamera(38, 16 / 9, 0.05, 200);
      cam.position.set(2.5, 1.4, 3.2);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      const key = new T.DirectionalLight(0xfff4e1, 2.4);
      key.position.set(3, 4, 3);
      scene.add(key, new T.HemisphereLight(0xd5e7ff, 0x39332c, 1.1));
      if (item.kind === "shader") {
        const material = await createUnityShaderMaterial(
          {
            shaderGuid: item.id,
            shaderPath: item.path,
            shader: item.shaderName,
          },
          new Map(),
        );
        if (material) {
          const geometry = new T.SphereGeometry(1, 96, 64);
          scene.add(new T.Mesh(geometry, material));
          localDisposals.push(() => {
            geometry.dispose();
            material.dispose();
          });
          parameters.set(item.name, editFields(item, material));
        } else
          notes.push(
            lookupUnityShader(item.path)?.passes.find((p) => p.reason)
              ?.reason ?? "No standalone WebGL material",
          );
      }
    }
    const passes = await installUnityPasses(scene, data?.textures ?? new Map());
    localDisposals.push(() => passes.dispose());
    const camera = cam;
    const initialRotation = camera.quaternion.clone();
    const initialPosition = camera.position.clone();
    const direction = camera.getWorldDirection(new T.Vector3());
    const ray = new T.Raycaster(camera.position, direction);
    ray.layers.mask = camera.layers.mask;
    const hit = ray
      .intersectObjects(scene.children, true)
      .find((h) => h.distance > 0.02 && h.object.visible);
    const center = new T.Box3().setFromObject(scene).getCenter(new T.Vector3());
    const projected = center.sub(camera.position).dot(direction);
    const distance =
      hit?.distance ??
      (Number.isFinite(projected) && projected > 0.05 ? projected : 5);
    const orbit = new OrbitControls(camera, renderer.domElement);
    controls = orbit;
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.12;
    camera.position.copy(initialPosition);
    camera.quaternion.copy(initialRotation);
    camera.updateMatrixWorld();
    orbit.target.copy(initialPosition).addScaledVector(direction, distance);
    orbit.minDistance = Math.max(0.002, Math.min(0.05, distance * 0.003));
    orbit.maxDistance = Math.max(500, distance * 40);
    orbit.saveState();
    host.append(renderer.domElement);
    const ctx = {
      id: study?.id ?? item.id,
      sourcePath: study?.path ?? item.path,
      scene,
      camera,
      renderer,
      manifest,
      element: renderer.domElement,
      materials: data?.materials,
      textures: data?.textures,
      nodes: data?.nodes,
      geometries: data?.geometries,
    };
    const editor = data && installEditor(data, renderer, camera, orbit, host);
    if (editor) localDisposals.push(() => editor.dispose());
    const effects = data && installCameraEffects(data, renderer, camera);
    if (effects) localDisposals.push(() => effects.dispose());
    const motion = data && installMotion(data, host);
    if (motion) localDisposals.push(() => motion.dispose());
    const overlay = data && installCanvas(data, renderer);
    if (overlay) localDisposals.push(() => overlay.dispose());
    const cover = manifest?.nodes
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
    const geometryLesson = data && installGeometryLesson(data, host, camera);
    if (geometryLesson) localDisposals.push(() => geometryLesson.dispose());
    if (behavior) localDisposals.unshift(() => behavior.dispose());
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
      if (camera instanceof T.OrthographicCamera) {
        const half = (camera.top - camera.bottom) / 2;
        camera.right = (half * width) / height;
        camera.left = -camera.right;
        camera.updateProjectionMatrix();
      }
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
      data?.update(time, renderer);
      passes.update(camera, renderer);
      if (effects?.render) effects.render();
      else if (behavior?.render) behavior.render();
      else renderer.render(scene, camera);
      overlay?.render(time);
      animation = requestAnimationFrame(frame);
    };
    frame(performance.now());
    return {
      reset() {
        requestDraw();
        orbit.reset();
        started = false;
        camera.quaternion.copy(initialRotation);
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
