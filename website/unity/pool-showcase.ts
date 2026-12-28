import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { SceneResources } from "./viewer";

export interface WaterShowcase {
  bounds: T.Box3;
  waterY: number;
  mountCharacter(): Promise<void>;
  update(time: number): void;
  dispose(): void;
}

// Small repeating, mip-filtered textures keep the liner readable under refraction.
// They are generated without a canvas so scene construction also works in Node.
function poolTextures() {
  const size = 256, tile = 64;
  const color = new Uint8Array(size * size * 4);
  const height = new Uint8Array(size * size * 4);
  const stone = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const edge = Math.min(x % tile, tile - 1 - x % tile, y % tile, tile - 1 - y % tile);
    const inside = T.MathUtils.smoothstep(edge, .35, 1.65);
    const cell = Math.floor(x / tile) + Math.floor(y / tile) * 4;
    const variation = ((cell * 13 + 7) % 11 - 5) * .6;
    const grain = ((x * 17 + y * 31 + x * y * 7) % 19 - 9) * .11;
    const tileColor = [171, 195, 193], grout = [151, 177, 176];
    for (let channel = 0; channel < 3; channel++) {
      color[i + channel] = Math.round(T.MathUtils.lerp(grout[channel], tileColor[channel] + variation, inside) + grain);
      height[i + channel] = Math.round(30 + 190 * inside);
      stone[i + channel] = [187, 184, 175][channel] + Math.round(grain * 1.5);
    }
    color[i + 3] = height[i + 3] = stone[i + 3] = 255;
  }
  const make = (pixels: Uint8Array, srgb: boolean) => {
    const texture = new T.DataTexture(pixels, size, size, T.RGBAFormat);
    texture.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  };
  return { liner: make(color, true), relief: make(height, false), stone: make(stone, true) };
}

function worldTileUV(geometry: T.BufferGeometry, offset: T.Vector3, repeatLength = 2.6) {
  const positions = geometry.getAttribute("position"), normals = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) + offset.x, y = positions.getY(i) + offset.y, z = positions.getZ(i) + offset.z;
    if (Math.abs(normals.getY(i)) > .5) uv.setXY(i, x / repeatLength, z / repeatLength);
    else if (Math.abs(normals.getX(i)) > .5) uv.setXY(i, z / repeatLength, y / repeatLength);
    else uv.setXY(i, x / repeatLength, y / repeatLength);
  }
  uv.needsUpdate = true;
}

function rectangle(path: T.Path, halfWidth: number, halfDepth: number, radius: number) {
  const x = halfWidth, z = halfDepth, r = Math.min(radius, x, z);
  path.moveTo(-x + r, -z);
  path.lineTo(x - r, -z);
  path.quadraticCurveTo(x, -z, x, -z + r);
  path.lineTo(x, z - r);
  path.quadraticCurveTo(x, z, x - r, z);
  path.lineTo(-x + r, z);
  path.quadraticCurveTo(-x, z, -x, z - r);
  path.lineTo(-x, -z + r);
  path.quadraticCurveTo(-x, -z, -x + r, -z);
  path.closePath();
}

function rimGeometry(width: number, depth: number, margin: number, height: number, bevel: boolean) {
  const shape = new T.Shape();
  rectangle(shape, width / 2 + margin, depth / 2 + margin, .12);
  const opening = new T.Path();
  rectangle(opening, width / 2, depth / 2, 0);
  shape.holes.push(opening);
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: height, steps: 1, curveSegments: 3,
    bevelEnabled: bevel, bevelSegments: 2, bevelSize: .035, bevelThickness: .025,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Refine the two imported pool studies without changing their water or interaction coordinates. */
export function createWaterShowcase(data: SceneResources): WaterShowcase | undefined {
  if (!/^Water_InteractionParticle2?$/.test(data.manifest.name)) return;
  const groundIndex = data.manifest.nodes.findIndex(node => node.name === "ground" && !node.mesh && node.parent < 0);
  const ground = data.nodes[groundIndex];
  let water: T.Mesh | undefined;
  let worldRing: T.Mesh | undefined;
  const props: T.Mesh[] = [];
  data.scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    if (object.name === "water") water = object;
    if (data.manifest.name === "Water_InteractionParticle2" && object.parent?.parent?.name === "Sphere" &&
        object.userData.unity?.particles?.settings.space === "World") worldRing = object;
    if (object.name === "Sphere" || object.name === "Cube") props.push(object);
  });
  if (!ground || !water || data.scene.userData.waterShowcase) return;
  data.scene.updateMatrixWorld(true);
  const waterBounds = new T.Box3().setFromObject(water);
  const dimensions = waterBounds.getSize(new T.Vector3()), center = waterBounds.getCenter(new T.Vector3());
  if (waterBounds.isEmpty() || ![...waterBounds.min.toArray(), ...waterBounds.max.toArray()].every(Number.isFinite) ||
      dimensions.x <= 0 || dimensions.z <= 0) return;

  const waterY = center.y, floorY = waterY - 1.45;
  // The second pool's baked vertices already include the sphere's X/Z position.
  // Cancel the emitter offset and keep the ring just above the surface, with a
  // small fraction of its vertical variation to avoid coincident depth.
  const ringTransform = worldRing && { position: worldRing.position.clone(), scaleY: worldRing.scale.y };
  if (worldRing?.parent) {
    worldRing.position.copy(worldRing.parent.worldToLocal(new T.Vector3(0, waterY, 0)));
    worldRing.scale.y = .01;
  }
  const width = dimensions.x, depth = dimensions.z, margin = .38;
  const textures = poolTextures();
  const liner = new T.MeshStandardMaterial({
    color: 0xffffff, map: textures.liner, bumpMap: textures.relief, bumpScale: .006,
    roughness: .66, metalness: .02, envMapIntensity: .45,
  });
  const stone = new T.MeshStandardMaterial({
    color: 0xffffff, map: textures.stone, roughness: .64, metalness: .02,
  });
  const shell = new T.MeshStandardMaterial({ color: 0x293136, roughness: .82, metalness: .04 });
  const ceramic = new T.MeshPhysicalMaterial({ color: 0xe7e2d8, roughness: .28, metalness: 0, clearcoat: .3, clearcoatRoughness: .24 });
  const amber = new T.MeshPhysicalMaterial({ color: 0xc69848, roughness: .27, metalness: .64, clearcoat: .18, clearcoatRoughness: .3 });
  const materials: T.Material[] = [liner, stone, shell, ceramic, amber];
  const geometries: T.BufferGeometry[] = [];
  const root = new T.Group();
  root.name = "Water showcase basin";
  root.position.set(center.x, 0, center.z);
  const add = (name: string, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number, tiled = false) => {
    geometries.push(geometry);
    if (tiled) worldTileUV(geometry, new T.Vector3(x + center.x, y, z + center.z));
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.waterPoolOccluder = true;
    root.add(mesh);
    return mesh;
  };

  // A closed slab and a single uninterrupted wall ring remove the old exposed ramp
  // and corner gaps. The small overhang belongs to the coping, not an open facade.
  add("Pool sealed foundation", new RoundedBoxGeometry(width + .83, .24, depth + .83, 2, .035), shell,
    0, floorY - .16, 0);
  const wallBottom = floorY - .08, wallTop = waterY + .10;
  add("Pool continuous outer shell", rimGeometry(width + .02, depth + .02, margin - .04, wallTop - wallBottom, false), shell,
    0, wallBottom, 0);
  add("Pool tiled floor", new T.BoxGeometry(width + .04, .04, depth + .04), liner,
    0, floorY - .02, 0, true);
  const wallHeight = wallTop - floorY + .02, wallCenter = floorY - .01 + wallHeight / 2;
  for (const side of [-1, 1]) {
    add(side < 0 ? "Pool inner west wall" : "Pool inner east wall", new T.BoxGeometry(.05, wallHeight, depth + .10), liner,
      side * (width / 2 + .025), wallCenter, 0, true);
    add(side < 0 ? "Pool inner south wall" : "Pool inner north wall", new T.BoxGeometry(width, wallHeight, .05), liner,
      0, wallCenter, side * (depth / 2 + .025), true);
  }
  add("Pool soft stone coping", rimGeometry(width, depth, margin, .10, true), stone,
    0, waterY + .08, 0, true);

  // A clean, extended deck on the far shore exposes real reflectable geometry.
  // Keep it out of the original basin's occlusion/closed-shell regression bounds.
  const bankDepth = 2.15, bankZ = -depth / 2 - margin - bankDepth / 2;
  const bankY = waterY + .18;
  const bankAdd = (name: string, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) => {
    const mesh = add(name,geometry,material,x,y,z);
    delete mesh.userData.waterPoolOccluder;
    mesh.userData.waterPoolBankOccluder = true;
    return mesh;
  };
  const deckBottom = floorY - .27;
  const deckHeight = bankY - .14 - deckBottom;
  bankAdd("Poolside deck foundation",new T.BoxGeometry(width + .76,deckHeight,bankDepth),shell,
    0,deckBottom + deckHeight / 2,bankZ);
  bankAdd("Poolside stone deck",new RoundedBoxGeometry(width + .76,.14,bankDepth,2,.045),stone,
    0,bankY - .07,bankZ);
  const teal = new T.MeshStandardMaterial({color:0x197b87,roughness:.38,metalness:.16});
  const warm = new T.MeshStandardMaterial({color:0xc7653a,roughness:.45,metalness:.08});
  materials.push(teal,warm);
  // Offset, low silhouettes keep the water the focus. No extra textures.
  bankAdd("Teal poolside pillar",new T.CylinderGeometry(.31,.39,1.48,24),teal,width*.26,bankY+.74,bankZ+.14);
  bankAdd("Terracotta poolside block",new RoundedBoxGeometry(.95,.64,.82,2,.075),warm,width*.37,bankY+.32,bankZ+.18);
  bankAdd("Ceramic poolside sphere",new T.SphereGeometry(.36,24,16),ceramic,width*.37,bankY+1,bankZ+.18);
  bankAdd("Poolside pale seat",new RoundedBoxGeometry(1.35,.42,.65,2,.06),stone,-width*.31,bankY+.21,bankZ+.14);

  const actorAnchor = new T.Vector3(-width*.16,bankY+.015,bankZ+.24);
  const originalProps = props.map(object => ({ object, material: object.material, geometry: object.geometry }));
  for (const object of props) {
    object.material = object.name === "Sphere" ? amber : ceramic;
    if (object.name !== "Cube") continue;
    object.geometry.computeBoundingBox();
    const box = object.geometry.boundingBox!, size = box.getSize(new T.Vector3()), pivot = box.getCenter(new T.Vector3());
    if (Math.min(size.x, size.y, size.z) <= 0) continue;
    const geometry = new RoundedBoxGeometry(size.x, size.y, size.z, 3, Math.min(size.x, size.y, size.z) * .075);
    geometry.translate(pivot.x, pivot.y, pivot.z);
    geometries.push(geometry);
    object.geometry = geometry;
  }

  const originalVisible = ground.visible;
  const hadMetadata = Object.prototype.hasOwnProperty.call(data.scene.userData, "waterShowcase");
  const originalMetadata = data.scene.userData.waterShowcase;
  ground.visible = false;
  data.scene.add(root);
  data.scene.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(root).union(waterBounds);
  for (const object of props) bounds.expandByObject(object);
  data.scene.userData.waterShowcase = { bounds, waterY, depth: waterY - floorY };
  let disposed = false;
  let actor: Awaited<ReturnType<typeof import("./pool-character").createPoolCharacter>> | undefined;
  return {
    bounds, waterY,
    async mountCharacter() {
      if (disposed || actor) return;
      try {
        const { createPoolCharacter } = await import("./pool-character");
        const next = await createPoolCharacter(root, actorAnchor, water!.layers.mask);
        if (disposed) { next.dispose(); return; }
        actor = next;
        data.scene.updateMatrixWorld(true);
        bounds.expandByObject(actor.holder);
      } catch (error) {
        // Do not block the original water lesson if a model asset cannot load.
        console.warn("Poolside Quinn unavailable",error);
      }
    },
    update(time) { actor?.update(time); },
    dispose() {
      if (disposed) return;
      disposed = true;
      actor?.dispose();
      root.removeFromParent();
      ground.visible = originalVisible;
      if (worldRing && ringTransform) {
        worldRing.position.copy(ringTransform.position);
        worldRing.scale.y = ringTransform.scaleY;
      }
      for (const original of originalProps) {
        original.object.material = original.material;
        original.object.geometry = original.geometry;
      }
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of Object.values(textures)) texture.dispose();
      if (hadMetadata) data.scene.userData.waterShowcase = originalMetadata;
      else delete data.scene.userData.waterShowcase;
    },
  };
}
