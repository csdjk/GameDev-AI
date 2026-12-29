import * as T from "three";
import { loadQuinnRig } from "../../skills/instanced-grass/src/companions";
import { meadowModelSources } from "../catalog/meadow-models";
import type { SceneResources } from "./viewer";
import type { UnitySceneManifest } from "../unity-assets/types";

// Preserve node indices for the command buffer, without loading the three
// placeholder meshes or publishing their colors as editable glass inputs.
export function glassManifest(archive: UnitySceneManifest): UnitySceneManifest {
  const samples = new Set<string>();
  const nodes = archive.nodes.map(node => {
    if (node.name !== "SceneCapsule") return node;
    for (const id of node.materials) samples.add(id);
    return { ...node, mesh: "", materials: [] };
  });
  for (const node of nodes) for (const id of node.materials) samples.delete(id);
  const materials = archive.materials.filter(m => !samples.has(m.id));
  return { ...archive, nodes, materials };
}

/** Replace the source scene's test shapes only for the interactive gallery. */
export async function mountGlassSubject({ scene, nodes }: SceneResources) {
  const pane = nodes.find(node => node.name === "_RefractiveGlass");
  if (!pane) throw Error("Missing refractive pane");
  const sources = await meadowModelSources();
  const asset = await loadQuinnRig(sources.quinnModel, {
    sun: { value: new T.Vector3(.43,.195,-1).normalize() },
    solarTint: { value: new T.Color() }, daylight: { value: new T.Vector2(1,1) },
    fireLight: { value: 0 }, fireCenter: { value: new T.Vector4(0,0,0,0) },
    bladeLight: { value: new T.Vector4(0,0,0,0) }, emberColor: { value: new T.Color() },
  }, sources.quinn);
  const clip = T.AnimationClip.findByName(asset.animations, "Idle");
  if (!clip) {
    asset.dispose();
    throw Error("Missing Quinn Idle clip");
  }
  const { actor } = asset;
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(clip).play();
  mixer.setTime(0);
  actor.updateMatrixWorld(true);
  const pose = new T.Box3().setFromObject(actor,true);
  const center = pose.getCenter(new T.Vector3());
  const scale = 2.52 / (pose.max.y-pose.min.y);
  actor.scale.multiplyScalar(scale);
  actor.position.sub(new T.Vector3(center.x,pose.min.y,center.z).multiplyScalar(scale));
  actor.traverse(node => {
    if (node instanceof T.Mesh && !node.userData.quinnOutline) node.castShadow = node.receiveShadow = true;
  });
  const holder = new T.Group();
  holder.position.set(.59,0,pane.position.z-.223);
  holder.rotation.y = -1.46;
  holder.add(actor);

  const originalScale = pane.scale.clone(), originalPosition = pane.position.clone();
  pane.scale.set(.081,1.13,2.18);
  pane.position.y = 1.15;

  const rim = new T.PointLight(0x186dff,1.74,3.5);
  rim.position.set(1.04,1.58,pane.position.z+1.12);
  const warm = new T.PointLight(0xff5222,1.73,3.6);
  warm.position.set(.73,1.16,pane.position.z-1.16);
  scene.add(holder,rim,warm);
  // Frame the full idle pose and the glass together, including drag travel.
  const bounds = new T.Box3(
    new T.Vector3(-.42,0,pane.position.z-1.56),
    new T.Vector3(1.11,2.58,pane.position.z+1.56),
  );
  scene.userData.showcaseBounds = bounds;
  // Fit the pose and the sliding pane as separate volumes. The upper
  // corners of the pane's full travel are well below the head.
  const points: T.Vector3[] = [];
  for (const x of [.15,1.05]) for (const y of [0,2.56]) for (const z of [-.59,.59])
    points.push(new T.Vector3(x,y,holder.position.z+z));
  for (const x of [-.42,-.02]) for (const y of [.19,2.06]) for (const z of [-1.56,1.56])
    points.push(new T.Vector3(x,y,pane.position.z+z));
  scene.userData.showcasePoints = points;
  scene.userData.showcaseDirection = new T.Vector3(-1,.13,.278);
  return {
    groundY: 0,
    update(time: number) { if (mixer.time !== time) mixer.setTime(time); },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
      scene.remove(holder,rim,warm);
      asset.dispose();
      pane.position.copy(originalPosition);
      pane.scale.copy(originalScale);
      delete scene.userData.showcaseBounds;
      delete scene.userData.showcasePoints;
      delete scene.userData.showcaseDirection;
    },
  };
}
