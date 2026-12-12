import { FloatType, HalfFloatType, UnsignedByteType, DataUtils, LinearSRGBColorSpace, type Texture } from "three";

interface Pixels { width: number; height: number; depth?: number; data?: ArrayLike<number> }
interface TextureImage { preview?: string; href?: string; width?: number; height?: number; depth?: number }
const thumbnails = new WeakMap<Texture, { version: number; image: TextureImage }>();

/** Inspect CPU-side pixels only. Render targets report their dimensions without a GPU readback. */
export function textureImage(texture: Texture): TextureImage {
  const contents = texture.image;
  // CubeTexture keeps +X first. Volume previews use the middle Z slice.
  const first = Array.isArray(contents) ? contents[0] : contents;
  const source = first?.isDataTexture ? first.image : first;
  if (!source) return {};
  const { width, height, depth } = source as Pixels;
  const image: TextureImage = { width, height, depth };
  if (!width || !height || texture.isRenderTargetTexture) return image;
  if (source instanceof HTMLImageElement && !texture.userData.localTexture && (source.currentSrc || source.src)) {
    image.preview = source.currentSrc || source.src;
    if (/^https?:/i.test(image.preview!)) image.href = image.preview;
    return image;
  }
  const cached = thumbnails.get(texture);
  if (cached?.version === texture.version) return cached.image;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 64 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = height === 1 && width > 1 ? 24 : Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  try {
    const data = (source as Pixels).data;
    if (data) {
      const channels = data.length / (width * height * (depth || 1));
      if (![1, 2, 3, 4].includes(channels) || ![HalfFloatType, FloatType, UnsignedByteType].some(type => type === texture.type)) return image;
      const sample = (i: number) => texture.type === HalfFloatType ? DataUtils.fromHalfFloat(data[i])
        : texture.type === FloatType ? data[i] : data[i] / 255;
      const pixel = ctx.createImageData(canvas.width, canvas.height);
      const slice = Math.floor((depth || 1) / 2) * width * height;
      for (let y = 0; y < canvas.height; y++) {
        const sy = Math.floor(y * height / canvas.height);
        for (let x = 0; x < canvas.width; x++) {
          const sx = Math.floor(x * width / canvas.width);
          const offset = (slice + sy * width + sx) * channels;
          const dest = 4 * (y * canvas.width + x);
          for (let c = 0; c < 3; c++) {
            let v = c < channels ? sample(offset + c) : channels === 1 ? sample(offset) : 0;
            if (texture.colorSpace === LinearSRGBColorSpace) {
              v = Math.max(0, v);
              if (texture.type !== UnsignedByteType) v /= 1 + v;
              v = v < .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
            }
            pixel.data[dest + c] = v * 255;
          }
          pixel.data[dest + 3] = channels === 4 ? sample(offset + 3) * 255 : 255;
        }
      }
      ctx.putImageData(pixel, 0, 0);
    } else {
      ctx.drawImage(source as CanvasImageSource, 0, 0, canvas.width, canvas.height);
    }
    image.preview = canvas.toDataURL("image/png");
  } catch {
    // Imported external or GPU-only images can describe a slot without exposing pixels.
  }
  thumbnails.set(texture, { version: texture.version, image });
  return image;
}
