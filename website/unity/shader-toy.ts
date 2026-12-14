import * as T from "three";
import { studyUniforms } from "./study-uniforms";
import { createUnityShaderMaterial } from "./shaders";
import { screenSky } from "./shaders-camera";
import type { Item, Program } from "./index-types";
import type { SceneResources } from "./viewer";

/** These studies assign the effect to RenderSettings.skybox, not a visible scene mesh. */
export function shaderToyProgram(
  item: Item,
  programs: ReadonlyMap<string, Program>,
) {
  if (item.group !== "ShaderToy") return undefined;
  if (item.kind === "shader") return item;
  if (item.kind === "scene") {
    return item.programs
      .map((id) => programs.get(id))
      .find((p) => p?.group === item.group && p.name === item.name);
  }
}

export async function shaderToyDisplay(
  program: Program,
  resources?: SceneResources,
) {
  const source = resources?.manifest.materials.find(
    (m) => m.shaderGuid === program.id,
  );
  const material = await createUnityShaderMaterial(
    source ?? { shaderGuid: program.id },
    resources?.textures ?? new Map(),
  );
  if (!material)
    throw new Error("Could not load the " + program.name + " screen shader.");
  // Run the authored clip-space program on an independent quad. Its fragment coordinates and
  // resolution must describe the image itself, not the projected silhouette of a studio mesh.
  const controls=studyUniforms(material,program.name);
  const offscreen = new T.Scene();
  const image = screenSky(offscreen, material, 16 / 9);
  const subject = new T.Group();
  subject.name = program.name;
  subject.rotation.y = 0.43;
  const trim = new T.MeshStandardMaterial({
    color: 0x353b40,
    metalness: 0.7,
    roughness: 0.34,
  });
  const bezel = new T.Mesh(new T.BoxGeometry(3.05, 1.74, 0.068), trim);
  bezel.position.y = 1.075;
  const face = new T.MeshBasicMaterial({
    map: image.texture,
    toneMapped: false,
  });
  const panel = new T.Mesh(new T.PlaneGeometry(3, (3 * 9) / 16), face);
  panel.position.set(0, bezel.position.y, 0.035);
  const stem = new T.Mesh(new T.BoxGeometry(0.16, 0.22, 0.11), trim);
  stem.position.y = 0.113;
  const foot = new T.Mesh(new T.BoxGeometry(0.79, 0.055, 0.42), trim);
  foot.position.y = 0.028;
  subject.add(bezel, panel, stem, foot);
  return {
    subject,
    controls,
    material,
    source,
    update(camera: T.Camera, renderer: T.WebGLRenderer, time: number) {
      offscreen.userData.unityTime = time;
      image.update(camera, renderer);
    },
    dispose() {
      image.dispose();
      for (const part of [bezel, panel, stem, foot]) part.geometry.dispose();
      face.dispose();
      trim.dispose();
    },
  };
}
