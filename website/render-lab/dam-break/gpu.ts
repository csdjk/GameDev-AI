/// <reference types="@webgpu/types" />
import {
  ACESFilmicToneMapping,
  ExternalTexture,
  HalfFloatType,
  LinearFilter,
  MeshBasicNodeMaterial,
  QuadMesh,
  type WebGPURenderer,
} from "three/webgpu";
import { screenUV, texture } from "three/tsl";
import common from "./common.wgsl?raw";
import simulation from "./simulate.wgsl?raw";
import splats from "./surface.wgsl?raw";
import shading from "./shade.wgsl?raw";

export const count = 39 * 32 * 46;
export const step = 1 / 120;
const cells = 84 * 37 * 28;
const storage = GPUBufferUsage.STORAGE;
const gridPasses = [
  "seed",
  "splash",
  "advanceBox",
  "predict",
  "clearGrid",
  "bin",
  "density",
  "projectFluid",
  "relax",
  "integrate",
  "reaction",
] as const;
type Kernel = (typeof gridPasses)[number];
const one = Math.ceil(count / 128);

function bindings(
  device: GPUDevice,
  pipeline: GPUPipelineBase,
  slots: (GPUBindingResource | null)[],
) {
  return device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: slots.flatMap((resource, binding) =>
      resource ? [{ binding, resource }] : [],
    ),
  });
}
function view(texture: GPUTexture): GPURenderPassColorAttachment {
  return {
    view: texture.createView(),
    loadOp: "clear",
    storeOp: "store",
    clearValue: { r: 0, g: 0, b: 0, a: 0 },
  };
}
type Timing = (
  tick: number,
  ms: number | null,
  x: number,
  speed: number,
) => void;

// Every pass runs on the device acquired by the lab host. No readback of water or pixels.
export async function createTank(
  renderer: WebGPURenderer,
  report: Timing,
  fail: (e: unknown) => void,
) {
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  const t0 = performance.now();
  const module = (code: string, label: string) =>
    device.createShaderModule({ label, code: common + "\n" + code });
  const sim = module(simulation, "dam / constraints");
  const depth = module(splats, "dam / surface");
  const light = module(shading, "dam / lighting");
  const reports = await Promise.all(
    [sim, depth, light].map((m) => m.getCompilationInfo()),
  );
  for (const info of reports)
    for (const message of info.messages) {
      if (message.type === "error")
        throw Error(message.lineNum + " · " + message.message);
    }
  const buffers: GPUBuffer[] = [];
  function allocate(size: number, usage: number, label: string) {
    const buffer = device.createBuffer({ size, usage, label });
    buffers.push(buffer);
    return buffer;
  }
  const uniform = allocate(
    128,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    "parameters",
  );
  const points = allocate(count * 48, storage, "water");
  const body = allocate(16, storage | GPUBufferUsage.COPY_SRC, "crate");
  const simulationBuffers = [
    uniform,
    points,
    body,
    allocate(cells * 4, storage, "cell heads"),
    allocate(count * 4, storage, "next"),
    allocate(count * 16, storage, "predicted"),
    allocate(count * 16, storage, "correction"),
    allocate(4, storage, "reaction"),
    allocate(count * 8, storage, "density & lambda"),
  ];
  const layout = device.createBindGroupLayout({
    entries: simulationBuffers.map((_, binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: binding ? "storage" : "uniform" },
    })),
  });
  const params = device.createBindGroup({
    layout,
    entries: simulationBuffers.map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  const frozenUniform = allocate(
    128,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    "fixed collision",
  );
  const frozenPoints = allocate(count * 48, storage, "comparison water");
  const frozenBody = allocate(16, storage, "comparison boundary");
  const alternate = new Float32Array(32);
  const frozenParams = device.createBindGroup({
    layout,
    entries: [
      frozenUniform,
      frozenPoints,
      frozenBody,
      ...simulationBuffers.slice(3),
    ].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const simLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const targets = (format: GPUTextureFormat, blend?: GPUBlendState) => [
    { format, blend },
  ];
  const pipelines = await Promise.all(
    gridPasses.map((entryPoint) =>
      device.createComputePipelineAsync({
        layout: simLayout,
        label: entryPoint,
        compute: { module: sim, entryPoint },
      }),
    ),
  );
  const kernels = Object.fromEntries(
    gridPasses.map((k, i) => [k, pipelines[i]]),
  ) as Record<Kernel, GPUComputePipeline>;
  const additive: GPUBlendComponent = { srcFactor: "one", dstFactor: "one" };
  const render = (
    module: GPUShaderModule,
    vs: string,
    fs: string,
    outputs: GPUColorTargetState[],
    z?: GPUDepthStencilState,
  ) =>
    device.createRenderPipelineAsync({
      label: fs,
      layout: "auto",
      vertex: { module, entryPoint: vs },
      fragment: { module, entryPoint: fs, targets: outputs },
      primitive: { topology: "triangle-strip" },
      depthStencil: z,
    });
  const filter = (entryPoint: string) =>
    device.createComputePipelineAsync({
      label: entryPoint,
      layout: "auto",
      compute: { module: depth, entryPoint },
    });
  const [surface, volume, blurX, blurY, scene, spray] = await Promise.all([
    render(depth, "splat", "front", [], {
      format: "depth32float",
      depthWriteEnabled: true,
      depthCompare: "less",
    }),
    render(
      depth,
      "splat",
      "thickness",
      targets("rgba16float", { color: additive, alpha: additive }),
    ),
    filter("smoothX"),
    filter("smoothY"),
    render(light, "fullscreen", "shade", targets("rgba16float")),
    render(
      light,
      "mist",
      "mistColor",
      targets("rgba16float", {
        color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
        alpha: { srcFactor: "zero", dstFactor: "one" },
      }),
    ),
  ]);
  const b = { buffer: body };
  let panels = 1,
    simulations = 1,
    withSpray = true;
  const sampler = device.createSampler({
    minFilter: "linear",
    magFilter: "linear",
  });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  function targetsFor(width: number, height: number, dual: boolean) {
    const sw = Math.ceil(width / (dual && width / height >= 1.27 ? 4 : 2)),
      sh = Math.ceil(height / (dual && width / height < 1.27 ? 4 : 2));
    const textures: GPUTexture[] = [];
    function tex(format: GPUTextureFormat, surface: boolean, output = false) {
      const obj = device.createTexture({
        format,
        size: output ? [width, height] : [sw, sh],
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          (surface
            ? GPUTextureUsage.RENDER_ATTACHMENT
            : GPUTextureUsage.STORAGE_BINDING),
      });
      textures.push(obj);
      return obj;
    }
    const z = tex("depth32float", true),
      weight = tex("rgba16float", true);
    const h = tex("r32float", false),
      v = tex("r32float", false),
      hdr = tex("rgba16float", true, true);
    // Three samples the same linear HDR attachment for its ACES display pass.
    const external = new ExternalTexture(hdr);
    external.type = HalfFloatType;
    external.generateMipmaps = false;
    external.minFilter = external.magFilter = LinearFilter;
    external.flipY = false;
    external.needsUpdate = true;
    const material = new MeshBasicNodeMaterial();
    material.depthTest = false;
    material.depthWrite = false;
    material.fragmentNode = texture(external, screenUV);
    const quad = new QuadMesh(material);
    const makeGroups = (u: GPUBufferBinding, p: GPUBufferBinding) => ({
      surface: bindings(device, surface, [u, p]),
      volume: bindings(device, volume, [u, p]),
      x: bindings(device, blurX, [
        u,
        null,
        null,
        z.createView(),
        v.createView(),
        h.createView(),
      ]),
      y: bindings(device, blurY, [
        u,
        null,
        null,
        z.createView(),
        h.createView(),
        v.createView(),
      ]),
      scene: bindings(device, scene, [
        u,
        null,
        b,
        v.createView(),
        weight.createView(),
        sampler,
      ]),
      spray: bindings(device, spray, [u, p, b, v.createView()]),
    });
    return {
      width,
      height,
      sw,
      sh,
      quad,
      dual,
      surface: {
        colorAttachments: [],
        depthStencilAttachment: {
          view: z.createView(),
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: "store",
        },
      } as GPURenderPassDescriptor,
      thickness: {
        colorAttachments: [view(weight)],
      } as GPURenderPassDescriptor,
      color: view(hdr),
      moving: makeGroups({ buffer: uniform }, { buffer: points }),
      frozen: makeGroups({ buffer: frozenUniform }, { buffer: frozenPoints }),
      dispose() {
        material.dispose();
        external.dispose();
        for (const target of textures) target.destroy();
      },
    };
  }

  const timer = device.features.has("timestamp-query")
    ? device.createQuerySet({ type: "timestamp", count: 2 })
    : undefined;
  const resolve = timer
    ? allocate(
        16,
        GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
        "timing",
      )
    : null;
  const downloads = Array.from({ length: 5 }, () =>
    allocate(
      32,
      GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      "telemetry",
    ),
  );
  let frame: ReturnType<typeof targetsFor> | undefined;
  let disposed = false;
  const compileMs = performance.now() - t0;
  return {
    compileMs,
    adapter: device.adapterInfo?.architecture,
    vendor: device.adapterInfo?.vendor,
    timed: !!timer,
    resize(width: number, height: number, dual: boolean) {
      if (
        frame?.width === width &&
        frame.height === height &&
        frame.dual === dual
      )
        return;
      frame?.dispose();
      renderer.setSize(width, height, false);
      frame = targetsFor(width, height, dual);
    },
    draw(tick: number, state: Float32Array, reset: boolean, steps: number) {
      if (!frame || disposed) return;
      const encoder = device.createCommandEncoder({ label: "dam break" });
      const read = downloads[tick % downloads.length];
      const capture = read.mapState === "unmapped";
      const measure = !!timer && capture;
      const compare = frame.dual;
      // The experiment always displays the live crate from the coupled simulation.
      // The second solver owns its water but holds its collision plane at the start.
      const stale = state[25] === 0 || compare;
      const stacked = compare && frame.width / frame.height < 1.27;
      const w = frame.width / (compare && !stacked ? 2 : 1),
        h = frame.height / (stacked ? 2 : 1);
      const mainState = state as Float32Array<ArrayBuffer>;
      mainState[16] = w;
      mainState[17] = h;
      mainState[19] = compare ? (stacked ? -h : w) : 0;
      mainState[25] = compare ? 2 : 1;
      device.queue.writeBuffer(uniform, 0, mainState);
      if (stale) {
        alternate.set(state);
        alternate[19] = 0;
        alternate[24] = 1;
        alternate[25] = 0;
        alternate[27] = 0;
        device.queue.writeBuffer(frozenUniform, 0, alternate);
      }
      const compute = encoder.beginComputePass({
        timestampWrites: measure
          ? { querySet: timer, beginningOfPassWriteIndex: 0 }
          : undefined,
      });
      function simulate(bindGroup: GPUBindGroup) {
        compute.setBindGroup(0, bindGroup);
        const dispatch = (name: Kernel, n = one) => {
          compute.setPipeline(kernels[name]);
          compute.dispatchWorkgroups(n);
        };
        if (reset) dispatch("seed");
        if (steps && state[22] > 0) dispatch("splash");
        for (let j = 0; j < steps; j++) {
          dispatch("advanceBox", 1);
          dispatch("predict");
          for (let k = 0; k < 3; k++) {
            dispatch("clearGrid", Math.ceil(cells / 128));
            dispatch("bin");
            dispatch("density");
            dispatch("projectFluid");
            dispatch("relax");
          }
          dispatch("integrate");
          dispatch("reaction", 1);
        }
      }
      simulate(params);
      if (stale) simulate(frozenParams);
      compute.end();
      const render = (
        desc: GPURenderPassDescriptor,
        pipeline: GPURenderPipeline,
        bind: GPUBindGroup,
      ) => {
        const pass = encoder.beginRenderPass(desc);
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bind);
        pass.draw(4, count);
        pass.end();
      };
      const target = frame;
      const paint = (old: boolean, x: number, y: number, last: boolean) => {
        const groups = old ? target.frozen : target.moving;
        render(target.surface, surface, groups.surface);
        render(target.thickness, volume, groups.volume);
        const blur = encoder.beginComputePass();
        blur.setPipeline(blurX);
        blur.setBindGroup(0, groups.x);
        blur.dispatchWorkgroups(
          Math.ceil(target.sw / 8),
          Math.ceil(target.sh / 8),
        );
        blur.setPipeline(blurY);
        blur.setBindGroup(0, groups.y);
        blur.dispatchWorkgroups(
          Math.ceil(target.sw / 8),
          Math.ceil(target.sh / 8),
        );
        blur.end();

        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { ...target.color, loadOp: compare && last ? "load" : "clear" },
          ],
          timestampWrites:
            measure && last
              ? { querySet: timer, endOfPassWriteIndex: 1 }
              : undefined,
        });
        pass.setViewport(x, y, w, h, 0, 1);
        pass.setPipeline(scene);
        pass.setBindGroup(0, groups.scene);
        pass.draw(3);
        if (state[18] > 0) {
          pass.setPipeline(spray);
          pass.setBindGroup(0, groups.spray);
          pass.draw(4, count * 5);
        }
        pass.end();
      };
      if (stale) paint(true, 0, 0, !compare);
      if (compare || !stale)
        paint(false, compare && !stacked ? w : 0, stacked ? h : 0, true);

      panels = compare ? 2 : 1;
      simulations = stale ? 2 : 1;
      withSpray = state[18] > 0;
      if (capture) {
        encoder.copyBufferToBuffer(body, 0, read, 0, 16);
        if (timer && resolve) {
          encoder.resolveQuerySet(timer, 0, 2, resolve, 0);
          encoder.copyBufferToBuffer(resolve, 0, read, 16, 16);
        }
      }
      device.queue.submit([encoder.finish()]);
      frame.quad.render(renderer);
      if (capture) {
        void read
          .mapAsync(GPUMapMode.READ)
          .then(() => {
            if (disposed) return;
            const range = read.getMappedRange();
            const position = new Float32Array(range, 0, 4);
            const query = new BigUint64Array(range, 16, 2);
            const duration =
              timer && query[1] > query[0]
                ? Number(query[1] - query[0]) / 1e6
                : null;
            report(tick, duration, position[0], position[1]);
            read.unmap();
          })
          .catch((e) => {
            if (!disposed) fail(e);
          });
      }
    },
    resources() {
      if (!frame) return;
      return {
        buffers: buffers.length,
        bytes: buffers.reduce((sum, o) => sum + o.size, 0),
        textures: 5,
        textureBytes: frame.sw * frame.sh * 20 + frame.width * frame.height * 8,
        draws: 1 + panels * (withSpray ? 4 : 3),
        triangles: 1 + panels * (count * (withSpray ? 14 : 4) + 1),
        upload: simulations * 128,
        simulations,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      timer?.destroy();
      frame?.dispose();
      for (const buf of buffers) buf.destroy();
    },
  };
}
