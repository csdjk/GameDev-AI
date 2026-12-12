import assert from "node:assert/strict";
import { Data3DTexture, DataTexture, DataUtils, FloatType, HalfFloatType, LinearSRGBColorSpace,
  NoColorSpace, UnsignedByteType, RedFormat, RGFormat, RGBFormat, RGBAFormat } from "three";
import { textureImage } from "../../website/ui/texture-image.ts";
import { property } from "./property.mjs";

function textureCase(rng) {
  return {
    width: rng.pick([1, 8, 31, 75]), height: rng.pick([1, 9, 37]), depth: rng.pick([1, 2, 5]),
    channels: rng.int(1, 4), kind: rng.pick(["byte", "half", "float"]), linear: rng.bool(), salt: rng.int(0, 255),
  };
}

property("Texture thumbnails display the middle slice with the correct channels, space and alpha", textureCase, spec => {
  const {width, height, depth, channels, kind, linear, salt} = spec;
  // The 2D device records the ImageData handed to putImageData; textureImage performs the real sampling.
  let pixels, writes = 0;
  const context = {
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(image) { pixels = image; writes++; },
  };
  const previousDocument = globalThis.document, previousImage = globalThis.HTMLImageElement;
  globalThis.document = { createElement: () => ({ getContext: () => context, toDataURL: () => "data:image/png,thumbnail" }) };
  globalThis.HTMLImageElement = class {};
  try {
    const palette = [0, 1/512, .125, .25, .5, .75, 1, 2];
    const type = {byte: UnsignedByteType, half: HalfFloatType, float: FloatType}[kind];
    const format = [RedFormat, RGFormat, RGBFormat, RGBAFormat][channels-1];
    // Distinct slices and independent channels surface wrong Z offsets and accidental RGBA assumptions.
    const indices = (x, y, z, ch) => (x + 3*y + 7*z + 5*ch + salt) % palette.length;
    const values = Array.from({length: width*height*depth*channels}, (_, i) => {
      const texel = Math.floor(i / channels);
      const value = palette[indices(texel % width, Math.floor(texel / width) % height,
        Math.floor(texel / (width*height)), i % channels)];
      return kind === "byte" ? Math.round(Math.min(1, value) * 255)
        : kind === "half" ? DataUtils.toHalfFloat(value) : value;
    });
    const ArrayType = {byte: Uint8Array, half: Uint16Array, float: Float32Array}[kind];
    const data = new ArrayType(values);
    const texture = depth === 1 ? new DataTexture(data, width, height, format, type)
      : new Data3DTexture(data, width, height, depth);
    texture.type = type;
    texture.colorSpace = linear ? LinearSRGBColorSpace : NoColorSpace;
    const result = textureImage(texture);
    assert.equal(result.width, width);
    assert.equal(result.height, height);
    assert.equal(result.depth ?? 1, depth);
    assert.ok(result.preview);
    assert.equal(textureImage(texture), result);
    assert.equal(writes, 1);
    const scale = Math.min(1, 64/Math.max(width, height));
    assert.equal(pixels.width, Math.max(1, Math.round(width*scale)));
    assert.equal(pixels.height, height === 1 && width > 1 ? 24 : Math.max(1, Math.round(height*scale)));
    function expected(x, y, ch) {
      if (ch === 3 && channels !== 4) return 255;
      if (ch >= channels && channels !== 1) return 0;
      const source = palette[indices(x,y,Math.floor(depth/2),channels === 1 ? 0 : ch)];
      let value = kind === "byte" ? Math.round(Math.min(1,source)*255)/255 : source;
      if (linear && ch < 3) {
        if (kind !== "byte") value = 1 - 1/(1+value);
        value = value <= .0031308 ? value*12.92 : 1.055*Math.pow(value, 1/2.4)-.055;
      }
      return Math.round(Math.min(1, value)*255);
    }
    for (let y = 0; y < pixels.height; y++) {
      for (let x = 0; x < pixels.width; x++) {
        const sx = Math.floor(x*width/pixels.width), sy = Math.floor(y*height/pixels.height);
        for (let ch = 0; ch < 4; ch++) {
          // Uint8ClampedArray rounds exact half-integers to even; allow the one LSB tie.
          const actual = pixels.data[4*(y*pixels.width+x)+ch];
          assert.ok(Math.abs(actual-expected(sx,sy,ch)) <= 1, `pixel (${x},${y}) channel ${ch}: ${actual}`);
        }
      }
    }
    texture.needsUpdate = true;
    textureImage(texture);
    assert.equal(writes, 2);
    texture.isRenderTargetTexture = true;
    assert.equal(textureImage(texture).preview, undefined);
    assert.equal(writes, 2);
  } finally {
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    if (previousImage === undefined) delete globalThis.HTMLImageElement; else globalThis.HTMLImageElement = previousImage;
  }
}, { examples: [{ width: 8, height: 9, depth: 3, channels: 2, kind: "half", linear: true, salt: 9 }] });
