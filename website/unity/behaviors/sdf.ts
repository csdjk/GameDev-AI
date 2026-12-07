import * as T from "three";
import { CameraPasses } from "./renderer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehaviorContext,
  type UnityBehavior,
} from "./types";

// Exact separable squared Euclidean distance transform for a 1-D row or column.
function edt(
  f: Float64Array,
  out: Float64Array,
  n: number,
  v: Int32Array,
  z: Float64Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let cut = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
    while (cut <= z[k]) {
      k--;
      cut = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
    }
    k++;
    v[k] = q;
    z[k] = cut;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}
function distance(mask: Uint8Array, w: number, h: number, site: number) {
  const n = Math.max(w, h),
    f = new Float64Array(n),
    o = f.slice(),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = mask[y * w + x] === site ? 0 : 1e10;
    edt(f, o, w, v, z);
    for (let x = 0; x < w; x++) d[y * w + x] = o[x];
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = d[y * w + x];
    edt(f, o, h, v, z);
    for (let y = 0; y < h; y++) d[y * w + x] = Math.sqrt(o[y]);
  }
  return d;
}
function field(input: T.Texture, data: SerializedBehavior, compute: boolean) {
  const size = vectorValue(data, "size"),
    spread = numberValue(data, "spread", 16),
    w = size.x,
    h = size.y;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const surface = canvas.getContext("2d", { willReadFrequently: true });
  if (!surface) return null;
  try {
    surface.drawImage(input.image as CanvasImageSource, 0, 0, w, h);
  } catch {
    return null;
  }
  const pixels = surface.getImageData(0, 0, w, h).data,
    mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++)
    mask[i] = Number(pixels[i * 4] > (compute ? 0 : 127.5));
  const inside = distance(mask, w, h, 1),
    outside = distance(mask, w, h, 0),
    values = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        o = 4 * ((h - 1 - y) * w + x);
      const nearestOutside = compute
        ? Math.min(outside[i], x + 1, w - x, y + 1, h - y)
        : outside[i];
      // A pixel outside the original square search window is already saturated in 8-bit output.
      const d = mask[i] ? nearestOutside : -inside[i],
        intensity = Math.round(
          255 * T.MathUtils.clamp(0.5 + d / (0.5 * spread * Math.SQRT2), 0, 1),
        );
      values[o] = values[o + 1] = values[o + 2] = intensity;
      values[o + 3] = 255;
    }
  const texture = new T.DataTexture(values, w, h);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function installSDFFromScene(
  ctx: UnityBehaviorContext,
  entries: SerializedBehavior[],
): UnityBehavior | null {
  const sources = entries.filter(
    (e) => e.enabled && /\/SdfGenerate(?:Compute)?\.cs$/.test(e.script),
  );
  if (!sources.length) return null;
  const program = new CameraPasses(ctx, false, true),
    outputs: string[] = [],
    assets: T.Texture[] = [],
    owned: T.Texture[] = [],
    implemented: string[] = [];
  for (const e of sources) {
    const compute = e.script.endsWith("/SdfGenerateCompute.cs"),
      ref = vectorValue(e, "texture"),
      input = ctx.textures?.get(String(ref.guid) + "_" + ref.fileID);
    if (!input) continue;
    const sdf = field(input, e, compute);
    if (!sdf) continue;
    const raw = input.clone();
    raw.colorSpace = T.NoColorSpace;
    raw.needsUpdate = true;
    owned.push(sdf, raw);
    const label = compute ? "Compute" : "Fragment";
    outputs.push(label + " input", label + " SDF");
    assets.push(raw, sdf);
    implemented.push(e.script);
  }
  if (!assets.length) {
    program.dispose();
    return null;
  }
  const slot = { value: assets[0] },
    pass = program.pass(
      "vec2 p=(uv-.5)*viewport/min(viewport.x,viewport.y)+.5;return any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)))?vec3(.09):texture2D(viewSdf,p).rgb;",
      { viewSdf: slot },
    );
  let selected = -1;
  return {
    implemented,
    outputs,
    setOutput(name) {
      selected = outputs.indexOf(name || "");
    },
    resize() {
      program.resize();
    },
    render() {
      if (selected < 0) {
        ctx.renderer.render(ctx.scene, ctx.camera);
        return;
      }
      slot.value = assets[selected];
      program.draw(pass, program.original, ctx.renderer.getRenderTarget());
    },
    dispose() {
      owned.forEach((t) => t.dispose());
      program.dispose();
    },
  };
}
