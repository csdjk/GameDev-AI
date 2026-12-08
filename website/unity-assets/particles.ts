import * as T from "three";
import type { UnitySceneManifest } from "./types";
import { readUnityMesh } from "./mesh";

export interface UnityParticleStream {
  stream: string;
  duration: number;
  frames: number;
  frameRate: number;
  settings: {
    loop: boolean;
    playOnAwake: boolean;
    space: string;
    renderMode: string;
    [key: string]: unknown;
  };
}

export async function bindUnityParticles(
  manifest: UnitySceneManifest,
  nodes: T.Object3D[],
  materials: Map<string, T.Material>,
  read: (file: string) => Promise<ArrayBuffer>,
  warnings: string[],
  replayOneShots = false,
) {
  const animatedMaterials = new Set<T.Material>();
  const streams: ((time: number) => void)[] = [],
    cleanups: (() => void)[] = [];
  for (let n = 0; n < nodes.length; n++) {
    const desc = manifest.nodes[n],
      particle = desc.particles;
    if (!particle?.stream || !particle.settings.playOnAwake) continue;
    try {
      const file = await read(particle.stream),
        view = new DataView(file);
      if (view.getUint32(0) !== 0x55335031)
        throw Error("Invalid Unity particle stream");
      let at = 12;
      const frames: { at: number; length: number }[] = [];
      for (let i = 0; i < view.getUint32(4, true); i++) {
        const length = view.getUint32(at, true);
        at += 4;
        frames.push({ at, length });
        at += length;
      }
      const material = materials.get(desc.materials[0]);
      if (!material) continue;
      if (desc.active && desc.enabled && frames.some(frame => frame.length > 0) &&
          manifest.nodes.some(node => node.active && node.camera?.enabled && (node.camera.mask & (1 << desc.layer)))) {
        animatedMaterials.add(material);
      }
      const empty = new T.BufferGeometry(),
        mesh = new T.Mesh(empty, material);
      mesh.name = desc.name;
      mesh.layers.set(desc.layer);
      mesh.frustumCulled = false;
      mesh.userData.unity = desc;
      nodes[n].add(mesh);
      let previous = -1;
      let current: T.BufferGeometry | undefined;
      streams.push((time) => {
        // First emission starts from an empty system. Loop through the settled sample after warm-up.
        const t =
          time <= particle.duration
            ? Math.max(0, time)
            : particle.settings.loop
              ? 2 +
                T.MathUtils.euclideanModulo(
                  time - 2,
                  Math.max(1, particle.duration - 2),
                )
              : replayOneShots ? Math.min(particle.duration, time % (particle.duration + .7)) : particle.duration;
        const index = Math.min(
          frames.length - 1,
          Math.floor(t * particle.frameRate),
        );
        if (index === previous) return;
        previous = index;
        const f = frames[index];
        current?.dispose();
        current = undefined;
        mesh.visible = f.length > 0;
        if (f.length) {
          current = readUnityMesh(file.slice(f.at, f.at + f.length));
          mesh.geometry = current;
        } else mesh.geometry = empty;
      });
      cleanups.push(() => {
        current?.dispose();
        empty.dispose();
        mesh.removeFromParent();
      });
    } catch (e) {
      warnings.push("Particles " + desc.path + ": " + e);
    }
  }
  return {
    animatedMaterials,
    update: (seconds: number) => {
      for (const f of streams) f(seconds);
    },
    dispose: () => {
      for (const f of cleanups) f();
    },
  };
}

interface CameraTarget {
  target: T.WebGLRenderTarget;
  previous?: T.FramebufferTexture;
}

/** Unity camera targets feed input texture slots before those materials are constructed. */
export function prepareUnityTargets(
  manifest: UnitySceneManifest,
  textures: Map<string, T.Texture>,
  owned: Set<T.Texture>,
) {
  const targets = new Map<string, CameraTarget>();
  for (const node of manifest.nodes) {
    const id = node.camera?.target;
    if (!id || !node.active || !node.camera?.enabled || targets.has(id))
      continue;
    const t = manifest.textures.find((t) => t.id === id);
    if (!t?.file) continue;
    const rt = new T.WebGLRenderTarget(t.width, t.height, {
      depthBuffer: true,
      generateMipmaps: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    });
    // A mirror can be visible to its own capture camera. Sample the last completed
    // image while rendering the next one so the draw never reads its attachment.
    const readers = new Set(manifest.materials
      .filter(material => material.textures.some(slot => slot.id === id))
      .map(material => material.id));
    const readerMask = manifest.nodes.reduce((mask, n) =>
      n.active && n.enabled && n.materials.some(m => readers.has(m)) ? mask | (1 << n.layer) : mask, 0);
    const recursive = manifest.nodes.some(n => n.active && n.camera?.enabled &&
      n.camera.target === id && (n.camera.mask & readerMask) !== 0);
    const previous = recursive ? new T.FramebufferTexture(t.width, t.height) : undefined;
    const published = previous ?? rt.texture;
    published.name = t.name;
    published.userData.unity = t;
    published.colorSpace = T.NoColorSpace;
    published.minFilter = published.magFilter = T.LinearFilter;
    const old = textures.get(id);
    if (old) owned.add(old);
    textures.set(id, published);
    targets.set(id, { target: rt, previous });
  }
  return targets;
}
export function captureUnityTargets(
  scene: T.Scene,
  nodes: T.Object3D[],
  manifest: UnitySceneManifest,
  targets: Map<string, CameraTarget>,
  renderer: T.WebGLRenderer,
) {
  if (!targets.size) return;
  const old = renderer.getRenderTarget(),
    background = scene.background,
    alpha = renderer.getClearAlpha(),
    color = renderer.getClearColor(new T.Color());
  const sources = manifest.nodes
    .map((n, i) => ({ c: n.camera, i }))
    .filter((a) => a.c?.target)
    .sort((a, b) => a.c!.depth - b.c!.depth);
  try {
    for (const { i, c } of sources) {
      const capture = targets.get(c!.target!);
      const cam = nodes[i].children.find(
        (c): c is T.Camera => c instanceof T.Camera,
      );
      if (!cam || !capture) continue;
      const { target, previous } = capture;
      if (cam instanceof T.PerspectiveCamera) {
        cam.aspect = target.width / target.height;
        cam.updateProjectionMatrix();
      }
      if (cam instanceof T.OrthographicCamera) {
        cam.left = (-c!.size * target.width) / target.height;
        cam.right = -cam.left;
        cam.updateProjectionMatrix();
      }
      scene.background = c!.clear === "Skybox" ? background : null;
      renderer.setClearColor(
        new T.Color().fromArray(c!.background),
        c!.background[3],
      );
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, cam);
      if (previous) renderer.copyFramebufferToTexture(previous);
    }
  } finally {
    scene.background = background;
    renderer.setClearColor(color, alpha);
    renderer.setRenderTarget(old);
  }
}
