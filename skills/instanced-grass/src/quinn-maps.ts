import * as T from "three";
import type { QuinnMaps } from "./quinn-npr";

export async function texture(url: string, color = true) {
  const response = await fetch(url);
  if (!response.ok) throw Error("Texture: " + response.status + " " + url);
  // Decode the local 4K source directly to a bounded preview mip chain.
  const bitmap = await createImageBitmap(await response.blob(), {
    // Yae packs emission in alpha, including zero over opaque base color.
    // Resizing or premultiplying before sampling destroys that RGB.
    imageOrientation: "flipY", premultiplyAlpha: "none",
    ...(!color ? {colorSpaceConversion:"none" as const} : {}),
    ...(url.includes("T_Quinn_") ? {
      resizeWidth: url.endsWith("_BN.png") && !matchMedia("(pointer:coarse)").matches ? 2048 : 1024,
      resizeQuality:"high" as const,
    } : {}),
  });
  const map = new T.Texture(bitmap);
  map.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  map.addEventListener("dispose", () => bitmap.close());
  map.needsUpdate = true;
  return map;
}

// Only a complete pair is usable. A failed load releases every decoded bitmap.
export async function loadQuinnMaps(base: string, load: (url: string, color: boolean) => Promise<T.Texture> = texture) {
  const owned: T.Texture[] = [];
  const dispose = () => { for (const map of owned.splice(0)) map.dispose(); };
  async function input(url: string, color = false) {
    const map = await load(url, color);
    map.userData.quinnMap = true;
    owned.push(map);
    return map;
  }
  const maps: QuinnMaps[number][] = [];
  try {
    for (const slot of ["01", "02"]) {
      const prefix = base + "T_Quinn_" + slot + "ID_";
      maps.push({
        map: await input(prefix + "D.png", true),
        normalMap: await input(prefix + "BN.png"),
        roughnessMap: await input(prefix + "MSA.png"),
      });
    }
    return { maps, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
