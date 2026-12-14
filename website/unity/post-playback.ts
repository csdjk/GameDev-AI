import * as T from "three";
import type { Edit } from "./material-inputs";

// Sample the visible receivers, so a large floor or an empty sky does not dominate the scan.
export function visibleScanRange(scene: T.Scene, camera: T.Camera) {
  const meshes: T.Mesh[] = [];
  function addReceiver(object: T.Object3D) {
    if (object instanceof T.Mesh && object.layers.test(camera.layers) &&
        (Array.isArray(object.material) ? object.material : [object.material]).some(m => m.depthWrite))
      meshes.push(object);
  }
  scene.traverseVisible(addReceiver);
  // The camera depth pass restores authored floors that are hidden in the beauty pass.
  for (const floor of (scene.userData.unityReplacedFloors ?? []) as T.Object3D[])
    if (!floor.visible) floor.traverse(addReceiver);
  const ray = new T.Raycaster(), xy = new T.Vector2(), position = new T.Vector3();
  const previous = new T.Matrix4(), current = new T.Matrix4();
  const result: [number, number] = [.02, .8];
  return () => {
    camera.updateWorldMatrix(true, false);
    current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (previous.equals(current)) return result;
    previous.copy(current);
    scene.updateMatrixWorld(true);
    ray.layers.mask = camera.layers.mask;
    const depths: number[] = [];
    const projection = camera as T.PerspectiveCamera;
    function sample(x: number, y: number) {
      ray.setFromCamera(xy.set(x, y), camera);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) return;
      const z = -position.copy(hit.point).applyMatrix4(camera.matrixWorldInverse).z;
      if (z >= projection.near && z <= projection.far) depths.push(z / projection.far);
    }
    for (const y of [-.85, -.45, 0, .45, .85])
      for (const x of [-.8, -.4, 0, .4, .8]) sample(x, y);
    for (const mesh of meshes) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const center = position.copy(mesh.geometry.boundingSphere!.center).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.abs(center.x) < 1 && Math.abs(center.y) < 1 && Math.abs(center.z) <= 1) sample(center.x, center.y);
    }
    if (depths.length) {
      depths.sort((a, b) => a - b);
      const near = depths[Math.floor((depths.length - 1) * .08)];
      const far = depths[Math.ceil((depths.length - 1) * .90)];
      const padding = Math.max(.0001, (far - near) * .09, near * .025);
      result[0] = Math.max(.0006, near - padding);
      result[1] = Math.min(.95, Math.max(result[0] + .0001, far + padding));
    }
    return result;
  };
}

export function parameterSweep(
  field: Edit,
  write: (value: number) => void,
  range: () => [number, number],
  readTime: () => number,
  repeat: "scan" | "aperture",
) {
  // Start with enough of the scene visible to identify it. A tap still
  // restarts the aperture at its smallest radius.
  let start = 0, offset = repeat === "aperture" ? .165 : 0, last = NaN;
  const phaseAt = (time: number) => (offset + Math.max(0, time - start) / (repeat === "scan" ? 3.5 : 4.6)) % 1;
  function update() {
    const now = readTime();
    if (now === last) return;
    last = now;
    const [from, to] = range();
    const phase = phaseAt(now);
    const fraction = repeat === "scan" ? phase : .5 - .5 * Math.cos(2 * Math.PI * phase);
    write(T.MathUtils.lerp(from, to, fraction));
  }
  return {
    update,
    restart() {
      start = readTime();
      offset = 0;
      last = NaN;
      update();
    },
    resume() {
      const now = readTime();
      const [from, to] = range();
      const fraction = T.MathUtils.clamp(((field.read?.() ?? field.value) - from) / (to - from || 1), 0, 1);
      let phase = fraction;
      if (repeat === "aperture") {
        phase = Math.acos(1 - 2 * fraction) / (Math.PI * 2);
        if (phaseAt(now) > .5) phase = 1 - phase;
      }
      offset = phase;
      start = now;
    },
  };
}
