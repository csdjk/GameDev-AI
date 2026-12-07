import * as T from "three";

/** Pool files use Three.js handedness, typed vertex channels, and one indexed range per Unity submesh. */
export function readUnityMesh(buffer: ArrayBuffer): T.BufferGeometry {
  const v = new DataView(buffer);
  if (v.byteLength < 16 || v.getUint32(0) !== 0x55334d31)
    throw Error("Invalid Unity mesh pool file");
  const count = v.getUint32(4, true),
    flags = v.getUint32(8, true),
    groups = v.getUint32(12, true);
  const geo = new T.BufferGeometry();
  let offset = 16;
  function floats(name: string, n: number) {
    const array = new Float32Array(buffer, offset, count * n);
    geo.setAttribute(name, new T.BufferAttribute(array, n));
    offset += array.byteLength;
  }
  floats("position", 3);
  if (flags & 1) floats("normal", 3);
  if (flags & 2) floats("tangent", 4);
  if (flags & 4) {
    geo.setAttribute(
      "color",
      new T.BufferAttribute(new Uint8Array(buffer, offset, count * 4), 4, true),
    );
    offset += count * 4;
  }
  for (let i = 0; i < 4; i++)
    if (flags & (8 << i))
      floats(i ? "uv" + i : "uv", 2 + ((flags >> (12 + i * 2)) & 3));
  const parts: Uint32Array[] = [];
  let n = 0;
  const topology: number[] = [];
  for (let i = 0; i < groups; i++) {
    topology.push(v.getUint32(offset, true));
    const size = v.getUint32(offset + 4, true);
    offset += 8;
    const indices = new Uint32Array(buffer, offset, size);
    parts.push(indices);
    geo.addGroup(n, size, i);
    offset += indices.byteLength;
    n += size;
  }
  if (offset !== buffer.byteLength) throw Error("Unexpected Unity mesh length");
  const combined = new Uint32Array(n);
  let head = 0;
  for (const part of parts) {
    combined.set(part, head);
    head += part.length;
  }
  geo.setIndex(new T.BufferAttribute(combined, 1));
  if (!geo.getAttribute("normal") && topology.every((t) => t === 0))
    geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.userData.topology = topology;
  return geo;
}
