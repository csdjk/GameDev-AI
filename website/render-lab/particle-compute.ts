import * as T from "three";
import { StorageBufferAttribute } from "three/webgpu";
import {
  Fn,
  If,
  instanceIndex,
  storage,
  uint,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { createEmissionSamples } from "../../skills/mesh-particles/src/index";
import { createPreviewModel } from "../catalog/preview-model";
import { openDevice, closeDevice } from "../rendering/backend";

// Compare the actual Quinn emission kernel. Both paths consume the same animated
// pose. Readback is a validation barrier only, never part of a drawing frame.
export async function measureBirths(count: number, frames = 600) {
  const device = await openDevice("C", true);
  if (device.route !== "C") throw Error("Compute requires WebGPU");
  const renderer = device.renderer;
  const model = await createPreviewModel();
  const source = model.geometry;
  const cpu = createEmissionSamples(T, source, count);
  const p = new StorageBufferAttribute(
    source.getAttribute("position").array,
    1,
  );
  const n = new StorageBufferAttribute(source.getAttribute("normal").array, 1);
  const sample = new StorageBufferAttribute(count * 7, 1);
  const out = new StorageBufferAttribute(count * 2, 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      sample.array[i * 7 + k] = cpu.triangleVertices[i * 3 + k];
      sample.array[i * 7 + k + 3] = cpu.barycentric[i * 3 + k];
    }
    sample.array[i * 7 + 6] = cpu.seeds[i];
    out.array[i * 8 + 3] = -1;
  }
  const points = storage(p, "float", p.count).toReadOnly();
  const normals = storage(n, "float", n.count).toReadOnly();
  const lookup = storage(sample, "float", sample.count).toReadOnly();
  const anchors = storage(out, "vec4", out.count);
  const phase = uniform(0);
  const kernel = Fn(() => {
    const base = instanceIndex.mul(7),
      j = instanceIndex.mul(2);
    const birth = phase.add(lookup.element(base.add(6))).floor();
    If(anchors.element(j).w.notEqual(birth), () => {
      const origin = vec3(0).toVar(),
        direction = vec3(0).toVar();
      for (let k = 0; k < 3; k++) {
        const v = uint(lookup.element(base.add(k))).mul(3);
        const weight = lookup.element(base.add(k + 3));
        origin.addAssign(
          vec3(
            points.element(v),
            points.element(v.add(1)),
            points.element(v.add(2)),
          ).mul(weight),
        );
        direction.addAssign(
          vec3(
            normals.element(v),
            normals.element(v.add(1)),
            normals.element(v.add(2)),
          ).mul(weight),
        );
      }
      anchors.element(j).assign(vec4(origin, birth));
      anchors.element(j.add(1)).assign(vec4(direction.normalize(), 1));
    });
  })().compute(count);
  const cpuMs: number[] = [],
    submitMs: number[] = [],
    gpuMs: number[] = [];
  let maxPositionError = 0,
    maxNormalError = 0,
    birthMismatches = 0,
    checks = 0;
  const start = performance.now();
  try {
    await renderer.computeAsync(kernel);
    const firstDispatchMs = performance.now() - start;
    for (let frame = 0; frame < frames + 60; frame++) {
      model.update(frame / 60, "surface");
      const t = frame / 108;
      const a = performance.now();
      for (let i = 0; i < count; i++) {
        const birth = Math.floor(t + cpu.seeds[i]);
        if (birth !== cpu.births[i]) {
          cpu.sampleBirth(i);
          cpu.births[i] = birth;
        }
      }
      const b = performance.now();
      phase.value = t;
      p.needsUpdate = n.needsUpdate = true;
      renderer.compute(kernel);
      const c = performance.now();
      if (frame >= 60) {
        cpuMs.push(b - a);
        submitMs.push(c - b);
      }
      if (frame % 60 === 59) {
        if (renderer.hasFeature("timestamp-query"))
          await renderer.resolveTimestampsAsync("compute");
        const result = new Float32Array(
          await renderer.getArrayBufferAsync(out),
        );
        for (let i = 0; i < count; i++) {
          checks++;
          if (result[i * 8 + 3] !== cpu.births[i]) birthMismatches++;
          for (let k = 0; k < 3; k++) {
            maxPositionError = Math.max(
              maxPositionError,
              Math.abs(result[i * 8 + k] - cpu.points[i * 3 + k]),
            );
            maxNormalError = Math.max(
              maxNormalError,
              Math.abs(result[i * 8 + 4 + k] - cpu.normals[i * 3 + k]),
            );
          }
        }
      }
    }
    if (renderer.hasFeature("timestamp-query")) {
      // Resolve one dispatch at a time to avoid inter-frame aggregation.
      for (let i = 0; i < 60; i++) {
        phase.value = (frames + 60 + i) / 108;
        p.needsUpdate = n.needsUpdate = true;
        renderer.compute(kernel);
        const ms = await renderer.resolveTimestampsAsync("compute");
        if (ms !== undefined && ms > 0) gpuMs.push(ms);
      }
    }
    function stats(times: number[]) {
      if (!times.length) return null;
      times.sort((a, b) => a - b);
      return [0.5, 0.95, 0.99].map(
        (x) => +times[Math.ceil(x * times.length) - 1].toFixed(6),
      );
    }
    return {
      count,
      frames,
      firstDispatchMs,
      checks,
      maxPositionError,
      maxNormalError,
      birthMismatches,
      cpu: stats(cpuMs),
      submit: stats(submitMs),
      gpu: stats(gpuMs),
      gpuSamples: gpuMs.length,
      poseBytes: p.array.byteLength + n.array.byteLength,
      outputBytes: out.array.byteLength,
    };
  } finally {
    kernel.dispose();
    model.dispose();
    await closeDevice(device);
  }
}
