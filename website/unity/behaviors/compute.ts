import * as THREE from "three";
import { bindUnityBuffer } from "../shaders-buffer";
import { CameraPasses } from "./renderer";
import type { UnityBehavior, UnityBehaviorContext } from "./types";

type Mode =
  | "First"
  | "Particle"
  | "Bitwise"
  | "TextureToSDF"
  | "JFA"
  | "EditorSDF"
  | "OutlineTools";
const files: Record<string, Mode> = {
  "Assets/Scenes/ComputeShader/First/FirstComputeShader.compute": "First",
  "Assets/Scenes/ComputeShader/Particle/ParticleCS.compute": "Particle",
  "Assets/Scenes/ComputeShader/Particle.compute": "Bitwise",
  "Assets/Scenes/SDF/TextureToSDF/TextureToSDF.compute": "TextureToSDF",
  "Assets/Scenes/SDF/JFA/JFAComputeShader.compute": "JFA",
  "Assets/LcL-Tools-Unity/Editor/SDFTools/SDFComputeShader.compute":
    "EditorSDF",
  "Assets/LcL-Tools-Unity/Editor/OutlineTools/OutlineTools.compute":
    "OutlineTools",
};
const scenes: Record<string, string> = {
  "Assets/Scenes/ComputeShader/First/FirstComputeShader.unity":
    "Assets/Scenes/ComputeShader/First/FirstComputeShader.compute",
  "Assets/Scenes/ComputeShader/Particle/Particle.unity":
    "Assets/Scenes/ComputeShader/Particle/ParticleCS.compute",
};

function bitwise() {
  const side = 1024,
    bytes = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      bytes[i] = x & y ? 255 : 0;
      bytes[i + 3] = 255;
    }
  const texture = new THREE.DataTexture(bytes, side, side);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Editable test input for standalone editor kernels, which have no authored scene.
function exampleMask(side: number, alternate = false) {
  const mask = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side - 0.5,
        v = (y + 0.5) / side - 0.5,
        a = Math.atan2(v, u);
      mask[y * side + x] = Number(
        Math.hypot(u, v) < (alternate ? 0.27 : 0.28 + 0.08 * Math.cos(5 * a)),
      );
    }
  return mask;
}

// This reproduces the seed initialization, decreasing 8-neighbor jumps and nearest opposite site of JFA.
function jumpSites(mask: Uint8Array, n: number, inside: number) {
  let previous = new Int32Array(n * n),
    next = new Int32Array(n * n);
  for (let i = 0; i < previous.length; i++)
    previous[i] = mask[i] === inside ? i : -1;
  for (let jump = 2 ** (Math.ceil(Math.log2(n)) - 1); jump >= 1; jump >>= 1) {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let winner = -1,
          best = Infinity;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = THREE.MathUtils.clamp(y + dy * jump, 0, n - 1),
              xx = THREE.MathUtils.clamp(x + dx * jump, 0, n - 1);
            const k = previous[yy * n + xx];
            if (k < 0) continue;
            const d = (x - (k % n)) ** 2 + (y - Math.floor(k / n)) ** 2;
            if (d < best) {
              best = d;
              winner = k;
            }
          }
        next[y * n + x] = winner;
      }
    [previous, next] = [next, previous];
  }
  return previous;
}

function distanceField(mask: Uint8Array, n: number, range?: number) {
  const edges: number[][] = [[], []];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        s = mask[i];
      if (
        (x > 0 && mask[i - 1] !== s) ||
        (x < n - 1 && mask[i + 1] !== s) ||
        (y > 0 && mask[i - n] !== s) ||
        (y < n - 1 && mask[i + n] !== s)
      )
        edges[s].push(i);
    }
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        s = mask[i];
      let min = range ? 2 * range * range : Infinity;
      for (const k of edges[1 - s]) {
        const dx = x - (k % n),
          dy = y - Math.floor(k / n);
        if (range && (Math.abs(dx) > range || Math.abs(dy) > range)) continue;
        min = Math.min(min, dx * dx + dy * dy);
      }
      out[i] = Math.sqrt(min) * (s ? 1 : -1);
    }
  return out;
}

function kernelTexture(mode: Mode) {
  if (mode === "First" || mode === "Bitwise") return bitwise();
  const n = 128,
    bytes = new Uint8Array(n * n * 4),
    mask = exampleMask(n);
  const set = (i: number, r: number, g = r, b = r) => {
    bytes[i * 4] = Math.round(255 * THREE.MathUtils.clamp(r, 0, 1));
    bytes[i * 4 + 1] = Math.round(255 * THREE.MathUtils.clamp(g, 0, 1));
    bytes[i * 4 + 2] = Math.round(255 * THREE.MathUtils.clamp(b, 0, 1));
    bytes[i * 4 + 3] = 255;
  };
  if (mode === "OutlineTools") {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        let gx = 0,
          gy = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx,
              yy = y + dy;
            const alpha =
              xx >= 0 && xx < n && yy >= 0 && yy < n ? mask[yy * n + xx] : 0;
            gx += (alpha * dx) / 2;
            gy += (alpha * dy) / 2;
          }
        const e = Math.min(1, Math.abs(gx) + Math.abs(gy)),
          t = THREE.MathUtils.smoothstep(y / n, 0, 1),
          a = mask[i] * (1 - e) + e;
        set(
          i,
          ((1 - e) * mask[i] + e * (1 - t)) * a,
          ((1 - e) * mask[i] + e * t) * a,
          (1 - e) * mask[i] * a,
        );
      }
  } else if (mode === "JFA") {
    const inside = jumpSites(mask, n, 1),
      outside = jumpSites(mask, n, 0);
    for (let i = 0; i < n * n; i++) {
      const k = mask[i] ? outside[i] : inside[i];
      set(i, ((k % n) + 0.5) / n, (Math.floor(k / n) + 0.5) / n, 0);
    }
  } else if (mode === "EditorSDF") {
    const shape = distanceField(mask, n),
      circle = distanceField(exampleMask(n, true), n);
    for (let i = 0; i < n * n; i++) {
      // Editor kernel classifies black as inside. Accumulate 255 thresholded interpolants between two SDFs.
      const a = 0.5 - 0.004 * shape[i],
        b = 0.5 - 0.004 * circle[i];
      let total = 0;
      for (let j = 0; j < 255; j++)
        if ((a + ((b - a) * j) / 255) * 255 <= 127) total++;
      set(i, total / 255);
    }
  } else {
    const halfRange = 16,
      distance = distanceField(mask, n, halfRange);
    for (let i = 0; i < n * n; i++)
      set(i, 0.5 + distance[i] / (halfRange * Math.SQRT2));
  }
  const texture = new THREE.DataTexture(bytes, n, n);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function particle(ctx: UnityBehaviorContext, path: string): UnityBehavior {
  const count = 10000,
    coordinates = new Float32Array(count * 3),
    colors = new Float32Array(count * 3),
    updated = new Float32Array(count * 3),
    valid: number[] = [];
  for (let i = 0; i < count; i++) {
    const j = i % 1000,
      x = Math.sin(j),
      y = Math.sin(j * 1.2),
      z = 1 - x * x - y * y,
      o = i * 3;
    if (z < 0) continue; // An invalid HLSL square root emits no visible point.
    valid.push(i);
    coordinates.set([x, y, Math.sqrt(z)], o);
    colors.set([Math.max(0, x), Math.max(0, y), Math.cos(j) * 0.5 + 0.5], o);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(updated, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(valid);
  const sourceMaterial = Array.from(ctx.materials?.values() || []).find(
    (m) => (m as THREE.ShaderMaterial).uniforms?.atlasData_particleDataBuffer,
  ) as THREE.ShaderMaterial | undefined;
  // The source uses single-pixel point primitives. GLES leaves the rasterized size
  // undefined unless the vertex program writes gl_PointSize explicitly.
  if (sourceMaterial && !sourceMaterial.vertexShader.includes("gl_PointSize")) {
    sourceMaterial.vertexShader = sourceMaterial.vertexShader.replace(
      /void main\(\)\s*\{/,
      "$&\n    gl_PointSize = 1.0;",
    );
    sourceMaterial.needsUpdate = true;
  }
  const fallback = sourceMaterial
    ? null
    : new THREE.PointsMaterial({
        size: 1,
        sizeAttenuation: false,
        vertexColors: true,
      });
  const records = sourceMaterial ? new Float32Array(count * 7) : null;
  if (records)
    for (let i = 0; i < count; i++) {
      const c = i * 3,
        k = i * 7;
      records[k + 3] = colors[c];
      records[k + 4] = colors[c + 1];
      records[k + 5] = colors[c + 2];
      records[k + 6] = 1;
    }
  const points = new THREE.Points(geometry, sourceMaterial || fallback!);
  points.frustumCulled = false;
  points.name = "Unity UpdateParticle";
  ctx.scene.add(points);
  // One original dispatch advances a particle by .005. Integrate in nominal 60 Hz steps.
  return {
    implemented: [path],
    update(time) {
      for (let i = 0; i < count; i++) {
        const o = i * 3,
          step = Math.max(0, time - Math.floor(i / 1000)) * 0.3;
        for (let j = 0; j < 3; j++) updated[o + j] = coordinates[o + j] * step;
        if (records) {
          const k = i * 7;
          records[k] = updated[o];
          records[k + 1] = updated[o + 1];
          records[k + 2] = -updated[o + 2];
        }
      }
      geometry.attributes.position.needsUpdate = true;
      if (records && sourceMaterial)
        bindUnityBuffer(sourceMaterial, "_particleDataBuffer", records, 7);
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      fallback?.dispose();
    },
  };
}

export function installCompute(
  ctx: UnityBehaviorContext,
  path: string,
): UnityBehavior | null {
  const source = scenes[path] || path,
    mode = files[source];
  if (!mode) return null;
  const implemented = scenes[path]
    ? [source.replace(/\.compute$/, ".cs"), source]
    : [source];
  if (mode === "Particle") return { ...particle(ctx, source), implemented };
  const texture = kernelTexture(mode);
  let restoreScene: (() => void) | undefined;
  if (path in scenes && mode === "First") {
    let target: THREE.Mesh | undefined;
    ctx.scene.traverse((n) => {
      if (!target && (n as THREE.Mesh).isMesh) target = n as THREE.Mesh;
    });
    if (target) {
      const mesh = target,
        old = mesh.material,
        replacement = new THREE.MeshBasicMaterial({
          map: texture,
          side: THREE.DoubleSide,
        });
      mesh.material = replacement;
      restoreScene = () => {
        mesh.material = old;
        replacement.dispose();
      };
    }
  }
  const program = new CameraPasses(ctx);
  const pass = program.pass(
    "vec2 p=(uv-.5)*viewport/min(viewport.x,viewport.y)+.5; return (any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.))))?vec3(.025):texture2D(resultTexture,p).rgb;",
    { resultTexture: { value: texture } },
    true,
  );
  const outputs =
    mode === "First"
      ? ["Dispatch texture", "Thread group IDs", "Local thread IDs"]
      : [];
  const diagnostic = program.pass(
    "vec2 p=(uv-.5)*viewport/min(viewport.x,viewport.y)+.5; if(any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,vec2(1.))))return vec3(.025); ivec2 xy=ivec2(p*vec2(128.,8.));int group=xy.x/8,localIndex=xy.y*8+xy.x%8,index=group*64+localIndex;if(index>=1000)return vec3(0.);return viewMode<1.5?vec3(float(group)/15.,0.,float(localIndex)/63.):vec3(float(xy.x%8)/7.,float(xy.y)/7.,float(index)/999.);",
    { viewMode: { value: 1 } },
  );
  let selected = -1;
  return {
    implemented,
    outputs,
    setOutput(name) {
      selected = outputs.indexOf(name || "");
    },
    render() {
      if (restoreScene && selected < 0) {
        ctx.renderer.render(ctx.scene, ctx.camera);
        return;
      }
      diagnostic.uniforms.viewMode.value = selected;
      program.draw(
        selected > 0 ? diagnostic : pass,
        program.original,
        ctx.renderer.getRenderTarget(),
      );
    },
    resize() {
      program.resize();
    },
    dispose() {
      restoreScene?.();
      texture.dispose();
      program.dispose();
    },
  };
}
