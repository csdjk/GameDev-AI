import * as T from "three";

export function sampleTexture(slot: string, source: string) {
  const w = 128,
    pixels = new Uint8Array(w * w * 4);
  // These lessons read coverage as well as color. A fully opaque checker has no
  // sprite edge for the outline neighbors or alpha-test threshold to sample.
  const sprite = slot === "_MainTex" && /Shader2D\/OutLine\/|BillboardTools\/Billboard\.shader$/i.test(source);
  const calibration = /ConvertColorSpace/i.test(source);
  const grass = /Grass/i.test(source) && /MainTex/i.test(slot);
  const ramp = /ramp|gradient|lookup/i.test(slot);
  const normal = /norm|bump/i.test(slot);
  const metallic =
    /metal|spec|smooth|gloss|rough|occ|height|thickness|warp|disp|sdf|noise|mask/i.test(
      slot,
    );
  const matcap = /matcap|capture/i.test(slot);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / w,
        a = u * Math.PI * 2,
        b = v * Math.PI * 2;
      const field =
        0.5 +
        0.24 * Math.sin(a * 2 + Math.sin(b * 3)) +
        0.16 * Math.cos(b * 3 - a) +
        0.09 * Math.sin(a * 6 + b * 4) +
        0.04 * Math.cos(a * 12 - b * 15);
      const cell = (Math.floor(u * 8) + Math.floor(v * 8)) % 2;
      const at = (y * w + x) * 4;
      let c: number[];
      if (sprite) {
        const dx = (u - .5) * 2, dy = (v - .5) * 2;
        const angle = Math.atan2(dy, dx);
        const edge = .67 + .14 * Math.cos(5 * angle - .32) - Math.hypot(dx, dy);
        const fade = T.MathUtils.smoothstep(edge, -.055, .075);
        const facet = .5 + .5 * Math.cos(5 * angle - .32);
        c = [.19 + .54 * facet, .44 + .36 * v, .59 + .22 * u, fade];
      } else if (/SimpleCharacter\.shader$/i.test(source) && slot === "_MaskTex") {
        // Packed roughness, metal, skin and emission. Keep emission confined to trim.
        const trim = Math.abs(v - .42 - .035 * Math.sin(a * 2));
        const emission = 1 - T.MathUtils.smoothstep(trim, .004, .012);
        c = [.45 + .4 * field, .14 * cell, .5, emission];
      } else if (/MaskEffect3/i.test(source) && slot === "_MaskTex") {
      const x=(u-.5)*1.67,y=(v-.5)*2.08;
      const edge=Math.hypot(x,y)-(.67+.095*Math.cos(Math.atan2(y,x)*5));
      c=[1,1,1,1-T.MathUtils.smoothstep(edge,-.035,.035)];
    } else if (calibration) {
        const ramp = 0.018 + 0.91 * (Math.floor(u * 12) / 11);
        c =
          v < 0.4
            ? [ramp, ramp, ramp, 1]
            : v < 0.6
              ? [ramp, 0.11, 0.07, 1]
              : v < 0.8
                ? [0.06, ramp, 0.15, 1]
                : [0.09, 0.18, ramp, 1];
      } else if (grass) {
        const bladeX = Math.abs(u - (0.5 + 0.21 * v * v));
        c = [
          0.1 + 0.3 * v,
          0.27 + 0.49 * v,
          0.085 + 0.13 * v,
          bladeX < 0.15 * (1 - v) + 0.008 ? 1 : 0,
        ];
      } else if (normal)
        c = [
          0.5 + 0.26 * Math.cos(a * 3 + b),
          0.5 + 0.25 * Math.sin(b * 2 - a),
          0.92,
          1,
        ];
      else if (ramp) c = [0.14 + 0.85 * u, 0.19 + 0.63 * u, 0.25 + 0.38 * u, 1];
      else if (matcap) {
        const spec = Math.exp(-32 * ((u - 0.34) ** 2 + (v - 0.7) ** 2)),
          edge = Math.max(0, 1 - 1.8 * Math.hypot(u - 0.5, v - 0.5));
        c = [
          0.12 + 0.45 * edge + spec,
          0.18 + 0.48 * edge + spec,
          0.3 + 0.47 * edge + spec,
          1,
        ];
      } else if (metallic) c = [field, field, field, 1];
      else
        c = cell
          ? [0.57 + 0.21 * field, 0.32 + 0.2 * field, 0.18 + 0.16 * v, 1]
          : [0.12 + 0.15 * u, 0.28 + 0.2 * field, 0.37 + 0.19 * field, 1];
      for (let i = 0; i < 4; i++)
        pixels[at + i] = Math.round(T.MathUtils.clamp(c[i], 0, 1) * 255);
    }
  const t = new T.DataTexture(pixels, w, w);
  t.name = "Studio sample " + slot;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
