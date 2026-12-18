import { benchmarkClump, createMeadow } from "./meadow";
import { randomStream } from "./landscape";
import { bladeFragment, bladeVertex } from "./wind";
import type * as Three from "three";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  renderer: Three.WebGLRenderer;
  camera: Three.PerspectiveCamera;
  container: HTMLElement;
  canvas: HTMLCanvasElement;
};

// Compare only the nine central tiles. The surrounding landscape, wind clock,
// contact trail and camera are identical when toggling the submission path.
export function createDemo({
  THREE: T,
  scene,
  renderer,
  canvas,
  camera,
}: Host) {
  const meadow = createMeadow({
    renderer,
    camera,
    canvas,
    season: "spring",
    benchmark: true,
    daylight: scene.userData.meadowLight ?? new T.Vector2(1, 1),
  });
  scene.add(meadow.root);
  scene.userData.meadowView = meadow;
  const grass = benchmarkClump();
  const shader = new T.ShaderMaterial({
    side: T.DoubleSide,
    lights: true,
    uniforms: { ...meadow.uniforms, ...T.UniformsUtils.clone(T.UniformsLib.lights) },
    defines: { BENCH_CLUMP: 1, INTERACTIVE: 1 },
    vertexShader: bladeVertex,
    fragmentShader: bladeFragment,
  });
  shader.userData.previewDeformation = true;
  let wind = 0.65;
  const poses: Three.Matrix4[] = [];
  const random = randomStream(97831),
    dummy = new T.Object3D();
  for (let i = 0; i < 2400; i++) {
    dummy.position.set(12 * random() - 6, 0, 12 * random() - 6);
    dummy.rotation.y = random() * 2 * Math.PI;
    dummy.updateMatrix();
    poses.push(dummy.matrix.clone());
  }
  const blades = new T.Group();
  meadow.root.add(blades);
  let batch: Three.InstancedMesh | undefined;
  let activeMode = "",
    activeCount = 0;
  function configure(mode: string, count: number) {
    if (mode === activeMode && count === activeCount) return;
    blades.clear();
    batch?.dispose();
    batch = undefined;
    if (mode === "separate") {
      for (let i = 0; i < count; i++) {
        const mesh = new T.Mesh(grass, shader);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(poses[i]);
        mesh.frustumCulled = false;
        blades.add(mesh);
      }
    } else {
      batch = new T.InstancedMesh(grass, shader, count);
      batch.frustumCulled = false;
      for (let i = 0; i < count; i++) batch.setMatrixAt(i, poses[i]);
      batch.instanceMatrix.needsUpdate = true;
      blades.add(batch);
    }
    activeMode = mode;
    activeCount = count;
    samples.fill(0);
    sampleCount = 0;
    cursor = 0;
    previous = 0;
  }
  const samples = new Float64Array(60);
  let sampleCount = 0,
    cursor = 0,
    previous = 0;
  configure("instanced", 1200);
  return {
    eye: meadow.eye,
    target: meadow.target,
    set(params: Record<string, unknown>) {
      const count = Math.max(
        100,
        Math.min(2400, Math.round(Number(params.count ?? activeCount))),
      );
      configure(
        (params.mode ?? activeMode) === "separate" ? "separate" : "instanced",
        Number.isFinite(count) ? count : 1200,
      );
      const value = Number(params.wind ?? wind);
      if (Number.isFinite(value)) wind = T.MathUtils.clamp(value, 0, 1.5);
    },
    update(t: number) {
      meadow.update(t, wind);
      const now = performance.now();
      if (previous && now - previous < 250) {
        samples[cursor] = now - previous;
        cursor = (cursor + 1) % samples.length;
        sampleCount = Math.min(samples.length, sampleCount + 1);
      }
      previous = now;
    },
    metrics() {
      let total = 0;
      for (let i = 0; i < sampleCount; i++) total += samples[i];
      const interval = sampleCount ? (total / sampleCount).toFixed(1) : "—";
      const calls = renderer.info.render.calls;
      return document.documentElement.lang.startsWith("zh")
        ? "全场绘制调用 " + calls + "  ·  帧间隔 " + interval + " ms"
        : calls + " scene draw calls  ·  " + interval + " ms frame interval";
    },
    dispose() {
      blades.clear();
      batch?.dispose();
      grass.dispose();
      shader.dispose();
      meadow.dispose();
      delete scene.userData.meadowView;
    },
  };
}
