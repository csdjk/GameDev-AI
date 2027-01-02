import * as T from "three";
import { fullPeriod, takeTime } from "./continuous";
import { createSequence } from "./sequence";
import { ease } from "./motion";
import { aboveLake, slope } from "./surface";
import { studioWater } from "./studio-water";
import type { Options } from "./torrent";

type Host = { renderer: T.WebGLRenderer; scene: T.Scene };

// Bounce from the moving crests. Sample the actual surface instead of
// predicting it from the sword, which has already turned when the water lands.
function reflectedLight(mesh: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>) {
  const { widthSegments: across, heightSegments: rows } = mesh.geometry.parameters;
  const positions = mesh.geometry.attributes.position;
  const light = new T.PointLight(0x119aff, 0, 6.5, 2);
  const a = new T.Vector3(), b = new T.Vector3();
  mesh.parent!.add(light);
  return () => {
    light.intensity = 0;
    if (!mesh.visible) return;
    const i = Math.round(across * .34);
    a.fromBufferAttribute(positions, i);
    b.fromBufferAttribute(positions, i + rows * (across + 1));
    light.position.lerpVectors(a, b, .37).add(mesh.position);
    light.position.y += .52;
    const span = mesh.material.uniforms.span.value;
    light.intensity = 12.6 * ease(.07, 1.62, a.distanceTo(b)) * ease(.04, 1.23, span);
  };
}

export function createLegacyDemo({ renderer, scene }: Host) {
  const cut = createSequence(scene, false, true);
  // The first frame shows only the blade. Submit the hidden curls and their
  // cutout shadows with the final light rig and HDR target already bound.
  const before = scene.onBeforeRender;
  function prepare(...args: Parameters<T.Scene["onBeforeRender"]>) {
    scene.onBeforeRender = before;
    before.apply(scene, args);
    const [gl, , camera] = args;
    const shadows = new T.Group();
    cut.root.traverse((node) => {
      if (node instanceof T.Mesh && node.customDepthMaterial)
        shadows.add(new T.Mesh(node.geometry, node.customDepthMaterial));
    });
    gl.compile(scene, camera);
    gl.compile(shadows, camera, scene);
  }
  function dispose() {
    if (scene.onBeforeRender === prepare) scene.onBeforeRender = before;
    cut.root.traverse((node) => {
      if (node instanceof T.Mesh) node.customDepthMaterial?.dispose();
      if (node instanceof T.PointLight) node.dispose();
    });
    cut.dispose();
  }
  try {
    // Level the entire simulation in one rigid transform. Its signed distance
    // to the original raked plane is now world height, including landing rings.
    cut.root.rotation.x = -Math.atan(slope);
    const vertical = Math.cos(cut.root.rotation.x);
    cut.root.position.y = aboveLake(0, 0) * vertical;
    cut.root.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      const mat = object.material;
      if (!(mat instanceof T.ShaderMaterial)) return;
      studioWater(object, mat, vertical);
    });
    cut.initTextures(renderer);
    scene.onBeforeRender = prepare;
  } catch (error) {
    dispose();
    throw error;
  }
  // Include the longest-lived spray at maximum speed in the clip volume.
  // Frame the two sweeps rather than pulling back to fit every stray drop.
  const motion = new T.Box3(new T.Vector3(-10, 0, -11), new T.Vector3(11.5, 9, 10));
  const framing = new T.Box3(new T.Vector3(-6.09, 0, -3.47), new T.Vector3(6.29, 4.46, 3.47));
  const bounce = cut.sweeps.map(reflectedLight);
  let rate = 1;
  return {
    layout: { kind: "floating" as const, motion, framing, supportY: 0 },
    studioBounds: new T.Box3(new T.Vector3(-7, 0, -6.5), new T.Vector3(7, 5, 6.5)),
    homeOffset: new T.Vector3(.056, .137, 1),
    timeline: {
      duration: fullPeriod,
      advance: (t: number, dt: number) => (t + dt * rate) % fullPeriod,
    },
    set(values: Partial<Options & { playRate: number }>) {
      cut.set(values);
      if (typeof values.playRate === "number" && Number.isFinite(values.playRate))
        rate = T.MathUtils.clamp(values.playRate, .1, 2);
    },
    update(t: number) {
      cut.update(takeTime(t));
      for (const sample of bounce) sample();
    },
    dispose,
  };
}

// The gallery uses the same Quinn performance as the dragon variant. The lake
// sequence above remains available to the original standalone prop examples.
export { createDemo } from "./combo";
