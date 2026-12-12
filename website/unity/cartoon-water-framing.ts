import * as T from "three";
import type { UnityNode } from "../unity-assets/types";

function worldVertices(mesh: T.Mesh) {
  const positions = mesh.geometry.getAttribute("position");
  if (!positions || positions.itemSize < 3) return [];
  return Array.from({ length: positions.count }, (_, index) =>
    new T.Vector3().fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld));
}

function floatingBounds(mesh: T.Mesh, points: T.Vector3[]) {
  const bounds = new T.Box3().setFromPoints(points);
  // WaterBob writes the imported parent node's local Y. Reconstruct its authored
  // baseline so resizing at different phases does not change the camera envelope.
  for (let owner: T.Object3D | null = mesh.parent; owner; owner = owner.parent) {
    const node = owner.userData.unity as UnityNode | undefined;
    const bob = node?.behaviours?.find(value => value.enabled && value.type === "WaterBob");
    if (!bob) continue;
    const value = Number(bob.properties.find(property => property.name === "height")?.value ?? .1);
    const height = Number.isFinite(value) ? Math.abs(value) : .1;
    const axis = owner.parent
      ? new T.Vector3().setFromMatrixColumn(owner.parent.matrixWorld, 1)
      : new T.Vector3(0, 1, 0);
    const baseline = node!.position[1];
    if (Number.isFinite(baseline))
      bounds.translate(axis.clone().multiplyScalar(baseline - owner.position.y));
    const travel = axis.multiplyScalar(height);
    travel.set(Math.abs(travel.x), Math.abs(travel.y), Math.abs(travel.z));
    bounds.min.sub(travel);
    bounds.max.add(travel);
    return bounds;
  }
  return mesh.name === "Log" ? bounds : undefined;
}

/**
 * Frame the finite pond opening, not the much larger sand mesh or hidden water
 * quad. Geometry, material, visibility, depth and picking stay unchanged.
 */
function pondFraming(scene: T.Scene): { bounds: T.Box3; points: T.Vector3[] } | undefined {
  const meshes: T.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverseVisible(object => {
    if (object instanceof T.Mesh) meshes.push(object);
  });
  const water = meshes.find(mesh => mesh.name === "water");
  const shore = meshes.find(mesh => mesh.name === "Shoreline");
  if (!water || !shore) return;
  const waterPoints = worldVertices(water), shorePoints = worldVertices(shore);
  const waterBounds = new T.Box3().setFromPoints(waterPoints);
  if (waterBounds.isEmpty() || shorePoints.length < 3) return;
  const waterSize = waterBounds.getSize(new T.Vector3());
  if (waterSize.x <= 0 || waterSize.z <= 0 ||
      waterSize.y > Math.max(waterSize.x, waterSize.z) * 1e-4) return;
  const waterY = (waterBounds.min.y + waterBounds.max.y) * .5;
  const epsilon = Math.max(1e-7, Math.max(waterSize.x, waterSize.z) * 1e-7);
  const shoreline = new T.Box3(), crossing = new T.Vector3();
  const waterline: T.Vector3[] = [];
  const include = (point: T.Vector3) => {
    shoreline.expandByPoint(point);
    waterline.push(point.clone());
  };
  const index = shore.geometry.index;
  const count = index?.count ?? shorePoints.length;
  const vertex = (at: number) => shorePoints[index ? index.getX(at) : at];
  const edge = (a: T.Vector3, b: T.Vector3) => {
    if (Math.abs(a.y - waterY) <= epsilon) include(a);
    if (Math.abs(b.y - waterY) <= epsilon) include(b);
    if ((a.y < waterY) === (b.y < waterY)) return;
    crossing.copy(a).lerp(b, (waterY - a.y) / (b.y - a.y));
    include(crossing);
  };
  for (let i = 0; i + 2 < count; i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
    edge(a, b); edge(b, c); edge(c, a);
  }
  if (shoreline.isEmpty() ||
      ![...shoreline.min.toArray(), ...shoreline.max.toArray()].every(Number.isFinite)) return;
  const span = shoreline.getSize(new T.Vector3());
  if (span.x <= epsilon || span.z <= epsilon) return;
  const bounds = shoreline.clone();
  // Nine percent of the opening on each side leaves a readable, finite bank.
  bounds.min.x -= span.x * .09;
  bounds.max.x += span.x * .09;
  bounds.min.z -= span.z * .09;
  bounds.max.z += span.z * .09;
  for (const point of shorePoints) {
    if (point.x >= bounds.min.x && point.x <= bounds.max.x &&
        point.z >= bounds.min.z && point.z <= bounds.max.z)
      bounds.expandByPoint(point);
  }
  // The water opening is rounded. Fit its actual contour and finite bank rather
  // than the empty corners of an XZ box, especially the hidden pond-floor corners.
  // The box still includes that floor for grounding and clipping calculations.
  const center = shoreline.getCenter(new T.Vector3()), bankHeight = bounds.max.y;
  const points = waterline.flatMap(point => [
    point,
    new T.Vector3(center.x + (point.x - center.x) * 1.18, bankHeight,
      center.z + (point.z - center.z) * 1.18),
  ]);
  for (const mesh of meshes) {
    if (mesh === water || mesh === shore) continue;
    const floating = floatingBounds(mesh, worldVertices(mesh));
    if (!floating) continue;
    bounds.union(floating);
    for (const x of [floating.min.x, floating.max.x])
      for (const y of [floating.min.y, floating.max.y])
        for (const z of [floating.min.z, floating.max.z])
          points.push(new T.Vector3(x, y, z));
  }
  return { bounds, points };
}

/** World envelope for ground placement and depth, including the submerged floor. */
export function cartoonWaterFraming(scene: T.Scene): T.Box3 | undefined {
  return pondFraming(scene)?.bounds;
}

/** Visible shoreline, modest bank and full prop motion envelope for projected fit. */
export function cartoonWaterFramingPoints(scene: T.Scene): T.Vector3[] | undefined {
  return pondFraming(scene)?.points;
}
