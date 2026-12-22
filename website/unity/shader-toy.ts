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
  const image = screenSky(offscreen, material);
  const subject = new T.Group();
  subject.name = program.name;
  const face = new T.MeshBasicMaterial({ map: image.texture, toneMapped: false, depthTest: false, depthWrite: false });
  const panel = new T.Mesh(new T.PlaneGeometry(2, 2), face);
  const screen = new T.Scene();
  const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  lens.position.z = 1;
  screen.add(panel);
  return {
    scene: screen, camera: lens, color: image.texture,
    subject,
    controls,
    material,
    source,
    render(renderer: T.WebGLRenderer) { renderer.render(screen, lens); },
    update(camera: T.Camera, renderer: T.WebGLRenderer, time: number, view: T.Vector3) {
      offscreen.userData.unityTime = time;
      image.update(camera, renderer);
      panel.scale.set(view.z,view.z,1);
      panel.position.set(2*view.x,2*view.y,0);
    },
    dispose() {
      image.dispose();
      panel.geometry.dispose();
      face.dispose();
    },
  };
}
