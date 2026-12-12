import * as T from "three";

// Bake paper grain and uneven pools of pigment once. Different horizontal
// and vertical scales give a few dry patches a direction without ruled lines.
export function brush() {
  const width = 1024,
    height = 384;
  let seed = 73;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  function noise(scales: number[][]) {
    g.clearRect(0, 0, width, height);
    let total = 0;
    for (const [w, h, weight] of scales) {
      const tile = document.createElement("canvas");
      tile.width = w;
      tile.height = h;
      const ctx = tile.getContext("2d")!,
        pixels = ctx.createImageData(w, h);
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = rand() * 255;
        pixels.data[i + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
      total += weight;
      g.globalAlpha = weight / total;
      g.drawImage(tile, 0, 0, width, height);
    }
    g.globalAlpha = 1;
    return g.getImageData(0, 0, width, height).data;
  }
  const clouds = noise([
    [9, 5, 4],
    [22, 10, 3],
    [55, 26, 2],
    [133, 62, 1.5],
    [361, 144, 1],
    [1024, 384, 0.8],
  ]);
  const paper = noise([
    [18, 11, 2],
    [47, 23, 2],
    [110, 60, 1.5],
    [323, 170, 1.4],
    [1024, 384, 1],
  ]);
  const dry = noise([
    [16, 25, 2],
    [33, 74, 2],
    [83, 175, 1.4],
    [390, 384, 1],
  ]);
  const pixels = g.createImageData(width, height);
  for (let k = 0; k < pixels.data.length; k += 4) {
    pixels.data[k] = clouds[k];
    pixels.data[k + 1] = paper[k];
    pixels.data[k + 2] = dry[k];
    pixels.data[k + 3] = 255;
  }
  g.putImageData(pixels, 0, 0);
  return new T.CanvasTexture(canvas);
}

export function loadInk(url: URL) {
  let texture!: T.Texture;
  const ready = new Promise<void>((resolve, reject) => {
    texture = new T.TextureLoader().load(
      url.href,
      () => resolve(),
      undefined,
      () => reject(new Error("Could not load ink texture " + url.href)),
    );
  });
  texture.colorSpace = T.NoColorSpace;
  return { texture, ready };
}
