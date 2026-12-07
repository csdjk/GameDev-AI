import * as T from "three";

export function referenceCamera(authored: T.Camera | null, bounds: T.Box3) {
  if (authored instanceof T.PerspectiveCamera || authored instanceof T.OrthographicCamera) {
    const camera = authored.clone();
    authored.updateWorldMatrix(true, false);
    authored.matrixWorld.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld();
    const direction = camera.getWorldDirection(new T.Vector3());
    const depth = bounds.getCenter(new T.Vector3()).sub(camera.position).dot(direction);
    const target = camera.position.clone().addScaledVector(direction, depth > 0.001 ? depth : 1);
    return { camera, target };
  }
  // Same fallback as UnitySceneExport.Reference for scenes without an enabled camera.
  const target = bounds.getCenter(new T.Vector3());
  const distance = Math.max(1, bounds.getSize(new T.Vector3()).length() * 0.5) * 2.4;
  const camera = new T.PerspectiveCamera(60, 16 / 9, Math.max(0.01, distance / 5000), Math.max(100, distance * 8));
  camera.position.copy(target).addScaledVector(new T.Vector3(0.6, 0.45, 1).normalize(), distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return { camera, target };
}
