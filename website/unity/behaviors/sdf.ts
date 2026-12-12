import * as T from "three";
import { distanceToSite } from "./distance-field";
import { CameraPasses } from "./renderer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehaviorContext,
  type UnityBehavior,
} from "./types";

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
  const inside = distanceToSite(mask, w, h, 1),
    outside = distanceToSite(mask, w, h, 0),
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
      "vec2 p=(uv-vec2(.5)-imageView.xy)/imageView.z*viewport/min(viewport.x,viewport.y)+.5;return any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)))?vec3(.09):texture2D(viewSdf,p).rgb;",
      { viewSdf: slot, imageView: { value: ctx.imageView } },
    );
  let selected = -1;
  return {
    implemented,
    outputs,
    flatOutput: () => selected >= 0,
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
