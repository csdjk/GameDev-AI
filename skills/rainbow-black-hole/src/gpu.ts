/// <reference types="@webgpu/types" />
// Uses geometry and shader formulas adapted from Rainbow Black Hole,
// © 2026 00GameDevs (@00vchannel), MIT. See ../LICENSE.
// https://00gamedevs.com/en/effects/rainbow-black-hole/
import * as T from "three";
import { shaders } from "./wgsl";
import type { BlackHole, createLens } from "./layers";

const screen = `
struct Interpolants { @builtin(position) clip: vec4f, @location(0) vUv: vec2f }
@vertex fn vertex(@builtin(vertex_index) id: u32) -> Interpolants {
  let uv = vec2f(f32((id << 1u) & 2u), f32(id & 2u));
  return Interpolants(vec4f(uv * 2.0 - vec2f(1), 0, 1), uv);
}
`;
const backdrop =
  screen +
  `
@group(0) @binding(0) var studio: texture_2d<f32>;
@group(0) @binding(1) var depth: texture_2d<f32>;
struct Background { @location(0) color: vec4f, @builtin(frag_depth) z: f32 }
@fragment fn fragment(i: Interpolants) -> Background {
  let p = vec2i(i.clip.xy);
  let x = textureLoad(studio,p,0).rgb;
  let d = textureLoad(depth,p,0).rg;
  return Background(vec4f(x*x/max(vec3f(0.001),vec3f(1)-x*x),1), d.x+d.y/255.0);
}
`;
const lensOutput =
  screen +
  `
fn sampleFrame(uv:vec2f) -> vec4f {
  return textureSampleLevel(image,bilinear,vec2f(uv.x,1.0-uv.y),0);
}
@fragment fn fragment(i: Interpolants) -> @location(0) vec4f {
  let c = max(lens(i).rgb,vec3f(0));
  return vec4f(sqrt(c/(c+vec3f(1))),1);
}
`;
export function shaderSource(name: string) {
  return (
    `diagnostic(off, derivative_uniformity);
 @group(0) @binding(0) var<uniform> params: Params;
 @group(0) @binding(1) var image: texture_2d<f32>;
 @group(0) @binding(2) var bilinear: sampler;
 fn square(v:f32) -> f32 { return v*v; }
 ` +
    shaders[name].code +
    (name === "Lens" ? lensOutput : "")
  );
}

function brushTexture(device: GPUDevice, texture: T.DataTexture) {
  // Match the periodic, trilinearly sampled noise on the WebGL path.
  let { width, height } = texture.image;
  let pixels = new Uint8Array(texture.image.data as Uint8Array);
  const mipLevelCount = 1 + Math.log2(width);
  const brush = device.createTexture({
    size: [width, height],
    mipLevelCount,
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  for (let mipLevel = 0; mipLevel < mipLevelCount; mipLevel++) {
    device.queue.writeTexture(
      { texture: brush, mipLevel },
      pixels,
      { bytesPerRow: width * 4 },
      [width, height],
    );
    if (width === 1) break;
    const next = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 2)
      for (let x = 0; x < width; x += 2)
        for (let k = 0; k < 4; k++) {
          const p = (y * width + x) * 4 + k,
            q = p + width * 4;
          next[y * width + x * 2 + k] =
            (pixels[p] + pixels[p + 4] + pixels[q] + pixels[q + 4] + 2) >> 2;
        }
    pixels = next;
    width /= 2;
    height /= 2;
  }
  return brush;
}

type Layer = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
function parameters(
  device: GPUDevice,
  name: string,
  uniforms: Record<string, T.IUniform>,
  mesh?: Layer,
) {
  const keys = shaders[name].uniforms;
  // Four mat4s, three padded columns for the normal matrix, then camera position.
  const offset = mesh ? 80 : 0;
  const data = new Float32Array(offset + keys.length * 4);
  const buffer = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  return {
    buffer,
    update(camera: T.Camera) {
      if (mesh) {
        mesh.modelViewMatrix.multiplyMatrices(
          camera.matrixWorldInverse,
          mesh.matrixWorld,
        );
        mesh.normalMatrix.getNormalMatrix(mesh.modelViewMatrix);
        camera.projectionMatrix.toArray(data, 0);
        camera.matrixWorldInverse.toArray(data, 16);
        mesh.matrixWorld.toArray(data, 32);
        mesh.modelViewMatrix.toArray(data, 48);
        for (let i = 0; i < 9; i++)
          data[64 + i + Math.floor(i / 3)] = mesh.normalMatrix.elements[i];
        camera.position.toArray(data, 76);
      }
      for (let i = 0; i < keys.length; i++) {
        const value = uniforms[keys[i]].value,
          slot = offset + i * 4;
        if (typeof value === "number") data[slot] = value;
        else value.toArray(data, slot);
      }
      device.queue.writeBuffer(buffer, 0, data);
    },
  };
}
function upload(
  device: GPUDevice,
  attr: T.BufferAttribute,
  usage: GPUBufferUsageFlags,
) {
  const a = attr.array;
  const buffer = device.createBuffer({
    size: Math.ceil(a.byteLength / 4) * 4,
    usage,
    mappedAtCreation: true,
  });
  new Uint8Array(buffer.getMappedRange()).set(
    new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
  );
  buffer.unmap();
  return buffer;
}
const hdr: GPUTextureFormat = "rgba16float";
const depthFormat: GPUTextureFormat = "depth24plus";
export async function createGPU(
  device: GPUDevice,
  fx: BlackHole,
  lens: ReturnType<typeof createLens>,
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgpu");
  if (!context) throw Error("WebGPU canvas unavailable");
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });
  const brush = brushTexture(device, fx.brushTexture);
  const sampler = device.createSampler({
    addressModeU: "repeat",
    addressModeV: "repeat",
    minFilter: "linear",
    magFilter: "linear",
    mipmapFilter: "linear",
  });
  const linear = device.createSampler({
    minFilter: "linear",
    magFilter: "linear",
  });
  const layout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: {},
      },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [layout],
  });
  function bind(buffer: GPUBuffer, texture: GPUTexture, filter: GPUSampler) {
    return device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: filter },
      ],
    });
  }
  const meshes: Layer[] = [];
  fx.group.traverse((o) => {
    if (o instanceof T.Mesh) meshes.push(o as Layer);
  });
  meshes.sort(
    (a, b) =>
      Number(a.material.transparent) - Number(b.material.transparent) ||
      a.renderOrder - b.renderOrder ||
      a.id - b.id,
  );
  const buffers: GPUBuffer[] = [];
  const jobs = meshes.map(async (mesh) => {
    const geo = mesh.geometry,
      mat = mesh.material,
      name = mat.name;
    const module = device.createShaderModule({
      label: name,
      code: shaderSource(name),
    });
    const vertices: GPUBuffer[] = [];
    const inputs = shaders[name].attributes.map(
      (key, shaderLocation): GPUVertexBufferLayout => {
        const attr = geo.attributes[key] as T.BufferAttribute;
        vertices.push(upload(device, attr, GPUBufferUsage.VERTEX));
        return {
          stepMode:
            attr instanceof T.InstancedBufferAttribute ? "instance" : "vertex",
          arrayStride: attr.itemSize * 4,
          attributes: [
            {
              shaderLocation,
              offset: 0,
              format: (attr.itemSize === 1
                ? "float32"
                : "float32x" + attr.itemSize) as GPUVertexFormat,
            },
          ],
        };
      },
    );
    const index = geo.index
      ? upload(device, geo.index, GPUBufferUsage.INDEX)
      : null;
    const count = mesh instanceof T.InstancedMesh ? mesh.count : 1;
    const params = parameters(device, name, mat.uniforms, mesh);
    buffers.push(...vertices, params.buffer);
    if (index) buffers.push(index);
    const group = bind(params.buffer, brush, sampler);
    const dest: GPUBlendFactor =
      mat.blending === T.AdditiveBlending ? "one" : "one-minus-src-alpha";
    const blend: GPUBlendState | undefined = mat.transparent
      ? {
          color: { srcFactor: "src-alpha", dstFactor: dest },
          alpha: { srcFactor: "one", dstFactor: dest },
        }
      : undefined;
    const pipeline = await device.createRenderPipelineAsync({
      label: name,
      layout: pipelineLayout,
      vertex: { module, buffers: inputs },
      fragment: { module, targets: [{ format: hdr, blend }] },
      primitive: { cullMode: mat.side === T.DoubleSide ? "none" : "back" },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: mat.depthWrite,
        depthCompare: mat.depthTest ? "less-equal" : "always",
      },
    });
    return (pass: GPURenderPassEncoder, camera: T.Camera) => {
      if (!mesh.visible || !mesh.parent!.visible) return;
      params.update(camera);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      vertices.forEach((buffer, i) => pass.setVertexBuffer(i, buffer));
      if (index && geo.index) {
        pass.setIndexBuffer(
          index,
          geo.index.array instanceof Uint32Array ? "uint32" : "uint16",
        );
        pass.drawIndexed(geo.index.count, count);
      } else pass.draw(geo.attributes.position.count, count);
    };
  });
  const bg = device.createShaderModule({ code: backdrop });
  const optical = device.createShaderModule({
    label: "Lens",
    code: shaderSource("Lens"),
  });
  const [layers, background, present] = await Promise.all([
    Promise.all(jobs),
    device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module: bg },
      fragment: { module: bg, targets: [{ format: hdr }] },
      depthStencil: {
        format: depthFormat,
        depthWriteEnabled: true,
        depthCompare: "always",
      },
    }),
    device.createRenderPipelineAsync({
      layout: pipelineLayout,
      vertex: { module: optical },
      fragment: { module: optical, targets: [{ format }] },
    }),
  ]);
  const lensParams = parameters(device, "Lens", lens.uniforms);
  buffers.push(lensParams.buffer);
  function targets(w: number, h: number) {
    canvas.width = w;
    canvas.height = h;
    const make = (format: GPUTextureFormat, usage: number) =>
      device.createTexture({
        size: [w, h],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | usage,
      });
    const frame = make(hdr, GPUTextureUsage.TEXTURE_BINDING),
      z = make(depthFormat, 0);
    const inputs = [0, 1].map(() =>
      make(
        "rgba8unorm",
        GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
      ),
    );
    const studio = device.createBindGroup({
      layout: background.getBindGroupLayout(0),
      entries: inputs.map((tex, binding) => ({
        binding,
        resource: tex.createView(),
      })),
    });
    return {
      frame: frame.createView(),
      depth: z.createView(),
      inputs,
      studio,
      source: bind(lensParams.buffer, frame, linear),
      dispose() {
        for (const tex of [frame, z, ...inputs]) tex.destroy();
      },
    };
  }
  let rt: ReturnType<typeof targets> | undefined;
  return {
    canvas,
    render(
      camera: T.Camera,
      w: number,
      h: number,
      capture: (depth: boolean) => HTMLCanvasElement,
    ) {
      if (!rt || canvas.width !== w || canvas.height !== h) {
        rt?.dispose();
        rt = targets(w, h);
      }
      for (const [i, texture] of rt.inputs.entries()) {
        const source = capture(i === 1);
        device.queue.copyExternalImageToTexture(
          { source, origin: [0, source.height - h] },
          { texture },
          [w, h],
        );
      }
      fx.group.updateWorldMatrix(true, true);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: rt.frame, loadOp: "clear", storeOp: "store" },
        ],
        depthStencilAttachment: {
          view: rt.depth,
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: "discard",
        },
      });
      pass.setPipeline(background);
      pass.setBindGroup(0, rt.studio);
      pass.draw(3);
      for (const draw of layers) draw(pass, camera);
      pass.end();
      lensParams.update(camera);
      const output = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      output.setPipeline(present);
      output.setBindGroup(0, rt.source);
      output.draw(3);
      output.end();
      device.queue.submit([encoder.finish()]);
    },
    dispose() {
      context.unconfigure();
      rt?.dispose();
      brush.destroy();
      for (const b of buffers) b.destroy();
    },
  };
}
