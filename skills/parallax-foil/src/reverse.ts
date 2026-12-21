import * as T from "three";
import type { Settings } from "./index";
import paths from "./reverse.json";
import fragmentShader from "./reverse.frag.glsl?raw";

// Complete the brush stroke behind the mask along its lower-left diagonal.
// Only the hidden red pigment is extended. The original print stays untouched.
function continueInk(data: Uint8Array, w: number, h: number) {
  const step = (w - 1) * 4;
  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 1] < 64 || data[i - step + 1] >= 64) continue;
      const limit = Math.min(x, h - y - 1);
      let n = 0;
      while (n < limit && data[i + n * step + 1] >= 64) n++;
      // Extend the pigment through the dark outline as well. The stationary
      // mask still clips this underprint at the original contour.
      const before = Math.min(w - 1 - x, y);
      const start = -Math.min(5, before - 1), end = Math.min(n + 5, limit);
      for (let k = start; k < end; k++) {
        const a = data[i - Math.min(before, k - 2 * start + 1) * step];
        const b = data[i + Math.min(limit, 2 * end - k - 1) * step];
        const t = T.MathUtils.smoothstep((k - start + .5) / (end - start), .18, .82);
        data[i + k * step] = Math.round(a + (b - a) * t);
      }
    }
  }
}

// Store the travelling wave as a vector. Its direction gives arc length and
// its magnitude gives the transverse falloff, so mip filtering is seam-free.
function traceGold(data: Uint8Array, w: number, h: number) {
  const curve = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const radius = 14;
  const nearest = new Uint8Array(w * h).fill(255);
  for (const [index, d] of paths.cracks.split(/(?=M)/).entries()) {
    curve.setAttribute("d", d);
    const length = curve.getTotalLength();
    for (let s = 0; s <= length; s += .8) {
      const p = curve.getPointAtLength(s);
      const phase = 2 * Math.PI * (s / 420 + .382 * index);
      const c = Math.cos(phase), sn = Math.sin(phase);
      for (let y = Math.max(0, Math.floor(p.y) - radius); y < Math.min(h, p.y + radius); y++) {
        for (let x = Math.max(0, Math.floor(p.x) - radius); x < Math.min(w, p.x + radius); x++) {
          const pixel = y * w + x;
          const d2 = (x + .5 - p.x) ** 2 + (y + .5 - p.y) ** 2;
          if (d2 >= nearest[pixel] || d2 > radius * radius) continue;
          nearest[pixel] = Math.round(d2);
          const weight = 127 * (.68 * Math.exp(-d2 / 5) + .32 * Math.exp(-d2 / 64));
          data[pixel * 4 + 2] = Math.round(128 + c * weight);
          data[pixel * 4 + 3] = Math.round(128 + sn * weight);
        }
      }
    }
  }
}

function materialMap(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const w = canvas.width = image.naturalWidth, h = canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data;
  // G encodes the three nested regions: background, bone, then eye slits.
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#800000";
  ctx.fill(new Path2D(paths.mask));
  ctx.fillStyle = "#ff0000";
  ctx.fill(new Path2D(paths.eyes));
  const data = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
  for (let i = 0; i < data.length; i += 4) {
    const r = src[i], neutral = Math.max(src[i + 1], src[i + 2]);
    data[i + 1] = data[i];
    // Separate vermilion from amber foil, including the dry brush fringes.
    data[i] = Math.round(Math.max(0, r - neutral) * T.MathUtils.smoothstep(r - 1.9 * neutral, 3, 25));
    data[i + 2] = data[i + 3] = 128;
  }
  continueInk(data, w, h);
  traceGold(data, w, h);
  return new T.DataTexture(data, w, h);
}

export function createReverse(image: HTMLImageElement, exporting: { value: boolean }, anisotropy: number) {
  const art = new T.Texture(image);
  const finish = materialMap(image);
  for (const tex of [art, finish]) {
    tex.flipY = true;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
  }
  const uniforms = {
    art: { value: art }, finishMap: { value: finish }, exporting,
    depth: { value: 0 }, foil: { value: 0 }, outline: { value: 0 }, bloom: { value: 0 },
    sparkle: { value: 0 }, pulse: { value: 0 }, wave: { value: new T.Vector2() },
  };
  const material = new T.ShaderMaterial({
    uniforms, fragmentShader,
    vertexShader: `
      varying vec2 st, view;
      void main() {
        st = uv;
        vec3 eye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
        // The rear face's U axis points in the opposite direction.
        view = normalize(eye).xy * vec2(-1., 1.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
  });
  return {
    material,
    set(state: Settings) {
      for (const key of ["depth", "foil", "outline", "bloom", "sparkle"] as const)
        uniforms[key].value = state[key] / 100;
    },
    update(seconds: number) {
      const angle = seconds * 2.1;
      uniforms.wave.value.set(Math.cos(angle), Math.sin(angle));
      uniforms.pulse.value = .62 + .38 * Math.sin(1.72 * seconds);
    },
    dispose() {
      art.dispose();
      finish.dispose();
      material.dispose();
    },
  };
}
