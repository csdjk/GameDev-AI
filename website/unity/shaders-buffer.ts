import * as T from "three";

const allocated = new WeakMap<T.ShaderMaterial, Map<string, T.DataTexture>>();

/** Supply a Unity StructuredBuffer as 32-bit words. Float, integer, and mixed-layout
 * records retain their original bit patterns and field offsets. The material owns its GPU texture. */
export function bindUnityBuffer(
  material: T.ShaderMaterial,
  name: string,
  data: Float32Array | Uint32Array,
  stride: number,
  count?: number,
) {
  const slot = material.uniforms["atlasData" + name];
  if (!slot) throw Error("Unknown Unity structured buffer " + name);
  const records = count ?? data.length / stride;
  if (
    !Number.isInteger(stride) ||
    stride < 1 ||
    !Number.isInteger(records) ||
    records < 0 ||
    records * stride > data.length
  )
    throw Error("Invalid record count or stride for " + name);
  const words = new Uint32Array(data.buffer, data.byteOffset, records * stride);
  const pixels = Math.max(1, Math.ceil(words.length / 4));
  const width = Math.min(2048, pixels),
    height = Math.ceil(pixels / width);
  let cache = allocated.get(material);
  if (!cache) {
    cache = new Map();
    allocated.set(material, cache);
    material.addEventListener("dispose", () => {
      cache!.forEach((texture) => texture.dispose());
      cache!.clear();
    });
  }
  let texture = cache.get(name);
  if (
    !texture ||
    texture.image.width !== width ||
    texture.image.height !== height
  ) {
    texture?.dispose();
    texture = new T.DataTexture(
      new Uint32Array(width * height * 4),
      width,
      height,
      T.RGBAIntegerFormat,
      T.UnsignedIntType,
    );
    texture.internalFormat = "RGBA32UI";
    texture.generateMipmaps = false;
    texture.minFilter = T.NearestFilter;
    texture.magFilter = T.NearestFilter;
    cache.set(name, texture);
  }
  (texture.image.data as Uint32Array).set(words);
  texture.needsUpdate = true;
  slot.value = texture;
  const size = material.uniforms["atlasCount" + name];
  if (size) size.value = records;
}
export function initialUnityBuffers(
  material: T.ShaderMaterial,
  buffers: Record<string, number>,
) {
  for (const [name, stride] of Object.entries(buffers)) {
    const record = new Float32Array(stride);
    if (name === "localToWorldBuffer" || name === "_GrassInfoBuffer") {
      record[0] = record[5] = record[10] = record[15] = 1;
      if (name === "_GrassInfoBuffer") {
        record[16] = 1;
        record[17] = 1;
      }
    }
    if (name === "positionBuffer") record[3] = 1;
    if (name === "_particleDataBuffer") record.fill(1, 3);
    // Ray-tracing records describe an independently supplied scene. An empty buffer scene
    // samples the same original sky path until the caller supplies traced mesh data.
    bindUnityBuffer(
      material,
      name,
      record,
      stride,
      /^_(?:MeshObjects|Vertices|Indices|Materials)$/.test(name) ? 0 : 1,
    );
  }
}
