import * as T from "three";
import { postImages } from "../catalog/post-inputs";

// Both Unity entry points use the same second layer. Keep the photo in its
// original aspect ratio, with a cool, low-exposure treatment for contrast.
export async function nightLayer() {
  const pond = postImages.find(p => p.id === "game-03")!;
  const texture = await new T.TextureLoader().loadAsync(pond.url);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  return texture;
}

export const sampleNight = `
  vec3 nightColor(sampler2D plate, vec2 uv, float aspect) {
    float a = aspect * 9. / 16.;
    vec2 crop = min(vec2(1.),vec2(a,1./a));
    return texture(plate,(uv-.5)*crop+.5).rgb*vec3(.16,.27,.53);
  }`;
