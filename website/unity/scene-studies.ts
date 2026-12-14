import * as T from "three";
import { slider } from "./behaviors/types";

// Use a shared source pose. Collapse vertices within a spatial cell and
// discard triangles whose corners resolve to the same representative.
function simplify(source: T.BufferGeometry, resolution: number) {
  const pos = source.getAttribute("position");
  const box = new T.Box3().setFromBufferAttribute(pos as T.BufferAttribute);
  const size = box.getSize(new T.Vector3());
  const scale = resolution / Math.max(size.x, size.y, size.z);
  const cell = new T.Vector3(), lookup = new Map<number, number>();
  const stride = resolution + 1;
  const remap = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    cell.fromBufferAttribute(pos, i).sub(box.min).multiplyScalar(scale).floor();
    const key = (cell.x * stride + cell.y) * stride + cell.z;
    if (!lookup.has(key)) lookup.set(key, i);
    remap[i] = lookup.get(key)!;
  }
  const indices: number[] = [];
  const corner = (i: number) => remap[source.index ? source.index.getX(i) : i];
  for (let i = 0, n = source.index?.count ?? pos.count; i < n; i += 3) {
    const a = corner(i), b = corner(i+1), c = corner(i+2);
    if (a !== b && b !== c && a !== c) indices.push(a,b,c);
  }
  const reduced = source.clone();
  reduced.setIndex(indices);
  reduced.computeVertexNormals();
  return reduced;
}

export function lodStudy(scene: T.Scene, draw: () => void) {
  const models: T.Mesh[] = [];
  scene.traverse(o => { if (o instanceof T.Mesh && o.userData.galleryCharacter) models.push(o); });
  if (!models.length) throw Error("LOD study requires a character mesh");
  const levels = models.map(m => [simplify(m.geometry,22), simplify(m.geometry,48), m.geometry]);
  const surfaces = models.flatMap(m => Array.isArray(m.material) ? m.material : [m.material]);
  return {
    controls: [
      slider("Mesh detail","网格细节",2,0,2,1,v => {
        models.forEach((m,i) => m.geometry = levels[i][Math.round(v)]);
        draw();
      }),
      slider("Wireframe","显示线框",0,0,1,1,v => {
        for (const m of surfaces) if ("wireframe" in m) m.wireframe = !!v;
        draw();
      }),
    ],
    dispose() {
      models.forEach((m,i) => {
        const [low,mid,original] = levels[i];
        m.geometry = original;
        low.dispose(); mid.dispose();
      });
    },
  };
}

export function cornellStudy(scene: T.Scene, box: T.Box3, draw: () => void) {
  const lamp = new T.PointLight(0xffefda, 0);
  const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  lamp.position.copy(center);
  lamp.position.y += .35 * size.y;
  scene.add(lamp);
  return {
    controls: [
      slider("Ceiling light","顶灯强度",0,0,3,.02,v => {
        lamp.intensity = size.y * size.y * v; draw();
      }),
      slider("Light offset","顶灯横向位置",0,-.45,.45,.01,v => {
        lamp.position.x = center.x + v * size.x; draw();
      }),
    ],
    dispose() { lamp.removeFromParent(); lamp.dispose(); },
  };
}
